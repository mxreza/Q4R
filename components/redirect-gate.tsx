'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, ExternalLink, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import {
  SLUG_REGEX,
  formatDisplayShortUrl,
  isSafeHttpUrl,
  type PublicLink,
} from '@/lib/link-utils';
import {
  fetchPublicLink,
  recordClickEvent,
  unlockProtectedLink,
} from '@/lib/link-service';

interface RedirectGateProps {
  slug: string;
}

type GateState = 'loading' | 'not_found' | 'locked' | 'redirecting' | 'error';

export function RedirectGate({ slug }: RedirectGateProps) {
  const isSlugValid = SLUG_REGEX.test(slug);
  const [state, setState] = useState<GateState>(isSlugValid ? 'loading' : 'not_found');
  const [meta, setMeta] = useState<PublicLink | null>(null);
  const [destination, setDestination] = useState<string>('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSlugValid) return;

    let cancelled = false;

    const resolveLink = async () => {
      try {
        const publicDoc = await fetchPublicLink(slug);
        if (cancelled) return;
        if (!publicDoc) {
          setState('not_found');
          return;
        }
        setMeta(publicDoc);

        if (publicDoc.isPasswordProtected) {
          setState('locked');
          return;
        }

        if (!isSafeHttpUrl(publicDoc.targetUrl)) {
          setState('error');
          return;
        }

        setDestination(publicDoc.targetUrl);
        setState('redirecting');

        try {
          await recordClickEvent(slug, { targetUrl: publicDoc.targetUrl, isTest: false });
        } catch {
          // Do not block redirect
        }

        if (!cancelled) {
          window.location.replace(publicDoc.targetUrl);
        }
      } catch {
        if (!cancelled) setState('error');
      }
    };

    void resolveLink();

    return () => {
      cancelled = true;
    };
  }, [slug, isSlugValid]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (!password.trim()) {
      setPasswordError('رمز عبور را وارد کنید.');
      return;
    }

    setUnlocking(true);
    try {
      const targetUrl = await unlockProtectedLink(slug, password.trim());
      if (!targetUrl || !isSafeHttpUrl(targetUrl)) {
        setPasswordError('رمز عبور اشتباه است.');
        return;
      }

      setDestination(targetUrl);
      setState('redirecting');

      try {
        await recordClickEvent(slug, { targetUrl, isTest: false });
      } catch {
        // Never block visitor redirect
      }

      window.location.replace(targetUrl);
    } catch {
      setPasswordError('خطا در بررسی رمز.');
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center bg-[#f8fafc] dark:bg-[#0b101b] linkly-bg-pattern p-6"
      dir="rtl"
    >
      <div className="w-full max-w-sm bg-white/95 dark:bg-[#141a26] border border-slate-200 dark:border-[#2a3347] rounded-2xl p-8">
        <div className="text-center mb-6">
          <Link
            href="/"
            dir="ltr"
            className="font-mono text-2xl font-bold linkly-brand-text"
          >
            {formatDisplayShortUrl(slug)}
          </Link>
        </div>

        {state === 'loading' && (
          <div className="py-6 text-center">
            <Loader2 className="w-6 h-6 text-[#144ee3] animate-spin mx-auto" />
          </div>
        )}

        {state === 'not_found' && (
          <div className="text-center space-y-4">
            <p className="text-sm font-medium text-slate-800 dark:text-[#e2e8f0]">لینک پیدا نشد</p>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white linkly-btn-glow rounded-full transition-all"
            >
              <span>بازگشت</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </div>
        )}

        {state === 'error' && (
          <div className="text-center space-y-4">
            <p className="text-sm font-medium text-rose-500">خطا در باز کردن لینک</p>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-[#c9ced6] bg-slate-100 dark:bg-[#1f2636] hover:bg-slate-200 dark:hover:bg-[#2a3347] rounded-full transition-colors"
            >
              بازگشت
            </Link>
          </div>
        )}

        {state === 'locked' && (
          <form onSubmit={handleUnlock} className="space-y-4">
            <div className="text-center mb-2">
              <div className="mx-auto w-11 h-11 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mb-3">
                <Lock className="w-5 h-5" />
              </div>
              {meta?.title && (
                <h1 className="text-base font-bold text-slate-900 dark:text-white">{meta.title}</h1>
              )}
            </div>

            {meta?.passwordHint && (
              <p className="text-xs text-center text-slate-500 dark:text-[#8b94a5]">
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
                className="w-full pl-10 pr-4 py-3 text-sm font-mono text-slate-900 dark:text-white bg-slate-50 dark:bg-[#0d121c] border border-slate-200 dark:border-[#353c4a] rounded-full focus:border-[#144ee3] focus:outline-none"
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
              <p className="text-xs text-rose-500 flex items-center justify-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{passwordError}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white linkly-btn-glow disabled:opacity-60 rounded-full transition-all"
            >
              {unlocking && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>باز کردن</span>
            </button>
          </form>
        )}

        {state === 'redirecting' && (
          <div className="text-center space-y-4">
            <Loader2 className="w-6 h-6 text-[#144ee3] animate-spin mx-auto" />
            <p dir="ltr" className="text-xs font-mono text-slate-500 dark:text-[#8b94a5] break-all">
              {destination}
            </p>
            {isSafeHttpUrl(destination) && (
              <a
                href={destination}
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white linkly-btn-glow rounded-full transition-all"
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
