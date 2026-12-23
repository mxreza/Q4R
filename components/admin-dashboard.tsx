'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from './auth-provider';
import { ThemeToggle } from './theme-toggle';
import { AnalyticsDrawer } from './analytics-drawer';
import { UtmManagerModal } from './utm-manager-modal';
import { DeleteConfirmModal } from './delete-confirm-modal';
import { QrModal } from './qr-modal';
import { AdminResetPasswordModal } from './admin-reset-password-modal';
import {
  deleteShortLink,
  expireLinkAdmin,
  fetchAdminOverview,
  fetchLinkClicks,
  setUserBlockedAdmin,
} from '@/lib/link-service';
import {
  SHORT_DOMAIN,
  buildFinalUrlWithUtm,
  formatDayLabelFa,
  formatDisplayShortUrl,
  formatNumberFa,
  formatPersianDate,
  formatPersianDateTime,
  getDayKey,
  hasAnyUtm,
  isAdminEmail,
  isLinkExpired,
  toMillisSafe,
  type ClickEvent,
  type ShortLink,
  type UserProfile,
  type UtmProfileInput,
} from '@/lib/link-utils';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';

type AdminTab = 'overview' | 'users' | 'links' | 'utms';
type UtmDimension = 'source' | 'medium' | 'campaign' | 'combo';
type LinkFilter = 'all' | 'active' | 'protected' | 'expired' | 'utm';
type LinkSort = 'newest' | 'most_clicks' | 'oldest';

interface CombinedUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  isBlocked: boolean;
  hasProfileDoc: boolean;
  createdAtMs: number | null;
  lastSeenAtMs: number | null;
  linkCount: number;
  clickCount: number;
}

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

const PIE_COLORS = ['#2563eb', '#94a3b8'];

function hasClickUtm(click: ClickEvent): boolean {
  return Boolean(
    click.utmSource?.trim() || click.utmMedium?.trim() || click.utmCampaign?.trim()
  );
}

async function fetchClicksForLinks(
  links: ShortLink[],
  clickCounts: Record<string, number>
): Promise<ClickEvent[]> {
  const activeLinks = links.filter((l) => (clickCounts[l.slug] ?? 0) > 0).slice(0, 50);
  if (activeLinks.length === 0) return [];
  const out: ClickEvent[] = [];
  const chunkSize = 8;
  for (let i = 0; i < activeLinks.length; i += chunkSize) {
    const chunk = activeLinks.slice(i, i + chunkSize);
    const rows = await Promise.all(
      chunk.map((l) => fetchLinkClicks(l.slug, 150).catch(() => [] as ClickEvent[]))
    );
    for (const r of rows) out.push(...r);
  }
  return out;
}

export function AdminDashboard() {
  const { user, authReady, signingIn, authError, openAuthModal, signOutUser } =
    useAuth();
  const isAdmin = Boolean(user && (user.role === 'admin' || isAdminEmail(user.email)));

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [loadingClicks, setLoadingClicks] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [clickCounts, setClickCounts] = useState<Record<string, number>>({});
  const [allClicks, setAllClicks] = useState<ClickEvent[]>([]);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [linkSearch, setLinkSearch] = useState('');
  const [linkFilter, setLinkFilter] = useState<LinkFilter>('all');
  const [linkSort, setLinkSort] = useState<LinkSort>('newest');
  const [ownerFilterUid, setOwnerFilterUid] = useState<string | null>(null);
  const [utmDimension, setUtmDimension] = useState<UtmDimension>('source');

  // Action states & modals
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [busyExpireSlug, setBusyExpireSlug] = useState<string | null>(null);
  const [reportLink, setReportLink] = useState<ShortLink | null>(null);
  const [utmLink, setUtmLink] = useState<ShortLink | null>(null);
  const [qrLink, setQrLink] = useState<{
    slug: string;
    title: string;
    originalUrl: string;
    utmId?: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShortLink | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetTarget, setResetTarget] = useState<{
    uid: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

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

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2800);
  }, []);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { users: userRows, links: linkRows, clickCounts: nextCounts } =
        await fetchAdminOverview();
      setUsers(userRows);
      setLinks(linkRows);
      setClickCounts(nextCounts);

      setLoadingClicks(true);
      try {
        const clicks = await fetchClicksForLinks(linkRows, nextCounts);
        setAllClicks(clicks);
      } finally {
        setLoadingClicks(false);
      }
    } catch (error) {
      setLoadError(getFriendlyErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !isAdmin) return;
    let cancelled = false;
    fetchAdminOverview()
      .then(async ({ users: userRows, links: linkRows, clickCounts: nextCounts }) => {
        if (cancelled) return;
        setUsers(userRows);
        setLinks(linkRows);
        setClickCounts(nextCounts);
        setLoadError(null);

        setLoadingClicks(true);
        const clicks = await fetchClicksForLinks(linkRows, nextCounts);
        if (!cancelled) {
          setAllClicks(clicks);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(getFriendlyErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingClicks(false);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, isAdmin]);

  // Combine /users docs with any legacy ownerIds present in /links
  const combinedUsers = useMemo<CombinedUser[]>(() => {
    const profileMap = new Map(users.map((u) => [u.uid, u]));
    const linkCountMap = new Map<string, number>();
    const clickCountMap = new Map<string, number>();
    const uidSet = new Set<string>(users.map((u) => u.uid));

    for (const l of links) {
      const ownerId = l.ownerId || 'unknown';
      uidSet.add(ownerId);
      linkCountMap.set(ownerId, (linkCountMap.get(ownerId) ?? 0) + 1);
      clickCountMap.set(ownerId, (clickCountMap.get(ownerId) ?? 0) + (clickCounts[l.slug] ?? 0));
    }

    return [...uidSet]
      .map((uid) => {
        const profile = profileMap.get(uid);
        return {
          uid,
          email: profile?.email || '',
          displayName: profile?.displayName || '',
          photoURL: profile?.photoURL || '',
          isBlocked: Boolean(profile?.isBlocked),
          hasProfileDoc: Boolean(profile),
          createdAtMs: toMillisSafe(profile?.createdAt),
          lastSeenAtMs: toMillisSafe(profile?.lastSeenAt),
          linkCount: linkCountMap.get(uid) ?? 0,
          clickCount: clickCountMap.get(uid) ?? 0,
        };
      })
      .sort((a, b) => {
        if (b.clickCount !== a.clickCount) return b.clickCount - a.clickCount;
        if (b.linkCount !== a.linkCount) return b.linkCount - a.linkCount;
        return (b.lastSeenAtMs ?? 0) - (a.lastSeenAtMs ?? 0);
      });
  }, [users, links, clickCounts]);

  const userByUid = useMemo(
    () => new Map(combinedUsers.map((u) => [u.uid, u])),
    [combinedUsers]
  );

  const overviewStats = useMemo(() => {
    const totalUsers = combinedUsers.length;
    const blockedUsers = combinedUsers.filter((u) => u.isBlocked).length;
    const totalLinks = links.length;
    const totalClicks = Object.values(clickCounts).reduce((a, b) => a + b, 0);
    const expiredLinks = links.filter((l) => isLinkExpired(l.expiresAt, nowMs)).length;
    const protectedLinks = links.filter((l) => l.isPasswordProtected).length;
    const utmLinks = links.filter((l) => hasAnyUtm(l) || (l.utmCount && l.utmCount > 0)).length;

    let utmClicks = 0;
    let directClicks = 0;
    const sources = new Set<string>();
    const campaigns = new Set<string>();
    for (const c of allClicks) {
      if (hasClickUtm(c)) {
        utmClicks += 1;
        if (c.utmSource?.trim()) sources.add(c.utmSource.trim());
        if (c.utmCampaign?.trim()) campaigns.add(c.utmCampaign.trim());
      } else {
        directClicks += 1;
      }
    }
    const utmPct = allClicks.length > 0 ? Math.round((utmClicks / allClicks.length) * 100) : 0;

    return {
      totalUsers,
      blockedUsers,
      totalLinks,
      activeLinks: totalLinks - expiredLinks,
      expiredLinks,
      protectedLinks,
      utmLinks,
      totalClicks,
      utmClicks,
      directClicks,
      utmPct,
      sourceCount: sources.size,
      campaignCount: campaigns.size,
    };
  }, [combinedUsers, links, clickCounts, allClicks, nowMs]);

  const dailyGrowth = useMemo(() => {
    const linkDay = new Map<string, number>();
    const utmDay = new Map<string, number>();
    const directDay = new Map<string, number>();

    for (const l of links) {
      const ms = toMillisSafe(l.createdAt);
      if (ms !== null) {
        const key = getDayKey(new Date(ms));
        linkDay.set(key, (linkDay.get(key) ?? 0) + 1);
      }
    }
    for (const c of allClicks) {
      if (hasClickUtm(c)) {
        utmDay.set(c.dayKey, (utmDay.get(c.dayKey) ?? 0) + 1);
      } else {
        directDay.set(c.dayKey, (directDay.get(c.dayKey) ?? 0) + 1);
      }
    }

    const out: { label: string; links: number; utm: number; direct: number }[] = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getDayKey(d);
      out.push({
        label: formatDayLabelFa(key),
        links: linkDay.get(key) ?? 0,
        utm: utmDay.get(key) ?? 0,
        direct: directDay.get(key) ?? 0,
      });
    }
    return out;
  }, [links, allClicks]);

  const utmBreakdown = useMemo(() => {
    const total = allClicks.length || 1;
    const map = new Map<
      string,
      { key: string; label: string; count: number; slugs: Set<string>; isDirect: boolean }
    >();

    for (const c of allClicks) {
      let key: string;
      let label: string;
      let isDirect = false;

      if (utmDimension === 'combo') {
        if (!hasClickUtm(c)) {
          key = '__direct__';
          label = 'مستقیم (بدون UTM)';
          isDirect = true;
        } else {
          label = [c.utmSource, c.utmMedium, c.utmCampaign].filter(Boolean).join(' / ');
          key = label;
        }
      } else {
        const field: 'utmSource' | 'utmMedium' | 'utmCampaign' =
          utmDimension === 'source'
            ? 'utmSource'
            : utmDimension === 'medium'
              ? 'utmMedium'
              : 'utmCampaign';
        const val = (c[field] || '').trim();
        if (!val) {
          key = '__direct__';
          label = 'مستقیم (خالی)';
          isDirect = true;
        } else {
          key = val;
          label = val;
        }
      }

      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
        prev.slugs.add(c.slug);
      } else {
        map.set(key, {
          key,
          label,
          count: 1,
          slugs: new Set([c.slug]),
          isDirect,
        });
      }
    }

    return [...map.values()]
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        key: item.key,
        label: item.label,
        count: item.count,
        linkCount: item.slugs.size,
        pct: allClicks.length > 0 ? Math.round((item.count / total) * 100) : 0,
        isDirect: item.isDirect,
      }));
  }, [allClicks, utmDimension]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return combinedUsers.filter((u) => {
      if (userStatusFilter === 'active' && u.isBlocked) return false;
      if (userStatusFilter === 'blocked' && !u.isBlocked) return false;
      if (!q) return true;
      return (
        (u.email || '').toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q)
      );
    });
  }, [combinedUsers, userSearch, userStatusFilter]);

  const filteredLinks = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    const list = links.filter((item) => {
      if (ownerFilterUid && item.ownerId !== ownerFilterUid) return false;
      const expired = isLinkExpired(item.expiresAt, nowMs);
      if (linkFilter === 'active' && expired) return false;
      if (linkFilter === 'expired' && !expired) return false;
      if (linkFilter === 'protected' && !item.isPasswordProtected) return false;
      if (linkFilter === 'utm' && !hasAnyUtm(item) && !(item.utmCount && item.utmCount > 0)) {
        return false;
      }
      if (!q) return true;
      const owner = userByUid.get(item.ownerId || 'unknown');
      return (
        (item.slug || '').toLowerCase().includes(q) ||
        (item.title || '').toLowerCase().includes(q) ||
        (item.originalUrl || '').toLowerCase().includes(q) ||
        (item.utmSource || '').toLowerCase().includes(q) ||
        (item.utmCampaign || '').toLowerCase().includes(q) ||
        (item.ownerId || '').toLowerCase().includes(q) ||
        (owner?.email || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (linkSort === 'most_clicks') {
        return (clickCounts[b.slug] ?? 0) - (clickCounts[a.slug] ?? 0);
      }
      const ta = toMillisSafe(a.createdAt) ?? 0;
      const tb = toMillisSafe(b.createdAt) ?? 0;
      return linkSort === 'oldest' ? ta - tb : tb - ta;
    });
  }, [links, ownerFilterUid, linkFilter, linkSearch, linkSort, clickCounts, nowMs, userByUid]);

  const handleToggleBlockUser = async (target: CombinedUser) => {
    if (!target.hasProfileDoc) {
      showToast('این کاربر هنوز پروفایل ذخیره‌شده ندارد.', 'error');
      return;
    }
    if (isAdminEmail(target.email)) {
      showToast('امکان مسدود کردن حساب ادمین وجود ندارد.', 'error');
      return;
    }
    setBusyUid(target.uid);
    const nextBlocked = !target.isBlocked;
    try {
      await setUserBlockedAdmin(target.uid, nextBlocked);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isBlocked: nextBlocked } : u))
      );
      showToast(nextBlocked ? 'کاربر مسدود شد' : 'مسدودیت کاربر برداشته شد');
    } catch (error) {
      showToast(getFriendlyErrorMessage(error), 'error');
    } finally {
      setBusyUid(null);
    }
  };

  const handleExpireLink = async (link: ShortLink) => {
    setBusyExpireSlug(link.slug);
    try {
      const expiredTs = await expireLinkAdmin(link.slug);
      setLinks((prev) =>
        prev.map((l) => (l.slug === link.slug ? { ...l, expiresAt: expiredTs } : l))
      );
      showToast('لینک غیرفعال (منقضی) شد');
    } catch (error) {
      showToast(getFriendlyErrorMessage(error), 'error');
    } finally {
      setBusyExpireSlug(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteShortLink(deleteTarget);
      const removed = deleteTarget.slug;
      setLinks((prev) => prev.filter((l) => l.slug !== removed));
      setClickCounts((prev) => {
        const next = { ...prev };
        delete next[removed];
        return next;
      });
      setAllClicks((prev) => prev.filter((c) => c.slug !== removed));
      if (reportLink?.slug === removed) setReportLink(null);
      if (utmLink?.slug === removed) setUtmLink(null);
      setDeleteTarget(null);
      showToast('لینک حذف شد');
    } catch (error) {
      showToast(getFriendlyErrorMessage(error), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const pieData = [
    { name: 'کلیک UTM', value: overviewStats.utmClicks },
    { name: 'کلیک مستقیم', value: overviewStats.directClicks },
  ];

  // Unauthenticated / Unauthorized gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b101b]">
        <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0b101b] p-5 text-slate-900 dark:text-slate-100"
        dir="rtl"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">پنل مدیریت {SHORT_DOMAIN}</h1>

          {!user ? (
            <>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                برای مشاهده گزارشات و مدیریت کاربران، با حساب ادمین وارد شوید.
              </p>
              {authError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>
              )}
              <button
                type="button"
                onClick={() => void openAuthModal('login')}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>ورود به پنل ادمین</span>
              </button>
            </>
          ) : (
            <>
              <p className="text-xs sm:text-sm text-rose-600 dark:text-rose-400">
                حساب <span dir="ltr" className="font-mono">{user.email}</span> دسترسی مدیریت ندارد.
              </p>
              <div className="flex items-center justify-center gap-2">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>بازگشت به سایت</span>
                </Link>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  خروج
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100 transition-colors"
      dir="rtl"
    >
      {/* Top Admin Header */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors shrink-0"
            >
              <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-sm sm:text-base font-bold whitespace-nowrap">پنل ادمین</span>
            </Link>
            <span className="hidden sm:inline-block text-slate-300 dark:text-slate-700">|</span>
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بازگشت به داشبورد کاربری</span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAdminData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingClicks ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">بروزرسانی</span>
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              title="خروج از حساب"
              aria-label="خروج از حساب"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <ThemeToggle theme={theme} onChange={applyTheme} />
          </div>
        </div>

        {/* Navigation tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 overflow-x-auto">
          <nav className="flex items-center gap-5 min-w-max border-t border-slate-100 dark:border-slate-800/70">
            {(
              [
                { id: 'overview', label: 'نمای کلی', icon: BarChart3 },
                { id: 'users', label: `کاربران (${formatNumberFa(combinedUsers.length)})`, icon: Users },
                { id: 'links', label: `همه لینک‌ها (${formatNumberFa(links.length)})`, icon: Link2 },
                { id: 'utms', label: 'آمار UTM کل', icon: Tag },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? 'text-blue-600 dark:text-blue-400 border-blue-600 dark:border-blue-400'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {loadError && (
          <div className="flex items-center gap-2 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" />
            <span className="text-xs">در حال دریافت اطلاعات کاربران، لینک‌ها و گزارشات...</span>
          </div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {tab === 'overview' && (
              <div className="space-y-5">
                <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کل کاربران</div>
                    <div className="text-2xl font-bold tabular-nums">
                      {formatNumberFa(overviewStats.totalUsers)}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کل لینک‌ها</div>
                    <div className="text-2xl font-bold tabular-nums">
                      {formatNumberFa(overviewStats.totalLinks)}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کل کلیک‌ها</div>
                    <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {formatNumberFa(overviewStats.totalClicks)}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کلیک UTM</div>
                    <div className="text-2xl font-bold tabular-nums">
                      {formatNumberFa(overviewStats.utmClicks)}
                      <span className="text-[11px] font-normal text-slate-500 mr-1">
                        ({formatNumberFa(overviewStats.utmPct)}٪)
                      </span>
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">رمزدار / منقضی</div>
                    <div className="text-2xl font-bold tabular-nums">
                      {formatNumberFa(overviewStats.protectedLinks)} /{' '}
                      {formatNumberFa(overviewStats.expiredLinks)}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کاربر مسدود</div>
                    <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      {formatNumberFa(overviewStats.blockedUsers)}
                    </div>
                  </div>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <section className="lg:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                    <h2 className="text-sm font-semibold">روند ۱۴ روزه کلیک‌ها (UTM و مستقیم)</h2>
                    <div className="h-60 w-full" dir="ltr">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={dailyGrowth} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                          <defs>
                            <linearGradient id="adminUtmGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                              <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                            </linearGradient>
                            <linearGradient id="adminDirectGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#64748b" stopOpacity={0.2} />
                              <stop offset="95%" stopColor="#64748b" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval={2} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: '8px',
                              backgroundColor: '#0f172a',
                              border: '1px solid #1e293b',
                              color: '#f1f5f9',
                              fontSize: '12px',
                            }}
                            formatter={(val, name) => [
                              formatNumberFa(Number(val)),
                              name === 'utm' ? 'کلیک UTM' : name === 'direct' ? 'مستقیم' : 'لینک جدید',
                            ]}
                          />
                          <Area type="monotone" dataKey="utm" stackId="1" stroke="#2563eb" strokeWidth={2} fill="url(#adminUtmGrad)" />
                          <Area type="monotone" dataKey="direct" stackId="1" stroke="#64748b" strokeWidth={1.75} fill="url(#adminDirectGrad)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
                    <h2 className="text-sm font-semibold">سهم ترافیک UTM کل سایت</h2>
                    {allClicks.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                        {loadingClicks ? 'در حال بارگذاری...' : 'کلیکی ثبت نشده است'}
                      </div>
                    ) : (
                      <>
                        <div className="h-44 w-full" dir="ltr">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={72} paddingAngle={2} stroke="none">
                                {pieData.map((entry, idx) => (
                                  <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                                ))}
                              </Pie>
                              <Tooltip
                                contentStyle={{
                                  borderRadius: '8px',
                                  backgroundColor: '#0f172a',
                                  border: '1px solid #1e293b',
                                  color: '#f1f5f9',
                                  fontSize: '12px',
                                }}
                                formatter={(val) => [formatNumberFa(Number(val)), 'کلیک']}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                              دارای UTM
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatNumberFa(overviewStats.utmClicks)} ({formatNumberFa(overviewStats.utmPct)}٪)
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" />
                              مستقیم
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatNumberFa(overviewStats.directClicks)} ({formatNumberFa(100 - overviewStats.utmPct)}٪)
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                  </section>
                </div>

                {/* Top users summary */}
                <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">فعال‌ترین کاربران</h2>
                    <button
                      type="button"
                      onClick={() => setTab('users')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      مشاهده همه
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {combinedUsers.slice(0, 5).map((u) => (
                      <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {u.photoURL ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={u.photoURL} alt={u.displayName || u.email} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover shrink-0" />
                          ) : (
                            <span className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center justify-center shrink-0">
                              {(u.displayName || u.email || u.uid || '?').charAt(0).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {u.displayName || u.email || `کاربر (${u.uid.slice(0, 8)}...)`}
                            </p>
                            <p dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                              {u.email || u.uid}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4 text-xs shrink-0 tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">
                            {formatNumberFa(u.linkCount)} لینک
                          </span>
                          <span className="font-semibold text-blue-600 dark:text-blue-400">
                            {formatNumberFa(u.clickCount)} کلیک
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* USERS TAB */}
            {tab === 'users' && (
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 w-fit">
                    {(
                      [
                        { id: 'all', label: 'همه' },
                        { id: 'active', label: 'فعال' },
                        { id: 'blocked', label: 'مسدود' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setUserStatusFilter(f.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          userStatusFilter === f.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="جستجوی نام، ایمیل یا UID..."
                      className="w-full h-9 pr-8 pl-3 text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0f1623] text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4 text-right font-medium">کاربر</th>
                          <th className="py-3 px-4 text-right font-medium">لینک‌ها</th>
                          <th className="py-3 px-4 text-right font-medium">کلیک‌ها</th>
                          <th className="py-3 px-4 text-right font-medium">آخرین ورود</th>
                          <th className="py-3 px-4 text-right font-medium">وضعیت</th>
                          <th className="py-3 px-4 text-left font-medium">عملیات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredUsers.map((u) => {
                          const isOwnerAdmin = isAdminEmail(u.email);
                          return (
                            <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-[#182030]/60">
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5 min-w-[200px]">
                                  {u.photoURL ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={u.photoURL} alt={u.displayName || u.email} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover shrink-0" />
                                  ) : (
                                    <span className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center shrink-0">
                                      {(u.displayName || u.email || u.uid || '?').charAt(0).toUpperCase()}
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                      <span className="truncate">{u.displayName || 'کاربر بدون نام'}</span>
                                      {isOwnerAdmin && (
                                        <span className="px-1.5 py-0.5 text-[10px] rounded bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
                                          ادمین
                                        </span>
                                      )}
                                    </div>
                                    <div dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                                      {u.email || u.uid}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 tabular-nums font-medium">{formatNumberFa(u.linkCount)}</td>
                              <td className="py-3 px-4 tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                                {formatNumberFa(u.clickCount)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums">
                                {u.lastSeenAtMs
                                  ? formatPersianDateTime(new Date(u.lastSeenAtMs))
                                  : 'قبل از ثبت پروفایل'}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {u.isBlocked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                    <Ban className="w-3 h-3" />
                                    مسدود
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                    فعال
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOwnerFilterUid(u.uid);
                                      setTab('links');
                                    }}
                                    className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
                                  >
                                    لینک‌ها
                                  </button>
                                  {u.hasProfileDoc && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setResetTarget({
                                          uid: u.uid,
                                          email: u.email,
                                          displayName: u.displayName,
                                        })
                                      }
                                      className="px-2.5 py-1.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 rounded-md transition-colors"
                                    >
                                      تغییر رمز
                                    </button>
                                  )}
                                  {!isOwnerAdmin && u.hasProfileDoc && (
                                    <button
                                      type="button"
                                      disabled={busyUid === u.uid}
                                      onClick={() => void handleToggleBlockUser(u)}
                                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors disabled:opacity-50 ${
                                        u.isBlocked
                                          ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20'
                                          : 'text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20'
                                      }`}
                                    >
                                      {busyUid === u.uid
                                        ? '...'
                                        : u.isBlocked
                                          ? 'رفع مسدودیت'
                                          : 'مسدود کردن'}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* ALL LINKS TAB */}
            {tab === 'links' && (
              <section className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="overflow-x-auto">
                      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 min-w-max">
                        {(
                          [
                            { id: 'all', label: 'همه' },
                            { id: 'active', label: 'فعال' },
                            { id: 'protected', label: 'رمزدار' },
                            { id: 'expired', label: 'منقضی' },
                            { id: 'utm', label: 'UTM' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setLinkFilter(f.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              linkFilter === f.id
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {ownerFilterUid && (
                      <button
                        type="button"
                        onClick={() => setOwnerFilterUid(null)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 rounded-lg"
                      >
                        <span>
                          فیلتر کاربر:{' '}
                          <span dir="ltr" className="font-mono">
                            {userByUid.get(ownerFilterUid)?.email || ownerFilterUid.slice(0, 8)}
                          </span>
                        </span>
                        <span className="text-blue-500">×</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 lg:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={linkSearch}
                        onChange={(e) => setLinkSearch(e.target.value)}
                        placeholder="جستجوی اسلاگ، مقصد، ایمیل..."
                        className="w-full h-9 pr-8 pl-3 text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                    <div className="relative shrink-0">
                      <select
                        value={linkSort}
                        onChange={(e) => setLinkSort(e.target.value as LinkSort)}
                        className="h-9 appearance-none pr-3.5 pl-9 text-xs font-medium bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none cursor-pointer"
                      >
                        <option value="newest">جدیدترین</option>
                        <option value="most_clicks">پربازدیدترین</option>
                        <option value="oldest">قدیمی‌ترین</option>
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0f1623] text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4 text-right font-medium">لینک</th>
                          <th className="py-3 px-4 text-right font-medium">مالک</th>
                          <th className="py-3 px-4 text-right font-medium">وضعیت</th>
                          <th className="py-3 px-4 text-right font-medium">کلیک</th>
                          <th className="py-3 px-4 text-right font-medium">ساخت</th>
                          <th className="py-3 px-4 text-left font-medium">عملیات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredLinks.map((link) => {
                          const owner = userByUid.get(link.ownerId);
                          const expired = isLinkExpired(link.expiresAt, nowMs);
                          const utmCount = link.utmCount ?? (hasAnyUtm(link) ? 1 : 0);
                          return (
                            <tr key={link.slug} className="hover:bg-slate-50/70 dark:hover:bg-[#182030]/60">
                              <td className="py-3 px-4 max-w-[260px]">
                                <div className="flex items-center gap-2">
                                  <a
                                    href={`/${link.slug}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    dir="ltr"
                                    className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline truncate"
                                  >
                                    {formatDisplayShortUrl(link.slug)}
                                  </a>
                                  {utmCount > 0 && (
                                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 tabular-nums shrink-0">
                                      {formatNumberFa(utmCount)} UTM
                                    </span>
                                  )}
                                </div>
                                <p dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {link.originalUrl}
                                </p>
                              </td>
                              <td className="py-3 px-4 max-w-[180px]">
                                <div dir="ltr" className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                                  {owner?.email || link.ownerId}
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {expired ? (
                                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                                    <Clock className="w-3 h-3" />
                                    منقضی
                                  </span>
                                ) : link.isPasswordProtected ? (
                                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                                    <Lock className="w-3 h-3" />
                                    رمزدار
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                                    <Link2 className="w-3 h-3" />
                                    فعال
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 font-semibold tabular-nums">
                                {formatNumberFa(clickCounts[link.slug] ?? 0)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatPersianDate(link.createdAt)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="flex items-center justify-end gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setReportLink(link)}
                                    title="گزارش کامل"
                                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15 rounded-lg transition-colors"
                                  >
                                    <BarChart3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setUtmLink(link)}
                                    title="مدیریت UTM"
                                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15 rounded-lg transition-colors"
                                  >
                                    <Tag className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQrLink(link)}
                                    title="کیوآرکد"
                                    className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                                  >
                                    <QrCode className="w-3.5 h-3.5" />
                                  </button>
                                  <a
                                    href={`/${link.slug}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="باز کردن"
                                    className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                  {!expired && (
                                    <button
                                      type="button"
                                      disabled={busyExpireSlug === link.slug}
                                      onClick={() => void handleExpireLink(link)}
                                      title="غیرفعال‌سازی فوری"
                                      className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-500/10 rounded-lg transition-colors disabled:opacity-50"
                                    >
                                      <Ban className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(link)}
                                    title="حذف"
                                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}

            {/* GLOBAL UTMS TAB */}
            {tab === 'utms' && (
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Tag className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h2 className="text-sm font-semibold">تحلیل تجمیعی UTM در کل سیستم</h2>
                    <span className="text-xs text-slate-500 tabular-nums">
                      ({formatNumberFa(overviewStats.sourceCount)} منبع ·{' '}
                      {formatNumberFa(overviewStats.campaignCount)} کمپین)
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 w-fit">
                    {(
                      [
                        { id: 'source', label: 'منبع' },
                        { id: 'medium', label: 'رسانه' },
                        { id: 'campaign', label: 'کمپین' },
                        { id: 'combo', label: 'ترکیب کامل' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setUtmDimension(d.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          utmDimension === d.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                {allClicks.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500 bg-slate-50 dark:bg-[#0f1623] rounded-xl">
                    کلیکی برای تحلیل UTM ثبت نشده است
                  </p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="h-64 w-full" dir="ltr">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={utmBreakdown.slice(0, 8)} margin={{ top: 8, right: 12, left: -16, bottom: 12 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: '8px',
                              backgroundColor: '#0f172a',
                              border: '1px solid #1e293b',
                              color: '#f1f5f9',
                              fontSize: '12px',
                            }}
                            formatter={(val) => [formatNumberFa(Number(val)), 'کلیک']}
                          />
                          <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={42}>
                            {utmBreakdown.slice(0, 8).map((entry) => (
                              <Cell key={entry.key} fill={entry.isDirect ? '#94a3b8' : '#2563eb'} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <th className="py-2 text-right font-medium">مقدار</th>
                            <th className="py-2 text-right font-medium">لینک‌ها</th>
                            <th className="py-2 text-left font-medium">کلیک / سهم</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {utmBreakdown.slice(0, 12).map((item) => (
                            <tr key={item.key}>
                              <td className="py-2.5 max-w-[200px]">
                                <span
                                  dir={item.isDirect ? 'rtl' : 'ltr'}
                                  className={`block truncate ${
                                    item.isDirect ? 'text-slate-500' : 'font-mono font-medium'
                                  }`}
                                >
                                  {item.label}
                                </span>
                                <div className="mt-1 h-1 w-full max-w-[140px] bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${item.isDirect ? 'bg-slate-400' : 'bg-blue-600'}`}
                                    style={{ width: `${item.pct}%` }}
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 tabular-nums">{formatNumberFa(item.linkCount)}</td>
                              <td className="py-2.5 text-left tabular-nums whitespace-nowrap">
                                <span className="font-semibold">{formatNumberFa(item.count)}</span>{' '}
                                <span className="text-[11px] text-slate-500">({formatNumberFa(item.pct)}٪)</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Modals */}
      <QrModal link={qrLink} onClose={() => setQrLink(null)} />

      <AnalyticsDrawer
        key={reportLink?.slug ?? 'admin-report-closed'}
        link={reportLink}
        totalCount={reportLink ? clickCounts[reportLink.slug] ?? 0 : 0}
        onClose={() => setReportLink(null)}
        onClicksChanged={(slug, nextCount) =>
          setClickCounts((prev) => ({ ...prev, [slug]: nextCount }))
        }
      />

      <UtmManagerModal
        key={utmLink?.slug ?? 'admin-utm-closed'}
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

      <DeleteConfirmModal
        link={deleteTarget}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />

      <AdminResetPasswordModal
        key={resetTarget?.uid ?? 'reset-closed'}
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onSuccess={() => showToast('رمز عبور کاربر تغییر کرد')}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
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
