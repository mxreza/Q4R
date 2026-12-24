'use client';

import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Hash,
  Layers,
  Lock,
  QrCode,
  Tag,
  AlertCircle,
  Loader2,
  Link2,
} from 'lucide-react';
import {
  EXPIRATION_OPTIONS,
  FIELD_LIMITS,
  SHORT_DOMAIN,
  buildFinalUrlWithUtm,
  computeExpiresAt,
  formatDisplayShortUrl,
  formatDisplayShortUrlWithUtm,
  formatNumberFa,
  formatPersianDateTime,
  formatShortUrl,
  formatShortUrlWithUtm,
  generateRandomSlug,
  getExpirationPresetLabel,
  normalizeAndValidateUrl,
  sanitizeSlugInput,
  validateSlug,
  type ExpirationPreset,
  type ShortLink,
  type UtmProfileInput,
} from '@/lib/link-utils';
import {
  checkSlugAvailable,
  createBulkShortLinks,
  createShortLink,
} from '@/lib/link-service';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';
import AiGlowBorder, { type AiGlowBorderState } from '@/components/ui/honest-ai-glow-border';
import { createEmptyUtmProfile, UtmProfilesEditor } from './utm-profiles-editor';
import { BulkResultCard } from './bulk-result-card';

const BULK_COUNT_PRESETS = [5, 10, 25, 50, 100];

interface LinkCreatorProps {
  ownerId: string | null;
  signingIn?: boolean;
  authError?: string | null;
  onRequireAuth: () => Promise<string | null>;
  onCreated: (slug: string, ownerId: string) => Promise<void> | void;
  onOpenQr: (link: { slug: string; title: string; originalUrl: string; utmId?: string }) => void;
  onOpenReport: (slug: string) => void;
}

type SlugStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

function SwitchToggle({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      dir="ltr"
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`pointer-events-none block h-4 w-4 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function LinkCreator({
  ownerId,
  signingIn = false,
  authError = null,
  onRequireAuth,
  onCreated,
  onOpenQr,
  onOpenReport,
}: LinkCreatorProps) {
  const [originalUrl, setOriginalUrl] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugStatus, setSlugStatus] = useState<SlugStatus>('idle');
  const [slugMessage, setSlugMessage] = useState<string | null>(null);

  const [showSlug, setShowSlug] = useState(false);
  const [showExpiration, setShowExpiration] = useState(false);
  const [showUtm, setShowUtm] = useState(false);
  const [isBulk, setIsBulk] = useState(false);
  const [bulkCount, setBulkCount] = useState(10);

  const [expiration, setExpiration] = useState<ExpirationPreset>('30d');
  const [isPasswordProtected, setIsPasswordProtected] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordHint, setPasswordHint] = useState('');

  const [utmProfiles, setUtmProfiles] = useState<UtmProfileInput[]>(() => [
    createEmptyUtmProfile(),
  ]);
  const [bulkUtmSource, setBulkUtmSource] = useState('');
  const [bulkUtmMedium, setBulkUtmMedium] = useState('');
  const [bulkUtmCampaign, setBulkUtmCampaign] = useState('');
  const [bulkUtmContent, setBulkUtmContent] = useState('');
  const [autoUtmContent, setAutoUtmContent] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<{
    slug: string;
    title: string;
    originalUrl: string;
    finalUrl: string;
    expiresAt: Date | null;
    utmProfiles: UtmProfileInput[];
  } | null>(null);
  const [batchResult, setBatchResult] = useState<{
    links: ShortLink[];
    prefix: string;
    batchId: string;
  } | null>(null);
  const [copiedCreated, setCopiedCreated] = useState(false);
  const [copiedUtmId, setCopiedUtmId] = useState<string | null>(null);

  const previewSlug = useMemo(
    () => (showSlug ? sanitizeSlugInput(slug) : ''),
    [showSlug, slug]
  );
  const previewBulkPrefix = previewSlug.slice(0, 16);

  const handleCheckSlug = async (val: string) => {
    if (isBulk) {
      setSlugStatus('idle');
      setSlugMessage(null);
      return;
    }
    const cleaned = sanitizeSlugInput(val);
    if (!cleaned) {
      setSlugStatus('idle');
      setSlugMessage(null);
      return;
    }
    const err = validateSlug(cleaned);
    if (err) {
      setSlugStatus('invalid');
      setSlugMessage(err);
      return;
    }
    setSlugStatus('checking');
    setSlugMessage(null);
    try {
      const free = await checkSlugAvailable(cleaned);
      setSlugStatus(free ? 'available' : 'taken');
      setSlugMessage(free ? 'آزاد است' : 'قبلاً ثبت شده');
    } catch {
      setSlugStatus('idle');
      setSlugMessage(null);
    }
  };

  const handleCopyCreated = async () => {
    if (!lastCreated) return;
    try {
      await navigator.clipboard.writeText(formatShortUrl(lastCreated.slug));
      setCopiedCreated(true);
      setTimeout(() => setCopiedCreated(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyUtm = async (slugValue: string, utmId: string) => {
    try {
      await navigator.clipboard.writeText(formatShortUrlWithUtm(slugValue, utmId));
      setCopiedUtmId(utmId);
      setTimeout(() => setCopiedUtmId((prev) => (prev === utmId ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const { url: validUrl, error: urlError } = normalizeAndValidateUrl(originalUrl);
    if (urlError || !validUrl) {
      setFormError(urlError || 'آدرس مقصد معتبر نیست.');
      return;
    }

    if (isPasswordProtected && password.trim().length < 4) {
      setFormError('رمز عبور باید حداقل ۴ کاراکتر باشد.');
      return;
    }

    if (isBulk) {
      const safeCount = Math.floor(Number(bulkCount));
      if (!Number.isFinite(safeCount) || safeCount < 2 || safeCount > 200) {
        setFormError('تعداد لینک باید بین ۲ تا ۲۰۰ عدد باشد.');
        return;
      }

      setSubmitting(true);
      try {
        let activeOwnerId = ownerId;
        if (!activeOwnerId) {
          activeOwnerId = await onRequireAuth();
          if (!activeOwnerId) return;
        }

        try {
          const guardRes = await fetch('/api/links/guard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: validUrl, slug: previewBulkPrefix || 'bulkcheck' }),
          });
          if (guardRes.status === 429 || guardRes.status === 400) {
            const guardData = (await guardRes.json().catch(() => null)) as { error?: string } | null;
            setFormError(guardData?.error || 'آدرس مقصد معتبر نیست یا تعداد درخواست‌ها زیاد است.');
            return;
          }
        } catch {
          // Fail open if guard endpoint is transiently unreachable
        }

        const expiresAt = computeExpiresAt(expiration);
        const result = await createBulkShortLinks({
          originalUrl: validUrl,
          count: safeCount,
          slugPrefix: showSlug ? previewBulkPrefix : '',
          titlePrefix: showSlug ? title.trim() : '',
          isPasswordProtected,
          password: password.trim(),
          passwordHint,
          expiresAt,
          utmSource: showUtm ? bulkUtmSource.trim() : '',
          utmMedium: showUtm ? bulkUtmMedium.trim() : '',
          utmCampaign: showUtm ? bulkUtmCampaign.trim() : '',
          utmContent: showUtm ? bulkUtmContent.trim() : '',
          autoUtmContent: showUtm && autoUtmContent,
        });

        setLastCreated(null);
        setBatchResult({
          links: result.links,
          prefix: showSlug ? previewBulkPrefix : '',
          batchId: result.batchId,
        });
        await onCreated('', activeOwnerId);
      } catch (error) {
        setFormError(getFriendlyErrorMessage(error));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    let finalSlug = showSlug ? sanitizeSlugInput(slug) : '';
    if (!finalSlug) {
      finalSlug = generateRandomSlug(6);
      setSlug(finalSlug);
    }

    const slugError = validateSlug(finalSlug);
    if (slugError) {
      setShowSlug(true);
      setSlugStatus('invalid');
      setSlugMessage(slugError);
      setFormError(slugError);
      return;
    }

    setSubmitting(true);
    try {
      let activeOwnerId = ownerId;
      if (!activeOwnerId) {
        activeOwnerId = await onRequireAuth();
        if (!activeOwnerId) {
          return;
        }
      }

      try {
        const guardRes = await fetch('/api/links/guard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: validUrl, slug: finalSlug }),
        });
        if (guardRes.status === 429 || guardRes.status === 400) {
          const guardData = (await guardRes.json().catch(() => null)) as { error?: string } | null;
          setFormError(
            guardData?.error ||
              (guardRes.status === 429
                ? 'تعداد درخواست‌های شما زیاد است. لطفاً کمی بعد دوباره تلاش کنید.'
                : 'آدرس مقصد یا شناسه معتبر نیست.')
          );
          return;
        }
      } catch {
        // Fail open if the guard endpoint is transiently unreachable
      }

      const available = await checkSlugAvailable(finalSlug);
      if (!available) {
        setShowSlug(true);
        setSlugStatus('taken');
        setSlugMessage('قبلاً ثبت شده');
        setFormError('این آدرس کوتاه قبلاً ساخته شده است.');
        return;
      }

      const activeProfiles = showUtm ? utmProfiles : [];
      const firstProfile = activeProfiles[0];
      const primaryUtm = {
        utmSource: firstProfile?.utmSource ?? '',
        utmMedium: firstProfile?.utmMedium ?? '',
        utmCampaign: firstProfile?.utmCampaign ?? '',
        utmTerm: firstProfile?.utmTerm ?? '',
        utmContent: firstProfile?.utmContent ?? '',
      };

      const cleanTitle = title.trim().slice(0, FIELD_LIMITS.titleMax);
      const expiresAt = computeExpiresAt(expiration);
      const savedProfiles = await createShortLink(activeOwnerId, {
        slug: finalSlug,
        title: cleanTitle,
        originalUrl: validUrl,
        ...primaryUtm,
        utmProfiles: activeProfiles,
        isPinned: false,
        isPasswordProtected,
        password: password.trim(),
        passwordHint,
        expiresAt,
      });

      const createdFinalUrl = buildFinalUrlWithUtm(validUrl, savedProfiles[0] ?? primaryUtm);

      setBatchResult(null);
      setLastCreated({
        slug: finalSlug,
        title: cleanTitle,
        originalUrl: validUrl,
        finalUrl: createdFinalUrl,
        expiresAt,
        utmProfiles: savedProfiles,
      });

      setOriginalUrl('');
      setTitle('');
      setSlug('');
      setSlugStatus('idle');
      setSlugMessage(null);
      setShowSlug(false);
      setShowExpiration(false);
      setShowUtm(false);
      setExpiration('30d');
      setIsPasswordProtected(false);
      setPassword('');
      setPasswordHint('');
      setUtmProfiles([createEmptyUtmProfile()]);

      await onCreated(finalSlug, activeOwnerId);
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const displayBulkCount = Math.max(2, Math.min(200, Math.floor(Number(bulkCount) || 2)));

  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* Simple utility headline */}
      <div className="text-center mb-7">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug text-balance">
          کوتاه‌کننده لینک
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          روی دامنه{' '}
          <span dir="ltr" className="font-mono text-slate-700 dark:text-slate-200 font-medium">
            {SHORT_DOMAIN}
          </span>
        </p>
      </div>

      {/* Main URL input */}
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <AiGlowBorder
          state={
            (formError || authError
              ? 'error'
              : submitting || signingIn
                ? 'streaming'
                : 'thinking') as AiGlowBorderState
          }
          palette="spectrum"
          radius={12}
          intensity={0.6}
          bloom={18}
          thickness={1.25}
          speed={1}
          className="w-full"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 sm:p-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#111827] transition-colors">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="pr-1.5 sm:pr-2.5 pl-0.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true">
                <Link2 className="w-4 h-4" />
              </div>
              <input
                type="text"
                dir="ltr"
                value={originalUrl}
                onChange={(e) => {
                  setOriginalUrl(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="https://example.com/your-long-link"
                aria-label="لینک مقصد"
                maxLength={FIELD_LIMITS.originalUrlMax}
                className="flex-1 min-w-0 py-2 px-1 text-sm sm:text-[15px] font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-transparent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || signingIn}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {submitting || signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isBulk ? (
                <Layers className="w-4 h-4" />
              ) : null}
              <span>
                {signingIn
                  ? 'ورود...'
                  : submitting
                    ? '...'
                    : isBulk
                      ? `ساخت ${formatNumberFa(displayBulkCount)} لینک`
                      : 'کوتاه کن'}
              </span>
            </button>
          </div>
        </AiGlowBorder>

        {/* Primary 5-item options bar: آدرس دلخواه / رمزدار / UTM / گروهی / انقضا */}
        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 grid grid-cols-2 md:grid-cols-5 gap-px">
          <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2.5 sm:py-3 bg-white dark:bg-[#111827] min-w-0">
            <label
              htmlFor="switch-custom-slug"
              className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap truncate"
            >
              <Link2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>{isBulk ? 'پیشوند' : 'آدرس دلخواه'}</span>
            </label>
            <SwitchToggle
              id="switch-custom-slug"
              checked={showSlug}
              label={isBulk ? 'فعال‌سازی پیشوند و عنوان' : 'فعال‌سازی آدرس دلخواه'}
              onChange={() => {
                setShowSlug((prev) => {
                  const next = !prev;
                  if (!next) {
                    setSlug('');
                    setSlugStatus('idle');
                    setSlugMessage(null);
                  }
                  return next;
                });
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2.5 sm:py-3 bg-white dark:bg-[#111827] min-w-0">
            <label
              htmlFor="switch-password"
              className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap truncate"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>رمزدار</span>
            </label>
            <SwitchToggle
              id="switch-password"
              checked={isPasswordProtected}
              label="فعال‌سازی رمز عبور"
              onChange={() => {
                setIsPasswordProtected((prev) => {
                  const next = !prev;
                  if (!next) {
                    setPassword('');
                    setPasswordHint('');
                    if (formError?.includes('رمز عبور')) setFormError(null);
                  }
                  return next;
                });
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2.5 sm:py-3 bg-white dark:bg-[#111827] min-w-0">
            <label
              htmlFor="switch-utm"
              className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none whitespace-nowrap truncate"
            >
              <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>UTM</span>
            </label>
            <SwitchToggle
              id="switch-utm"
              checked={showUtm}
              label="فعال‌سازی پارامترهای UTM"
              onChange={() => setShowUtm((prev) => !prev)}
            />
          </div>

          <div
            className={`flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2.5 sm:py-3 min-w-0 transition-colors ${
              isBulk ? 'bg-blue-50/70 dark:bg-blue-500/10' : 'bg-white dark:bg-[#111827]'
            }`}
          >
            <label
              htmlFor="switch-bulk"
              className={`inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium cursor-pointer select-none whitespace-nowrap truncate ${
                isBulk ? 'text-blue-700 dark:text-blue-300' : 'text-slate-800 dark:text-slate-200'
              }`}
            >
              <Layers
                className={`w-3.5 h-3.5 shrink-0 ${
                  isBulk ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>گروهی</span>
            </label>
            <SwitchToggle
              id="switch-bulk"
              checked={isBulk}
              label="فعال‌سازی ساخت گروهی"
              onChange={() => {
                setIsBulk((prev) => {
                  const next = !prev;
                  setSlugStatus('idle');
                  setSlugMessage(null);
                  setFormError(null);
                  return next;
                });
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowExpiration((v) => !v)}
            aria-expanded={showExpiration}
            className={`col-span-2 md:col-span-1 w-full flex items-center justify-between gap-1.5 px-2.5 sm:px-3 py-2.5 sm:py-3 text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap min-w-0 ${
              showExpiration
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                : 'bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#182030]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Clock
                className={`w-3.5 h-3.5 shrink-0 ${
                  showExpiration ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>انقضا: {getExpirationPresetLabel(expiration)}</span>
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                showExpiration ? 'rotate-180 text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
              }`}
            />
          </button>
        </div>

        {/* Bulk count selector panel */}
        <AnimatePresence initial={false}>
          {isBulk && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#111827] border border-blue-200/80 dark:border-blue-900/60 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <Hash className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <p className="text-xs sm:text-[13px] font-medium text-slate-800 dark:text-slate-200">
                    تعداد لینک کوتاه (خروجی اکسل / CSV)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    برای این لینک مقصد، بین ۲ تا ۲۰۰ لینک کوتاه یکتا ساخته می‌شود
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {BULK_COUNT_PRESETS.map((preset) => {
                  const active = Number(bulkCount) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBulkCount(preset)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-[#0f1623] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                      }`}
                    >
                      {formatNumberFa(preset)}
                    </button>
                  );
                })}
                <input
                  type="number"
                  min={2}
                  max={200}
                  dir="ltr"
                  value={bulkCount}
                  onChange={(e) => setBulkCount(Number(e.target.value))}
                  aria-label="تعداد دلخواه"
                  className="w-16 px-2 py-1.5 text-xs font-mono text-center text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Custom Slug / Prefix & optional title */}
        <AnimatePresence initial={false}>
          {showSlug && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <div>
                <div
                  dir="ltr"
                  className="flex items-center bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:border-blue-600 dark:focus-within:border-blue-500 transition-colors"
                >
                  <span className="px-3 py-2 text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-[#182030] border-r border-slate-300 dark:border-slate-700 select-none whitespace-nowrap">
                    {SHORT_DOMAIN}/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      const next = sanitizeSlugInput(e.target.value);
                      setSlug(isBulk ? next.slice(0, 16) : next);
                      setSlugStatus('idle');
                      setSlugMessage(null);
                    }}
                    onBlur={() => {
                      if (!isBulk && slug) void handleCheckSlug(slug);
                    }}
                    placeholder={isBulk ? 'camp' : 'custom'}
                    maxLength={isBulk ? 16 : FIELD_LIMITS.slugMax}
                    className="flex-1 min-w-0 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                  />
                </div>
                {isBulk ? (
                  <p dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 px-1 text-right">
                    {previewBulkPrefix
                      ? `${SHORT_DOMAIN}/${previewBulkPrefix}-xxxxx`
                      : `${SHORT_DOMAIN}/xxxxxx`}
                  </p>
                ) : slugMessage ? (
                  <p
                    className={`text-[11px] mt-1 px-1 flex items-center gap-1 ${
                      slugStatus === 'available'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : slugStatus === 'taken' || slugStatus === 'invalid'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {slugStatus === 'checking' && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{slugMessage}</span>
                  </p>
                ) : null}
              </div>

              <div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isBulk ? 'پیشوند عنوان (مثلاً: کمپین نوروز)' : 'عنوان یادآور (اختیاری)'}
                  maxLength={isBulk ? FIELD_LIMITS.titleMax - 10 : FIELD_LIMITS.titleMax}
                  className="w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none transition-colors self-start"
                />
                {isBulk && title.trim() && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 px-1">
                    به‌صورت «{title.trim()} #1»، «{title.trim()} #2» ... ذخیره می‌شود
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Password panel */}
        <AnimatePresence initial={false}>
          {isPasswordProtected && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isBulk ? 'رمز عبور مشترک (حداقل ۴ کاراکتر)' : 'رمز عبور (حداقل ۴ کاراکتر)'}
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <input
                type="text"
                value={passwordHint}
                onChange={(e) => setPasswordHint(e.target.value)}
                placeholder="راهنمای رمز (اختیاری)"
                maxLength={FIELD_LIMITS.passwordHintMax}
                className="w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Expiration panel */}
        <AnimatePresence initial={false}>
          {showExpiration && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {isBulk ? 'مدت زمان انقضای تمام لینک‌های این گروه' : 'مدت زمان انقضای لینک'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {expiration === 'never'
                    ? 'بدون انقضا (دائمی)'
                    : `پس از ${getExpirationPresetLabel(expiration)} غیرفعال می‌شود`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {EXPIRATION_OPTIONS.map((option) => {
                  const active = expiration === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setExpiration(option.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-[#0f1623] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                      }`}
                    >
                      {option.shortLabel}
                    </button>
                  );
                })}
              </div>
              {expiration !== 'never' && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  لینک‌های منقضی‌شده ۱ ماه پس از تاریخ انقضا به‌طور خودکار به همراه آمارشان حذف می‌شوند.
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* UTM Builder panel */}
        <AnimatePresence initial={false}>
          {showUtm && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
            >
              {isBulk ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      dir="ltr"
                      value={bulkUtmSource}
                      onChange={(e) => setBulkUtmSource(e.target.value)}
                      placeholder="utm_source (مثلاً flyer)"
                      maxLength={FIELD_LIMITS.utmSourceMax}
                      className="px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={bulkUtmMedium}
                      onChange={(e) => setBulkUtmMedium(e.target.value)}
                      placeholder="utm_medium (مثلاً qr)"
                      maxLength={FIELD_LIMITS.utmMediumMax}
                      className="px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={bulkUtmCampaign}
                      onChange={(e) => setBulkUtmCampaign(e.target.value)}
                      placeholder="utm_campaign (مثلاً norouz)"
                      maxLength={FIELD_LIMITS.utmCampaignMax}
                      className="px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={bulkUtmContent}
                      onChange={(e) => setBulkUtmContent(e.target.value)}
                      placeholder={autoUtmContent ? 'پیشوند utm_content (مثلاً card)' : 'utm_content'}
                      maxLength={FIELD_LIMITS.utmContentMax - 8}
                      className="px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoUtmContent}
                      onChange={(e) => setAutoUtmContent(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600"
                    />
                    <span>
                      شماره‌گذاری خودکار <span dir="ltr" className="font-mono">utm_content</span> ({bulkUtmContent.trim() || 'link'}-1، {bulkUtmContent.trim() || 'link'}-2، ...)
                    </span>
                  </label>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      پارامترهای UTM (امکان تعریف چند نسخه برای هر لینک)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      هر نسخه یک لینک اختصاصی <span dir="ltr" className="font-mono">?u=...</span> می‌گیرد
                    </span>
                  </div>
                  <UtmProfilesEditor
                    profiles={utmProfiles}
                    onChange={setUtmProfiles}
                    originalUrl={originalUrl}
                    slug={previewSlug}
                  />
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {(formError || authError) && (
          <div className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-lg">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError || authError}</span>
          </div>
        )}
      </form>

      {/* Created Bulk Batch Result */}
      <AnimatePresence>
        {batchResult && batchResult.links.length > 0 && (
          <BulkResultCard
            links={batchResult.links}
            filePrefix={batchResult.prefix}
            batchId={batchResult.batchId}
          />
        )}
      </AnimatePresence>

      {/* Created Single Link Result */}
      <AnimatePresence>
        {lastCreated && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="mt-5 p-4 bg-white dark:bg-[#111827] border border-blue-200 dark:border-blue-900/70 rounded-xl space-y-3.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <a
                  href={`/${lastCreated.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="font-mono text-base font-semibold text-blue-600 dark:text-blue-400 hover:underline block truncate"
                >
                  {formatDisplayShortUrl(lastCreated.slug)}
                </a>
                <p dir="ltr" className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {lastCreated.finalUrl}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {lastCreated.expiresAt
                    ? `انقضا: ${formatPersianDateTime(lastCreated.expiresAt)}`
                    : 'اعتبار: دائمی (بدون انقضا)'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyCreated}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copiedCreated ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCreated ? 'کپی شد' : 'کپی'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenQr({
                      slug: lastCreated.slug,
                      title: lastCreated.title,
                      originalUrl: lastCreated.originalUrl,
                    })
                  }
                  className="p-2 text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                  title="کیوآرکد"
                  aria-label="کیوآرکد"
                >
                  <QrCode className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenReport(lastCreated.slug)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  گزارش
                </button>

                <a
                  href={`/${lastCreated.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                  title="باز کردن"
                  aria-label="باز کردن"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            </div>

            {lastCreated.utmProfiles.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  لینک‌های UTM آماده ({lastCreated.utmProfiles.length})
                </p>
                <div className="space-y-1.5">
                  {lastCreated.utmProfiles.map((u) => {
                    const isCopied = copiedUtmId === u.id;
                    const summary = [u.utmSource, u.utmMedium, u.utmCampaign]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <div
                        key={u.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                              {u.label || u.id}
                            </span>
                            {summary && (
                              <span dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {summary}
                              </span>
                            )}
                          </div>
                          <a
                            href={`/${lastCreated.slug}?u=${encodeURIComponent(u.id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="text-xs font-mono text-blue-600 dark:text-blue-400 hover:underline block truncate mt-0.5"
                          >
                            {formatDisplayShortUrlWithUtm(lastCreated.slug, u.id)}
                          </a>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyUtm(lastCreated.slug, u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap"
                          >
                            {isCopied ? (
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{isCopied ? 'کپی شد' : 'کپی'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenQr({
                                slug: lastCreated.slug,
                                title: `${lastCreated.title || lastCreated.slug} — ${u.label || u.id}`,
                                originalUrl: lastCreated.originalUrl,
                                utmId: u.id,
                              })
                            }
                            className="p-1.5 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                            title="کیوآرکد این UTM"
                            aria-label="کیوآرکد این UTM"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
