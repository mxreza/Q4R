'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Clock, Eye, EyeOff, Loader2, X } from 'lucide-react';
import {
  EXPIRATION_OPTIONS,
  FIELD_LIMITS,
  buildFinalUrlWithUtm,
  computeExpiresAt,
  formatDisplayShortUrl,
  formatPersianDateTime,
  isLinkExpired,
  normalizeAndValidateUrl,
  type ExpirationPreset,
  type ShortLink,
} from '@/lib/link-utils';
import { updateShortLink } from '@/lib/link-service';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';

interface EditLinkModalProps {
  link: ShortLink | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}

function EditLinkForm({
  link,
  onClose,
  onUpdated,
}: {
  link: ShortLink;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}) {
  const [title, setTitle] = useState(link.title);
  const [originalUrl, setOriginalUrl] = useState(link.originalUrl);
  const [utmSource, setUtmSource] = useState(link.utmSource);
  const [utmMedium, setUtmMedium] = useState(link.utmMedium);
  const [utmCampaign, setUtmCampaign] = useState(link.utmCampaign);
  const [utmTerm, setUtmTerm] = useState(link.utmTerm);
  const [utmContent, setUtmContent] = useState(link.utmContent);
  const [isPinned, setIsPinned] = useState(link.isPinned);
  const [expirationChoice, setExpirationChoice] = useState<'keep' | ExpirationPreset>(
    link.expiresAt ? 'keep' : '90d'
  );
  const [isPasswordProtected, setIsPasswordProtected] = useState(link.isPasswordProtected);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordHint, setPasswordHint] = useState(link.passwordHint);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentlyExpired = isLinkExpired(link.expiresAt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const { url: validUrl, error: urlErr } = normalizeAndValidateUrl(originalUrl);
    if (urlErr || !validUrl) {
      setError(urlErr || 'نشانی مقصد معتبر نیست.');
      return;
    }

    const nextFinalUrl = buildFinalUrlWithUtm(validUrl, {
      utmSource,
      utmMedium,
      utmCampaign,
      utmTerm,
      utmContent,
    });

    const destinationChanged = nextFinalUrl !== link.finalUrl;

    if (isPasswordProtected) {
      if (!link.isPasswordProtected && password.trim().length < 4) {
        setError('برای فعال‌سازی رمز عبور، رمزی با حداقل ۴ کاراکتر وارد کنید.');
        return;
      }
      if (link.isPasswordProtected && destinationChanged && password.trim().length < 4) {
        setError('با تغییر مقصد لینک رمزدار، رمز فعلی یا رمز جدید را وارد کنید.');
        return;
      }
      if (password.trim() && password.trim().length < 4) {
        setError('رمز عبور جدید باید حداقل ۴ کاراکتر باشد.');
        return;
      }
    }

    setSaving(true);
    try {
      const nextExpiresAt =
        expirationChoice === 'keep'
          ? link.expiresAt
            ? link.expiresAt.toDate()
            : null
          : computeExpiresAt(expirationChoice);

      await updateShortLink(link, {
        title,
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
        expiresAt: nextExpiresAt,
      });
      await onUpdated();
      onClose();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none';

  return (
    <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
      <div>
        <label htmlFor="edit-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          عنوان
        </label>
        <input
          id="edit-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={FIELD_LIMITS.titleMax}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="edit-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          مقصد
        </label>
        <input
          id="edit-url"
          type="text"
          dir="ltr"
          value={originalUrl}
          onChange={(e) => setOriginalUrl(e.target.value)}
          maxLength={FIELD_LIMITS.originalUrlMax}
          className={`${inputClass} font-mono`}
        />
      </div>

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            dir="ltr"
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            placeholder="utm_source"
            maxLength={FIELD_LIMITS.utmSourceMax}
            className="w-full px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
          />
          <input
            type="text"
            dir="ltr"
            value={utmMedium}
            onChange={(e) => setUtmMedium(e.target.value)}
            placeholder="utm_medium"
            maxLength={FIELD_LIMITS.utmMediumMax}
            className="w-full px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
          />
          <input
            type="text"
            dir="ltr"
            value={utmCampaign}
            onChange={(e) => setUtmCampaign(e.target.value)}
            placeholder="utm_campaign"
            maxLength={FIELD_LIMITS.utmCampaignMax}
            className="w-full px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
          />
          <input
            type="text"
            dir="ltr"
            value={utmTerm}
            onChange={(e) => setUtmTerm(e.target.value)}
            placeholder="utm_term"
            maxLength={FIELD_LIMITS.utmTermMax}
            className="w-full px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
          />
          <input
            type="text"
            dir="ltr"
            value={utmContent}
            onChange={(e) => setUtmContent(e.target.value)}
            placeholder="utm_content"
            maxLength={FIELD_LIMITS.utmContentMax}
            className="sm:col-span-2 w-full px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
            className="w-4 h-4 accent-blue-600 rounded"
          />
          <span>پین</span>
        </label>

        <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={isPasswordProtected}
            onChange={(e) => setIsPasswordProtected(e.target.checked)}
            className="w-4 h-4 accent-blue-600 rounded"
          />
          <span>رمزدار</span>
        </label>

        {isPasswordProtected && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={link.isPasswordProtected ? 'رمز جدید (اختیاری)' : 'رمز عبور'}
                className="w-full pl-9 pr-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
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
              className="w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>مدت زمان انقضا</span>
          </span>
          {link.expiresAt && (
            <span
              className={`text-[11px] ${
                currentlyExpired
                  ? 'text-rose-600 dark:text-rose-400 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {currentlyExpired ? 'منقضی‌شده در ' : 'انقضای فعلی: '}
              {formatPersianDateTime(link.expiresAt)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {link.expiresAt && (
            <button
              type="button"
              onClick={() => setExpirationChoice('keep')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                expirationChoice === 'keep'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-[#0f1623] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
              }`}
            >
              تاریخ فعلی
            </button>
          )}
          {EXPIRATION_OPTIONS.map((option) => {
            const active = expirationChoice === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setExpirationChoice(option.id)}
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
      </div>

      {error && (
        <div className="flex items-start gap-2 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-lg">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
        >
          انصراف
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>ذخیره</span>
        </button>
      </div>
    </form>
  );
}

export function EditLinkModal({ link, onClose, onUpdated }: EditLinkModalProps) {
  return (
    <AnimatePresence>
      {link && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px] overflow-y-auto"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-link-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden my-auto"
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 id="edit-link-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  ویرایش
                </h2>
                <p dir="ltr" className="text-xs font-mono text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                  {formatDisplayShortUrl(link.slug)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <EditLinkForm key={link.slug} link={link} onClose={onClose} onUpdated={onUpdated} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
