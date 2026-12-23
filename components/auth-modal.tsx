'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Mail,
  UserPlus,
  X,
} from 'lucide-react';
import { SHORT_DOMAIN } from '@/lib/link-utils';

export type AuthMode = 'login' | 'register' | 'forgot';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  dbConfigured?: boolean;
  emailConfigured?: boolean;
  onClose: () => void;
  onSubmitLogin: (email: string, password: string) => Promise<string | null>;
  onSubmitRegister: (email: string, password: string, displayName: string) => Promise<string | null>;
  onSubmitForgot: (email: string) => Promise<{ ok: boolean; message: string }>;
}

export function AuthModal({
  open,
  initialMode = 'login',
  dbConfigured = true,
  emailConfigured = false,
  onClose,
  onSubmitLogin,
  onSubmitRegister,
  onSubmitForgot,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setForgotSuccess(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotSuccess(null);

    if (mode === 'forgot') {
      if (!email.trim()) {
        setError('ایمیل خود را وارد کنید.');
        return;
      }
      setSubmitting(true);
      try {
        const result = await onSubmitForgot(email.trim());
        if (result.ok) {
          setForgotSuccess(result.message);
        } else {
          setError(result.message);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setError('ایمیل و رمز عبور را وارد کنید.');
      return;
    }
    setSubmitting(true);
    try {
      const err =
        mode === 'login'
          ? await onSubmitLogin(email.trim(), password)
          : await onSubmitRegister(email.trim(), password, displayName.trim());
      if (err) {
        setError(err);
      } else {
        setPassword('');
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
          onClick={onClose}
          dir="rtl"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {mode === 'login'
                    ? 'ورود به حساب'
                    : mode === 'register'
                      ? 'ساخت حساب جدید'
                      : 'بازیابی رمز عبور'}
                </h2>
                <p dir="ltr" className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 text-right">
                  {SHORT_DOMAIN}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode tabs (hidden in forgot mode) */}
            {mode !== 'forgot' && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === 'login'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  ورود
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === 'register'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  ثبت‌نام
                </button>
              </div>
            )}

            {!dbConfigured && (
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-[11px] text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  متغیر <span dir="ltr" className="font-mono font-semibold">DATABASE_URL</span> هنوز در سرور تنظیم نشده است. پس از اتصال دیتابیس Neon در Vercel، ورود و ثبت‌نام فعال می‌شود.
                </span>
              </div>
            )}

            {mode === 'forgot' && !emailConfigured && (
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  متغیر <span dir="ltr" className="font-mono font-semibold">RESEND_API_KEY</span> هنوز روی سرور تنظیم نشده است. برای ارسال خودکار لینک بازیابی، این کلید را در Vercel اضافه کنید.
                </span>
              </div>
            )}

            {mode === 'forgot' && forgotSuccess ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{forgotSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت به صفحه ورود</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'forgot' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    ایمیل حساب خود را وارد کنید تا لینک یک‌بارمصرف بازیابی رمز عبور (با اعتبار ۳۰ دقیقه) برایتان ارسال شود.
                  </p>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      نام نمایشی (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="مثلاً: محمدرضا"
                      maxLength={120}
                      className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ایمیل
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        رمز عبور
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          فراموشی رمز عبور؟
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'حداقل ۶ کاراکتر' : '••••••••'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        required
                        minLength={mode === 'register' ? 6 : 1}
                        className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-slate-50 dark:bg-[#0f1623] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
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
                  </div>
                )}

                {error && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : mode === 'login' ? (
                    <LogIn className="w-4 h-4" />
                  ) : mode === 'register' ? (
                    <UserPlus className="w-4 h-4" />
                  ) : (
                    <Mail className="w-4 h-4" />
                  )}
                  <span>
                    {mode === 'login'
                      ? 'ورود'
                      : mode === 'register'
                        ? 'ثبت‌نام'
                        : 'ارسال لینک بازیابی'}
                  </span>
                </button>

                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>بازگشت به ورود</span>
                  </button>
                )}
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
