'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Moon,
  QrCode,
  BarChart3,
  Sun,
} from 'lucide-react';
import { LinkCreator } from './link-creator';
import { LinksTable } from './links-table';
import { OverallAnalytics } from './overall-analytics';
import { QrModal } from './qr-modal';
import { AnalyticsDrawer } from './analytics-drawer';
import { EditLinkModal } from './edit-link-modal';
import { DeleteConfirmModal } from './delete-confirm-modal';
import { ThemeToggle } from './theme-toggle';
import { useFirebaseAuth } from './firebase-provider';
import {
  deleteShortLink,
  fetchAllLinks,
  fetchLinkClickCount,
  togglePinLink,
} from '@/lib/link-service';
import { SHORT_DOMAIN, formatNumberFa, type ShortLink } from '@/lib/link-utils';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';

type ActiveView = 'home' | 'analytics';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

export function DashboardApp() {
  const { user, authReady, signingIn, authError, signInWithGoogle, signOutUser } =
    useFirebaseAuth();
  const uid = user?.uid ?? null;

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [view, setView] = useState<ActiveView>('home');
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [clickCounts, setClickCounts] = useState<Record<string, number>>({});
  const [loadingLinks, setLoadingLinks] = useState(false);

  const [qrLink, setQrLink] = useState<Pick<ShortLink, 'slug' | 'title' | 'originalUrl'> | null>(
    null
  );
  const [reportLink, setReportLink] = useState<ShortLink | null>(null);
  const [editLink, setEditLink] = useState<ShortLink | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShortLink | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [clearCreatorSignal, setClearCreatorSignal] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const applyTheme = useCallback((next: 'dark' | 'light') => {
    setTheme(next);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
    try {
      window.localStorage.setItem('q4r-theme', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('q4r-theme');
      if (saved === 'light' || saved === 'dark') {
        document.documentElement.classList.toggle('dark', saved === 'dark');
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setTheme(saved);
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch {
      document.documentElement.classList.add('dark');
    }
  }, []);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2800);
  }, []);

  const loadLinks = useCallback(
    async (ownerId: string) => {
      setLoadingLinks(true);
      try {
        const items = await fetchAllLinks(ownerId);
        setLinks(items);
        const countEntries = await Promise.all(
          items.map(async (item) => {
            try {
              const count = await fetchLinkClickCount(item.slug);
              return [item.slug, count] as const;
            } catch {
              return [item.slug, 0] as const;
            }
          })
        );
        setClickCounts(Object.fromEntries(countEntries));
      } catch (error) {
        showToast(getFriendlyErrorMessage(error), 'error');
      } finally {
        setLoadingLinks(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (!authReady) return;
    if (!uid) return;
    let cancelled = false;
    fetchAllLinks(uid)
      .then(async (items) => {
        if (cancelled) return;
        setLinks(items);
        const countEntries = await Promise.all(
          items.map(async (item) => {
            try {
              const count = await fetchLinkClickCount(item.slug);
              return [item.slug, count] as const;
            } catch {
              return [item.slug, 0] as const;
            }
          })
        );
        if (!cancelled) {
          setClickCounts(Object.fromEntries(countEntries));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          showToast(getFriendlyErrorMessage(error), 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLinks(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, showToast]);

  const handleRequireAuth = useCallback(async (): Promise<string | null> => {
    const signedInUser = await signInWithGoogle();
    return signedInUser?.uid ?? null;
  }, [signInWithGoogle]);

  const handleSignOut = async () => {
    await signOutUser();
    setLinks([]);
    setClickCounts({});
    setReportLink(null);
    setEditLink(null);
    setDeleteTarget(null);
    setQrLink(null);
    setClearCreatorSignal((n) => n + 1);
    setView('home');
  };

  const handleTogglePin = async (link: ShortLink) => {
    const nextPinned = !link.isPinned;
    setLinks((prev) =>
      prev.map((item) => (item.slug === link.slug ? { ...item, isPinned: nextPinned } : item))
    );
    try {
      await togglePinLink(link.slug, nextPinned);
      showToast(nextPinned ? 'پین شد' : 'پین برداشته شد');
    } catch (error) {
      setLinks((prev) =>
        prev.map((item) => (item.slug === link.slug ? { ...item, isPinned: !nextPinned } : item))
      );
      showToast(getFriendlyErrorMessage(error), 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteShortLink(deleteTarget);
      const removedSlug = deleteTarget.slug;
      setLinks((prev) => prev.filter((item) => item.slug !== removedSlug));
      setClickCounts((prev) => {
        const next = { ...prev };
        delete next[removedSlug];
        return next;
      });
      if (reportLink?.slug === removedSlug) setReportLink(null);
      setDeleteTarget(null);
      showToast('حذف شد');
    } catch (error) {
      showToast(getFriendlyErrorMessage(error), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleClicksChanged = useCallback((slug: string, nextCount: number) => {
    setClickCounts((prev) => ({ ...prev, [slug]: nextCount }));
  }, []);

  const handleOpenReportBySlug = useCallback(
    (slug: string) => {
      const found = links.find((item) => item.slug === slug);
      if (found) {
        setReportLink(found);
      }
    },
    [links]
  );

  const userDisplay = user?.displayName || user?.email || 'کاربر';
  const userInitial = userDisplay.trim().charAt(0).toUpperCase();

  return (
    <div className="relative min-h-screen flex flex-col bg-[#fffaf7] dark:bg-[#0f0a0a] linkly-bg-pattern overflow-x-clip transition-colors duration-200">
      {/* Subtle floating diamond shapes matching layout */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-16 -left-24 w-72 h-72 rounded-[3rem] rotate-45 bg-orange-200/35 dark:bg-[#221513]/70 blur-[1px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-12 -right-24 w-80 h-80 rounded-[3.5rem] rotate-12 bg-red-200/25 dark:bg-[#1c1211]/75 blur-[1px]"
      />

      {/* Floating vertical theme switch (desktop) */}
      <ThemeToggle theme={theme} onChange={applyTheme} />

      {/* Top Navigation */}
      <header className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setView('home')}
          dir="ltr"
          className="font-mono text-2xl sm:text-[26px] font-bold tracking-tight linkly-brand-text whitespace-nowrap shrink-0"
        >
          {SHORT_DOMAIN}
        </button>

        <nav className="flex items-center gap-2.5 sm:gap-3">
          {user && (
            <>
              <button
                type="button"
                onClick={() => setView('home')}
                className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
                  view === 'home'
                    ? 'bg-stone-900 dark:bg-[#1f1614] text-white border-stone-900 dark:border-[#3f2e29]'
                    : 'text-stone-600 dark:text-[#d4ccc9] border-stone-200 dark:border-[#342622] hover:border-stone-400 dark:hover:border-[#594038]'
                }`}
              >
                لینک‌ها{links.length > 0 ? ` (${formatNumberFa(links.length)})` : ''}
              </button>

              <button
                type="button"
                onClick={() => setView('analytics')}
                className={`px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-full transition-all whitespace-nowrap shrink-0 ${
                  view === 'analytics'
                    ? 'text-white linkly-btn-glow'
                    : 'text-stone-700 dark:text-white bg-orange-100/70 dark:bg-[#1f1614] border border-orange-200/80 dark:border-[#3f2e29] hover:bg-orange-200/60 dark:hover:bg-[#291d1a]'
                }`}
              >
                گزارش کلی
              </button>

              <div className="hidden sm:flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full border border-stone-200 dark:border-[#342622] bg-white/80 dark:bg-[#1f1614]/90">
                {user.photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.photoURL}
                    alt={userDisplay}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#ef4444] to-[#f97316] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {userInitial}
                  </span>
                )}
                <span
                  dir="ltr"
                  className="text-xs text-stone-700 dark:text-[#d4ccc9] max-w-[140px] truncate"
                  title={user.email ?? userDisplay}
                >
                  {user.email || userDisplay}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="خروج از حساب"
                aria-label="خروج از حساب"
                className="p-2 rounded-full border border-stone-200 dark:border-[#3f2e29] bg-white/80 dark:bg-[#1f1614] text-stone-600 dark:text-[#d4ccc9] hover:text-rose-500 hover:border-rose-400/50 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          )}

          {authReady && !user && (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold text-white linkly-btn-glow disabled:opacity-60 rounded-full transition-all whitespace-nowrap shrink-0"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>ورود با گوگل</span>
            </button>
          )}

          {/* Compact mobile theme toggle */}
          <button
            type="button"
            onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="تغییر تم"
            className="md:hidden p-2 rounded-full border border-stone-200 dark:border-[#3f2e29] bg-white dark:bg-[#1f1614] text-stone-700 dark:text-[#d4ccc9]"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </nav>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-16">
        {!authReady ? (
          <div className="flex items-center justify-center py-28">
            <Loader2 className="w-7 h-7 text-[#f97316] animate-spin" />
          </div>
        ) : (
          <>
            {(view === 'home' || !user) && (
              <div className="space-y-12">
                <LinkCreator
                  key={clearCreatorSignal}
                  ownerId={user?.uid ?? null}
                  signingIn={signingIn}
                  authError={authError}
                  onRequireAuth={handleRequireAuth}
                  onCreated={async (_slug, createdOwnerId) => {
                    await loadLinks(createdOwnerId);
                  }}
                  onOpenQr={(item) => setQrLink(item)}
                  onOpenReport={handleOpenReportBySlug}
                />

                {user ? (
                  <LinksTable
                    links={links}
                    clickCounts={clickCounts}
                    loading={loadingLinks}
                    isDark={theme === 'dark'}
                    onTogglePin={handleTogglePin}
                    onOpenQr={(link) => setQrLink(link)}
                    onOpenReport={(link) => setReportLink(link)}
                    onEdit={(link) => setEditLink(link)}
                    onDelete={(link) => setDeleteTarget(link)}
                  />
                ) : (
                  <section className="max-w-3xl mx-auto space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-right">
                      <div className="p-4 rounded-2xl border border-stone-200 dark:border-[#2c1f1c] bg-white/80 dark:bg-[#17100f]/85 backdrop-blur-sm">
                        <div className="w-9 h-9 rounded-full bg-[#f97316]/15 text-[#ea580c] dark:text-orange-400 flex items-center justify-center mb-2.5">
                          <Lock className="w-4 h-4" />
                        </div>
                        <p className="text-sm font-semibold text-stone-900 dark:text-white">
                          کاملاً خصوصی
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#a89f9b] mt-1">
                          هر حساب فقط لینک‌های خودش را می‌بیند و مدیریت می‌کند.
                        </p>
                      </div>
                      <div className="p-4 rounded-2xl border border-stone-200 dark:border-[#2c1f1c] bg-white/80 dark:bg-[#17100f]/85 backdrop-blur-sm">
                        <div className="w-9 h-9 rounded-full bg-[#ef4444]/15 text-[#dc2626] dark:text-red-400 flex items-center justify-center mb-2.5">
                          <QrCode className="w-4 h-4" />
                        </div>
                        <p className="text-sm font-semibold text-stone-900 dark:text-white">
                          کیوآرکد، رمز و انقضا
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#a89f9b] mt-1">
                          آدرس دلخواه، مدت انقضا، رمزگذاری و کیوآرکد زنده.
                        </p>
                      </div>
                      <div className="p-4 rounded-2xl border border-stone-200 dark:border-[#2c1f1c] bg-white/80 dark:bg-[#17100f]/85 backdrop-blur-sm">
                        <div className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2.5">
                          <BarChart3 className="w-4 h-4" />
                        </div>
                        <p className="text-sm font-semibold text-stone-900 dark:text-white">
                          گزارش کلیک
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#a89f9b] mt-1">
                          آمار روزانه، دستگاه، مرورگر و منابع ورودی هر لینک.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-4 rounded-2xl border border-stone-200 dark:border-[#2c1f1c] bg-white/80 dark:bg-[#17100f]/85 backdrop-blur-sm">
                      <p className="text-xs sm:text-sm text-stone-600 dark:text-[#a89f9b] text-center sm:text-right">
                        برای دیدن و مدیریت لینک‌های قبلی‌تان با گوگل وارد شوید.
                      </p>
                      <button
                        type="button"
                        onClick={() => void signInWithGoogle()}
                        disabled={signingIn}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white linkly-btn-glow disabled:opacity-60 rounded-full transition-all whitespace-nowrap shrink-0"
                      >
                        {signingIn ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <LogIn className="w-4 h-4" />
                        )}
                        <span>ورود سریع با گوگل</span>
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}

            {user && view === 'analytics' && (
              <OverallAnalytics
                links={links}
                clickCounts={clickCounts}
                onOpenReport={(link) => setReportLink(link)}
              />
            )}
          </>
        )}
      </main>

      {/* Modals & Drawers */}
      <QrModal link={qrLink} onClose={() => setQrLink(null)} />

      <AnalyticsDrawer
        link={reportLink}
        totalCount={reportLink ? clickCounts[reportLink.slug] ?? 0 : 0}
        onClose={() => setReportLink(null)}
        onClicksChanged={handleClicksChanged}
      />

      <EditLinkModal
        link={editLink}
        onClose={() => setEditLink(null)}
        onUpdated={async () => {
          if (user) {
            await loadLinks(user.uid);
          }
          showToast('ذخیره شد');
        }}
      />

      <DeleteConfirmModal
        link={deleteTarget}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50"
          >
            <div
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-full shadow-md whitespace-nowrap ${
                toast.tone === 'error'
                  ? 'bg-rose-600 text-white'
                  : 'bg-stone-900 dark:bg-[#1f1614] text-white border border-stone-700 dark:border-[#3f2e29]'
              }`}
            >
              {toast.tone === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              )}
              <span>{toast.message}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
