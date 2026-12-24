'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Check,
  Loader2,
  LogIn,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { LinkCreator } from './link-creator';
import { LinksTable, type LinkBatchGroup } from './links-table';
import { OverallAnalytics } from './overall-analytics';
import { QrModal } from './qr-modal';
import { AnalyticsDrawer } from './analytics-drawer';
import { EditLinkModal } from './edit-link-modal';
import { DeleteConfirmModal } from './delete-confirm-modal';
import { UtmManagerModal } from './utm-manager-modal';
import { ThemeToggle } from './theme-toggle';
import { useAuth } from './auth-provider';
import {
  deleteBatch,
  deleteShortLink,
  fetchAllLinksWithCounts,
  togglePinLink,
} from '@/lib/link-service';
import {
  SHORT_DOMAIN,
  buildFinalUrlWithUtm,
  formatNumberFa,
  isAdminEmail,
  type ShortLink,
  type UtmProfileInput,
} from '@/lib/link-utils';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';

type ActiveView = 'home' | 'analytics';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

export function DashboardApp() {
  const { user, authReady, signingIn, authError, openAuthModal, signOutUser } =
    useAuth();
  const uid = user?.uid ?? null;

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [view, setView] = useState<ActiveView>('home');
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [clickCounts, setClickCounts] = useState<Record<string, number>>({});
  const [loadingLinks, setLoadingLinks] = useState(false);

  const [qrLink, setQrLink] = useState<{
    slug: string;
    title: string;
    originalUrl: string;
    utmId?: string;
  } | null>(null);
  const [reportLink, setReportLink] = useState<ShortLink | null>(null);
  const [utmLink, setUtmLink] = useState<ShortLink | null>(null);
  const [editLink, setEditLink] = useState<ShortLink | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShortLink | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteBatchTarget, setDeleteBatchTarget] = useState<LinkBatchGroup | null>(null);
  const [deletingBatch, setDeletingBatch] = useState(false);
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
        const { links: items, clickCounts: counts } = await fetchAllLinksWithCounts(ownerId);
        setLinks(items);
        setClickCounts(counts);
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
    fetchAllLinksWithCounts(uid)
      .then(({ links: items, clickCounts: counts }) => {
        if (cancelled) return;
        setLinks(items);
        setClickCounts(counts);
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
    const signedInUser = await openAuthModal('login');
    return signedInUser?.uid ?? null;
  }, [openAuthModal]);

  const handleSignOut = async () => {
    await signOutUser();
    setLinks([]);
    setClickCounts({});
    setReportLink(null);
    setUtmLink(null);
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
      if (utmLink?.slug === removedSlug) setUtmLink(null);
      setDeleteTarget(null);
      showToast('حذف شد');
    } catch (error) {
      showToast(getFriendlyErrorMessage(error), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteBatch = async () => {
    if (!deleteBatchTarget) return;
    setDeletingBatch(true);
    try {
      await deleteBatch(deleteBatchTarget.batchId);
      const removedBatchId = deleteBatchTarget.batchId;
      const removedSlugs = new Set(deleteBatchTarget.links.map((l) => l.slug));
      setLinks((prev) => prev.filter((item) => item.batchId !== removedBatchId));
      setClickCounts((prev) => {
        const next = { ...prev };
        for (const s of removedSlugs) delete next[s];
        return next;
      });
      setDeleteBatchTarget(null);
      showToast('گروه لینک‌ها حذف شد');
    } catch (error) {
      showToast(getFriendlyErrorMessage(error), 'error');
    } finally {
      setDeletingBatch(false);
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
    <div className="min-h-screen flex flex-col overflow-x-clip bg-slate-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100 transition-colors duration-150">
      {/* Top Navigation */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623]">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-6 min-w-0">
            <button
              type="button"
              onClick={() => setView('home')}
              dir="ltr"
              className="font-mono text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              {SHORT_DOMAIN}
            </button>

            {user && (
              <nav className="hidden sm:flex items-center gap-5" aria-label="بخش‌های اصلی">
                <button
                  type="button"
                  onClick={() => setView('home')}
                  className={`py-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    view === 'home'
                      ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  لینک‌ها{links.length > 0 ? ` (${formatNumberFa(links.length)})` : ''}
                </button>

                <button
                  type="button"
                  onClick={() => setView('analytics')}
                  className={`py-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    view === 'analytics'
                      ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  گزارش کلی
                </button>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {user && isAdminEmail(user.email) && (
              <Link
                href="/admin"
                title="پنل ادمین"
                aria-label="پنل ادمین"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 h-9 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">پنل ادمین</span>
              </Link>
            )}
            {user && (
              <>
                <div className="hidden md:flex items-center gap-2 pl-3 border-l border-slate-200 dark:border-slate-700">
                  {user.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.photoURL}
                      alt={userDisplay}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                      {userInitial}
                    </span>
                  )}
                  <span
                    dir="ltr"
                    className="text-xs text-slate-600 dark:text-slate-300 max-w-[150px] truncate"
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
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-700 transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            )}

            {authReady && !user && (
              <button
                type="button"
                onClick={() => void openAuthModal('login')}
                disabled={signingIn}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>ورود / ثبت‌نام</span>
              </button>
            )}

            <ThemeToggle theme={theme} onChange={applyTheme} />
          </div>
        </div>

        {/* Mobile tab strip */}
        {user && (
          <nav
            aria-label="ناوبری موبایل"
            className="sm:hidden border-t border-slate-100 dark:border-slate-800/80 px-4 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setView('home')}
                className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                  view === 'home'
                    ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                    : 'text-slate-600 dark:text-slate-400 border-transparent'
                }`}
              >
                لینک‌ها{links.length > 0 ? ` (${formatNumberFa(links.length)})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setView('analytics')}
                className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                  view === 'analytics'
                    ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                    : 'text-slate-600 dark:text-slate-400 border-transparent'
                }`}
              >
                گزارش کلی
              </button>
            </div>
            <span
              dir="ltr"
              className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]"
            >
              {user.email || userDisplay}
            </span>
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-7 sm:pt-12 pb-16">
        {!authReady ? (
          <div className="flex items-center justify-center py-28">
            <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" />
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
                    onOpenUtmManager={(link) => setUtmLink(link)}
                    onEdit={(link) => setEditLink(link)}
                    onDelete={(link) => setDeleteTarget(link)}
                    onDeleteBatch={(batch) => setDeleteBatchTarget(batch)}
                  />
                ) : (
                  <section className="max-w-3xl mx-auto">
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 text-center sm:text-right">
                        برای دیدن و مدیریت لینک‌های قبلی‌تان وارد حساب کاربری شوید.
                      </p>
                      <button
                        type="button"
                        onClick={() => void openAuthModal('login')}
                        disabled={signingIn}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {signingIn ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <LogIn className="w-4 h-4" />
                        )}
                        <span>ورود / ثبت‌نام</span>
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

      <footer className="w-full py-4 px-4 text-center">
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          ساخته شده توسط{' '}
          <a
            href="https://q4r.ir/mxr"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
          >
            محمدرضا (<span dir="ltr" className="font-mono">mxreza.ir</span>)
          </a>
        </p>
      </footer>

      {/* Modals & Drawers */}
      <QrModal link={qrLink} onClose={() => setQrLink(null)} />

      <AnalyticsDrawer
        key={reportLink?.slug ?? 'report-closed'}
        link={reportLink}
        totalCount={reportLink ? clickCounts[reportLink.slug] ?? 0 : 0}
        onClose={() => setReportLink(null)}
        onClicksChanged={handleClicksChanged}
      />

      <UtmManagerModal
        key={utmLink?.slug ?? 'utm-closed'}
        link={utmLink}
        onClose={() => setUtmLink(null)}
        onOpenQr={(item) => setQrLink(item)}
        onSaved={(slug: string, count: number, primary: UtmProfileInput | null) => {
          setLinks((prev) =>
            prev.map((item) => {
              if (item.slug !== slug) return item;
              const nextUtm = primary ?? {
                utmSource: '',
                utmMedium: '',
                utmCampaign: '',
                utmTerm: '',
                utmContent: '',
              };
              return {
                ...item,
                utmCount: count,
                utmSource: nextUtm.utmSource,
                utmMedium: nextUtm.utmMedium,
                utmCampaign: nextUtm.utmCampaign,
                utmTerm: nextUtm.utmTerm,
                utmContent: nextUtm.utmContent,
                finalUrl: buildFinalUrlWithUtm(item.originalUrl, nextUtm),
              };
            })
          );
          showToast('ذخیره شد');
        }}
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

      <AnimatePresence>
        {deleteBatchTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
            onClick={() => {
              if (!deletingBatch) setDeleteBatchTarget(null);
            }}
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xl space-y-4"
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  حذف کل گروه لینک‌ها
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  همه {formatNumberFa(deleteBatchTarget.links.length)} لینک داخل{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {deleteBatchTarget.batchLabel || 'این گروه'}
                  </span>{' '}
                  و آمار کلیک آن‌ها به‌طور کامل حذف می‌شوند.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingBatch}
                  onClick={() => void handleConfirmDeleteBatch()}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {deletingBatch && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>حذف کل گروه</span>
                </button>
                <button
                  type="button"
                  disabled={deletingBatch}
                  onClick={() => setDeleteBatchTarget(null)}
                  className="flex-1 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  انصراف
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg shadow-sm whitespace-nowrap ${
                toast.tone === 'error'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
              }`}
            >
              {toast.tone === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400 dark:text-emerald-600" />
              )}
              <span>{toast.message}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
