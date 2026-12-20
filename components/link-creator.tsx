'use client';

import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Pin,
  QrCode,
  Shuffle,
  Tag,
  AlertCircle,
  Loader2,
  Link2,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  SHORT_DOMAIN,
  UTM_PRESETS,
  buildFinalUrlWithUtm,
  formatDisplayShortUrl,
  formatShortUrl,
  generateRandomSlug,
  normalizeAndValidateUrl,
  sanitizeSlugInput,
  validateSlug,
  type ShortLink,
} from '@/lib/link-utils';
import { checkSlugAvailable, createShortLink } from '@/lib/link-service';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';

interface LinkCreatorProps {
  onCreated: (slug: string) => Promise<void> | void;
  onOpenQr: (link: Pick<ShortLink, 'slug' | 'title' | 'originalUrl'>) => void;
  onOpenReport: (slug: string) => void;
}

type SlugStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export function LinkCreator({ onCreated, onOpenQr, onOpenReport }: LinkCreatorProps) {
  const [originalUrl, setOriginalUrl] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugStatus, setSlugStatus] = useState<SlugStatus>('idle');
  const [slugMessage, setSlugMessage] = useState<string | null>(null);

  const [autoPaste, setAutoPaste] = useState(false);
  const [showSlug, setShowSlug] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showUtm, setShowUtm] = useState(false);

  const [isPinned, setIsPinned] = useState(false);
  const [isPasswordProtected, setIsPasswordProtected] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordHint, setPasswordHint] = useState('');

  const [utmSource, setUtmSource] = useState('');
  const [utmMedium, setUtmMedium] = useState('');
  const [utmCampaign, setUtmCampaign] = useState('');
  const [utmTerm, setUtmTerm] = useState('');
  const [utmContent, setUtmContent] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<{
    slug: string;
    title: string;
    originalUrl: string;
    finalUrl: string;
  } | null>(null);
  const [copiedCreated, setCopiedCreated] = useState(false);

  const previewFinalUrl = useMemo(() => {
    const normalized = normalizeAndValidateUrl(originalUrl);
    if (!normalized.url) return '';
    return buildFinalUrlWithUtm(normalized.url, {
      utmSource,
      utmMedium,
      utmCampaign,
      utmTerm,
      utmContent,
    });
  }, [originalUrl, utmSource, utmMedium, utmCampaign, utmTerm, utmContent]);

  const hasUtmValues = Boolean(
    utmSource.trim() || utmMedium.trim() || utmCampaign.trim() || utmTerm.trim() || utmContent.trim()
  );

  const handleToggleAutoPaste = async () => {
    const next = !autoPaste;
    setAutoPaste(next);
    if (next && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (/^https?:\/\//i.test(text)) {
          setOriginalUrl(text);
          setFormError(null);
        }
      } catch {
        // Browser denied clipboard permission silently
      }
    }
  };

  const handleInputFocus = async () => {
    if (!autoPaste || originalUrl.trim()) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (/^https?:\/\//i.test(text)) {
          setOriginalUrl(text);
          setFormError(null);
        }
      } catch {
        // ignore permission errors
      }
    }
  };

  const handleGenerateRandom = async () => {
    const candidate = generateRandomSlug(6);
    setSlug(candidate);
    setShowSlug(true);
    setSlugStatus('checking');
    setSlugMessage(null);
    try {
      const free = await checkSlugAvailable(candidate);
      setSlugStatus(free ? 'available' : 'taken');
      setSlugMessage(free ? 'آزاد است' : 'تکراری است، دوباره بزنید');
    } catch {
      setSlugStatus('idle');
    }
  };

  const handleCheckSlug = async (val: string) => {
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

  const handleApplyPreset = (preset: (typeof UTM_PRESETS)[number]) => {
    setUtmSource(preset.source);
    setUtmMedium(preset.medium);
    setUtmCampaign(preset.campaign);
  };

  const handleClearUtm = () => {
    setUtmSource('');
    setUtmMedium('');
    setUtmCampaign('');
    setUtmTerm('');
    setUtmContent('');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const { url: validUrl, error: urlError } = normalizeAndValidateUrl(originalUrl);
    if (urlError || !validUrl) {
      setFormError(urlError || 'آدرس مقصد معتبر نیست.');
      return;
    }

    let finalSlug = sanitizeSlugInput(slug);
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

    if (isPasswordProtected && password.trim().length < 4) {
      setShowSecurity(true);
      setFormError('رمز عبور باید حداقل ۴ کاراکتر باشد.');
      return;
    }

    setSubmitting(true);
    try {
      const available = await checkSlugAvailable(finalSlug);
      if (!available) {
        setShowSlug(true);
        setSlugStatus('taken');
        setSlugMessage('قبلاً ثبت شده');
        setFormError('این آدرس کوتاه قبلاً ساخته شده است.');
        return;
      }

      const cleanTitle = title.trim().slice(0, FIELD_LIMITS.titleMax);
      await createShortLink({
        slug: finalSlug,
        title: cleanTitle,
        originalUrl: validUrl,
        utmSource,
        utmMedium,
        utmCampaign,
        utmTerm,
        utmContent,
        isPinned,
        isPasswordProtected,
        password: password.trim(),
        passwordHint,
      });

      const createdFinalUrl = buildFinalUrlWithUtm(validUrl, {
        utmSource,
        utmMedium,
        utmCampaign,
        utmTerm,
        utmContent,
      });

      setLastCreated({
        slug: finalSlug,
        title: cleanTitle,
        originalUrl: validUrl,
        finalUrl: createdFinalUrl,
      });

      setOriginalUrl('');
      setTitle('');
      setSlug('');
      setSlugStatus('idle');
      setSlugMessage(null);
      setShowSlug(false);
      setShowSecurity(false);
      setShowUtm(false);
      setIsPinned(false);
      setIsPasswordProtected(false);
      setPassword('');
      setPasswordHint('');
      handleClearUtm();

      await onCreated(finalSlug);
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Bold gradient headline */}
      <div className="text-center mb-8">
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="text-3xl sm:text-5xl font-bold tracking-tight linkly-gradient-text leading-[1.35] text-balance pb-1"
        >
          لینک‌های بلندت رو کوتاه کن :)
        </motion.h1>
        <p className="mt-3 text-sm sm:text-base text-stone-500 dark:text-[#a89f9b] max-w-lg mx-auto">
          سریع، ساده و بدون نیاز به ورود روی دامین{' '}
          <span dir="ltr" className="font-mono text-stone-800 dark:text-[#ece6e3] font-medium">
            {SHORT_DOMAIN}
          </span>
        </p>
      </div>

      {/* Main glowing pill URL input */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-2 p-1.5 sm:p-2 rounded-full border-2 border-stone-200 dark:border-[#3f2e29] bg-white dark:bg-[#1f1614] linkly-input-shadow focus-within:border-[#f97316] dark:focus-within:border-[#f97316] transition-colors">
          <div className="pr-2.5 pl-1 text-stone-400 dark:text-[#a89f9b] shrink-0" aria-hidden="true">
            <Link2 className="w-5 h-5" />
          </div>
          <input
            type="text"
            dir="ltr"
            value={originalUrl}
            onFocus={() => void handleInputFocus()}
            onChange={(e) => {
              setOriginalUrl(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="https://example.com/your-long-link"
            aria-label="لینک مقصد"
            maxLength={FIELD_LIMITS.originalUrlMax}
            className="flex-1 min-w-0 py-2.5 px-2 text-sm sm:text-base font-mono text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-[#7d726e] bg-transparent focus:outline-none"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-2.5 sm:py-3 text-sm font-semibold text-white linkly-btn-glow disabled:opacity-60 rounded-full transition-all whitespace-nowrap shrink-0"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? '...' : 'کوتاه کن!'}</span>
          </button>
        </div>

        {/* Auto-paste switch */}
        <div className="flex items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            role="switch"
            aria-checked={autoPaste}
            onClick={() => void handleToggleAutoPaste()}
            className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors ${
              autoPaste
                ? 'bg-gradient-to-l from-[#ef4444] to-[#f97316]'
                : 'bg-stone-200 dark:bg-[#2c1f1c] border border-stone-300 dark:border-[#3f2e29]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                autoPaste ? '-translate-x-5' : '-translate-x-1'
              }`}
            />
          </button>
          <span className="text-xs text-stone-600 dark:text-[#a89f9b] select-none">
            چسباندن خودکار از کلیپ‌بورد
          </span>
        </div>

        {/* Quiet compact option toggles */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowSlug((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
              showSlug || slug
                ? 'bg-[#f97316]/10 dark:bg-[#f97316]/20 text-[#ea580c] dark:text-orange-300 border-[#f97316]/40'
                : 'bg-white/75 dark:bg-[#1f1614]/80 text-stone-600 dark:text-[#a89f9b] border-stone-200 dark:border-[#342622] hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>آدرس دلخواه</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateRandom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border bg-white/75 dark:bg-[#1f1614]/80 text-stone-600 dark:text-[#a89f9b] border-stone-200 dark:border-[#342622] hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>تصادفی</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showSecurity;
              setShowSecurity(next);
              if (next && !isPasswordProtected) {
                setIsPasswordProtected(true);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
              isPasswordProtected || showSecurity
                ? 'bg-[#ef4444]/10 dark:bg-[#ef4444]/20 text-[#dc2626] dark:text-red-300 border-[#ef4444]/40'
                : 'bg-white/75 dark:bg-[#1f1614]/80 text-stone-600 dark:text-[#a89f9b] border-stone-200 dark:border-[#342622] hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>رمزدار</span>
          </button>

          <button
            type="button"
            onClick={() => setShowUtm((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
              hasUtmValues || showUtm
                ? 'bg-[#fb923c]/15 dark:bg-[#fb923c]/20 text-[#c2410c] dark:text-orange-200 border-[#fb923c]/45'
                : 'bg-white/75 dark:bg-[#1f1614]/80 text-stone-600 dark:text-[#a89f9b] border-stone-200 dark:border-[#342622] hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>UTM</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPinned((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
              isPinned
                ? 'bg-amber-500/10 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40'
                : 'bg-white/75 dark:bg-[#1f1614]/80 text-stone-600 dark:text-[#a89f9b] border-stone-200 dark:border-[#342622] hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            <span>پین</span>
          </button>
        </div>

        {/* Custom Slug & optional title */}
        <AnimatePresence initial={false}>
          {showSlug && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"
            >
              <div>
                <div
                  dir="ltr"
                  className="flex items-center bg-white dark:bg-[#1f1614] border border-stone-200 dark:border-[#3f2e29] rounded-xl overflow-hidden focus-within:border-[#f97316] transition-colors"
                >
                  <span className="px-3 py-2 text-xs font-mono text-stone-500 dark:text-[#a89f9b] bg-stone-100 dark:bg-[#17100f] border-r border-stone-200 dark:border-[#3f2e29] select-none whitespace-nowrap">
                    {SHORT_DOMAIN}/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlug(sanitizeSlugInput(e.target.value));
                      setSlugStatus('idle');
                      setSlugMessage(null);
                    }}
                    onBlur={() => {
                      if (slug) void handleCheckSlug(slug);
                    }}
                    placeholder="custom"
                    maxLength={FIELD_LIMITS.slugMax}
                    className="flex-1 min-w-0 px-3 py-2 text-sm font-mono text-stone-900 dark:text-white bg-transparent focus:outline-none"
                  />
                </div>
                {slugMessage && (
                  <p
                    className={`text-[11px] mt-1 px-1 flex items-center gap-1 ${
                      slugStatus === 'available'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : slugStatus === 'taken' || slugStatus === 'invalid'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-stone-500 dark:text-[#a89f9b]'
                    }`}
                  >
                    {slugStatus === 'checking' && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{slugMessage}</span>
                  </p>
                )}
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="عنوان یادآور (اختیاری)"
                maxLength={FIELD_LIMITS.titleMax}
                className="w-full px-3.5 py-2 text-sm text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-[#7d726e] bg-white dark:bg-[#1f1614] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none transition-colors self-start"
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Password panel */}
        <AnimatePresence initial={false}>
          {showSecurity && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#1f1614] border border-stone-200 dark:border-[#3f2e29] rounded-2xl space-y-3"
            >
              <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPasswordProtected}
                  onChange={(e) => setIsPasswordProtected(e.target.checked)}
                  className="w-4 h-4 accent-[#ea580c] rounded"
                />
                <span>لینک رمزدار</span>
              </label>

              {isPasswordProtected && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="رمز عبور (حداقل ۴ کاراکتر)"
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-[#7d726e] bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-white"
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
                    className="w-full px-3 py-2 text-sm text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-[#7d726e] bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                  />
                </div>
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
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 bg-white dark:bg-[#1f1614] border border-stone-200 dark:border-[#3f2e29] rounded-2xl space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {UTM_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-[#17100f] hover:bg-[#f97316]/15 dark:hover:bg-[#f97316]/25 border border-stone-200 dark:border-[#3f2e29] rounded-lg transition-colors whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {hasUtmValues && (
                  <button
                    type="button"
                    onClick={handleClearUtm}
                    className="text-xs font-medium text-stone-500 hover:text-rose-500"
                  >
                    پاک کردن
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  dir="ltr"
                  value={utmSource}
                  onChange={(e) => setUtmSource(e.target.value)}
                  placeholder="utm_source"
                  maxLength={FIELD_LIMITS.utmSourceMax}
                  className="px-3 py-2 text-xs font-mono text-stone-900 dark:text-white bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={utmMedium}
                  onChange={(e) => setUtmMedium(e.target.value)}
                  placeholder="utm_medium"
                  maxLength={FIELD_LIMITS.utmMediumMax}
                  className="px-3 py-2 text-xs font-mono text-stone-900 dark:text-white bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="utm_campaign"
                  maxLength={FIELD_LIMITS.utmCampaignMax}
                  className="px-3 py-2 text-xs font-mono text-stone-900 dark:text-white bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={utmTerm}
                  onChange={(e) => setUtmTerm(e.target.value)}
                  placeholder="utm_term"
                  maxLength={FIELD_LIMITS.utmTermMax}
                  className="px-3 py-2 text-xs font-mono text-stone-900 dark:text-white bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={utmContent}
                  onChange={(e) => setUtmContent(e.target.value)}
                  placeholder="utm_content"
                  maxLength={FIELD_LIMITS.utmContentMax}
                  className="sm:col-span-2 px-3 py-2 text-xs font-mono text-stone-900 dark:text-white bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl focus:border-[#f97316] focus:outline-none"
                />
              </div>

              {previewFinalUrl && hasUtmValues && (
                <p
                  dir="ltr"
                  className="text-[11px] font-mono text-stone-600 dark:text-[#a89f9b] bg-stone-50 dark:bg-[#17100f] border border-stone-200 dark:border-[#3f2e29] rounded-xl px-3 py-2 break-all"
                >
                  {previewFinalUrl}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {formError && (
          <div className="flex items-center justify-center gap-2 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}
      </form>

      {/* Created Link Result */}
      <AnimatePresence>
        {lastCreated && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="mt-5 p-4 bg-white dark:bg-[#1f1614] border border-[#f97316]/45 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <a
                href={`/${lastCreated.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                dir="ltr"
                className="font-mono text-base font-bold text-[#ea580c] dark:text-orange-400 hover:underline block truncate"
              >
                {formatDisplayShortUrl(lastCreated.slug)}
              </a>
              <p dir="ltr" className="text-xs font-mono text-stone-500 dark:text-[#a89f9b] truncate mt-0.5">
                {lastCreated.finalUrl}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyCreated}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-l from-[#ef4444] to-[#f97316] hover:from-[#dc2626] hover:to-[#ea580c] rounded-full transition-colors whitespace-nowrap"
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
                className="p-2 text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-[#17100f] hover:bg-stone-200 dark:hover:bg-[#291d1a] border border-stone-200 dark:border-[#3f2e29] rounded-full transition-colors"
                title="کیوآرکد"
                aria-label="کیوآرکد"
              >
                <QrCode className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenReport(lastCreated.slug)}
                className="px-3 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-[#17100f] hover:bg-stone-200 dark:hover:bg-[#291d1a] border border-stone-200 dark:border-[#3f2e29] rounded-full transition-colors whitespace-nowrap"
              >
                گزارش
              </button>

              <a
                href={`/${lastCreated.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-[#17100f] hover:bg-stone-200 dark:hover:bg-[#291d1a] border border-stone-200 dark:border-[#3f2e29] rounded-full transition-colors"
                title="باز کردن"
                aria-label="باز کردن"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
