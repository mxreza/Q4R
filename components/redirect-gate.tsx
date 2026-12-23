'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Clock, ExternalLink, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import {
  SLUG_REGEX,
  UTM_ID_REGEX,
  buildFinalUrlWithUtm,
  formatDisplayShortUrl,
  formatPersianDateTime,
  isLinkExpired,
  isSafeHttpUrl,
  type PublicLink,
  type PublicUtm,
} from '@/lib/link-utils';
import {
  fetchPublicLink,
  fetchPublicUtm,
  recordClickEvent,
  unlockProtectedLink,
} from '@/lib/link-service';

interface RedirectGateProps {
  slug: string;
  utmId?: string;
  initialState?: 'not_found' | 'expired';
  initialExpiresAtIso?: string | null;
}

type GateState = 'loading' | 'not_found' | 'expired' | 'locked' | 'redirecting' | 'error';

export function RedirectGate({
  slug,
  utmId,
  initialState,
  initialExpiresAtIso = null,
}: RedirectGateProps) {
  const isSlugValid = SLUG_REGEX.test(slug);
  const validUtmId = utmId && UTM_ID_REGEX.test(utmId) ? utmId : '';
  const resolvedInitialState: GateState = !isSlugValid
    ? 'not_found'
    : initialState ?? 'loading';
  const [state, setState] = useState<GateState>(resolvedInitialState);
  const [meta, setMeta] = useState<PublicLink | null>(null);
  const [activeUtm, setActiveUtm] = useState<PublicUtm | null>(null);
  const [destination, setDestination] = useState<string>('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSlugValid || initialState) return;

    let cancelled = false;

    const resolveLink = async () => {
      try {
        const [publicDoc, publicUtm] = await Promise.all([
          fetchPublicLink(slug),
          validUtmId ? fetchPublicUtm(slug, validUtmId) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        if (!publicDoc) {
          setState('not_found');
          return;
        }
        setMeta(publicDoc);
        if (publicUtm) setActiveUtm(publicUtm);

        if (isLinkExpired(publicDoc.expiresAt)) {
          setState('expired');
          return;
        }

        if (publicDoc.isPasswordProtected) {
          setState('locked');
          return;
        }

        const resolvedTarget =
          publicUtm && publicUtm.targetUrl && isSafeHttpUrl(publicUtm.targetUrl)
            ? publicUtm.targetUrl
            : publicDoc.targetUrl;

        if (!isSafeHttpUrl(resolvedTarget)) {
          setState('error');
          return;
        }

        setDestination(resolvedTarget);
        setState('redirecting');

        try {
          await recordClickEvent(slug, { targetUrl: resolvedTarget, isTest: false });
        } catch {
          // Do not block redirect
        }

        if (!cancelled) {
          window.location.replace(resolvedTarget);
        }
      } catch {
        if (!cancelled) setState('error');
      }
    };

    void resolveLink();

    return () => {
      cancelled = true;
    };
  }, [slug, isSlugValid, validUtmId, initialState]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (!password.trim()) {
      setPasswordError('رمز عبور را وارد کنید.');
      return;
    }

    setUnlocking(true);
    try {
      const unlockedUrl = await unlockProtectedLink(slug, password.trim());
      if (!unlockedUrl || !isSafeHttpUrl(unlockedUrl)) {
        setPasswordError('رمز عبور اشتباه است.');
        return;
      }

      const finalTarget = activeUtm ? buildFinalUrlWithUtm(unlockedUrl, activeUtm) : unlockedUrl;
      setDestination(finalTarget);
      setState('redirecting');

      try {
        await recordClickEvent(slug, { targetUrl: finalTarget, isTest: false });
      } catch {
        // Never block visitor redirect
      }

      window.location.replace(finalTarget);
    } catch {
      setPasswordError('خطا در بررسی رمز.');
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0b101b] p-5"
      dir="rtl"
    >
      <div className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <div className="text-center mb-6">
          <Link
            href="/"
            dir="ltr"
            className="font-mono text-xl font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
          >
            {formatDisplayShortUrl(slug)}
          </Link>
        </div>

        {state === 'loading' && (
          <div className="py-6 text-center">
            <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin mx-auto" />
          </div>
        )}

        {state === 'not_found' && (
          <div className="text-center space-y-4">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">لینک پیدا نشد</p>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <span>بازگشت</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </div>
        )}

        {state === 'expired' && (
          <div className="text-center space-y-4">
            <div className="mx-auto w-10 h-10 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                این لینک منقضی شده است
              </p>
              {(meta?.expiresAt || initialExpiresAtIso) && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  زمان انقضا:{' '}
                  {formatPersianDateTime(
                    meta?.expiresAt ?? (initialExpiresAtIso ? new Date(initialExpiresAtIso) : null)
                  )}
                </p>
              )}
            </div>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <span>بازگشت</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </div>
        )}

        {state === 'error' && (
          <div className="text-center space-y-4">
            <p className="text-sm font-medium text-rose-600 dark:text-rose-400">خطا در باز کردن لینک</p>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              بازگشت
            </Link>
          </div>
        )}

        {state === 'locked' && (
          <form onSubmit={handleUnlock} className="space-y-4">
            <div className="text-center mb-2">
              <div className="mx-auto w-10 h-10 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
                <Lock className="w-5 h-5" />
              </div>
              {meta?.title && (
                <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">{meta.title}</h1>
              )}
            </div>

            {meta?.passwordHint && (
              <p className="text-xs text-center text-slate-500 dark:text-slate-400">
                {meta.passwordHint}
              </p>
            )}

            <div className="relative">
              <input
                id="unlock-password"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder="رمز عبور"
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {passwordError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center justify-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{passwordError}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              {unlocking && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>باز کردن</span>
            </button>
          </form>
        )}

        {state === 'redirecting' && (
          <div className="text-center space-y-4">
            <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin mx-auto" />
            <p dir="ltr" className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
              {destination}
            </p>
            {isSafeHttpUrl(destination) && (
              <a
                href={destination}
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                <span>باز کردن مقصد</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
