'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Loader2,
  Lock,
  LogIn,
  MousePointerClick,
  QrCode,
  Search,
  Tag,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from './auth-provider';
import { ThemeToggle } from './theme-toggle';
import { QrModal } from './qr-modal';
import {
  deleteBatch,
  fetchBatchReport,
  type BatchBreakdownItem,
  type BatchReportData,
} from '@/lib/link-service';
import {
  formatDisplayShortUrl,
  formatNumberFa,
  formatPersianDateTime,
  formatShortUrl,
  isLinkExpired,
  type ShortLink,
} from '@/lib/link-utils';
import { downloadLinksCsv, downloadLinksExcel } from '@/lib/export-links';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';

function BreakdownCard({
  title,
  items,
  total,
  labelMap,
}: {
  title: string;
  items: BatchBreakdownItem[];
  total: number;
  labelMap?: Record<string, string>;
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-3">
      <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">
          هنوز داده‌ای ثبت نشده است
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
            const displayLabel = labelMap?.[item.label] ?? item.label;
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span dir="ltr" className="font-mono text-slate-700 dark:text-slate-300 truncate">
                    {displayLabel}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {formatNumberFa(item.count)} ({formatNumberFa(pct)}٪)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
                    style={{ width: `${Math.max(pct, item.count > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const DEVICE_LABELS: Record<string, string> = {
  mobile: 'موبایل',
  desktop: 'دسکتاپ',
  tablet: 'تبلت',
};

export function BatchReportClient({ batchId }: { batchId: string }) {
  const router = useRouter();
  const { user, authReady, openAuthModal } = useAuth();
  const uid = user?.uid ?? null;

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [report, setReport] = useState<BatchReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'order' | 'clicks_desc' | 'clicks_asc'>('clicks_desc');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<{
    slug: string;
    title: string;
    originalUrl: string;
  } | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchBatchReport(batchId);
      setReport(data);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [batchId]);

  useEffect(() => {
    if (!authReady) return;
    if (!uid) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      return;
    }
    void loadReport();
  }, [authReady, uid, loadReport]);

  const filteredLinks = useMemo(() => {
    if (!report) return [] as { link: ShortLink; index: number; clicks: number }[];
    const q = searchQuery.trim().toLowerCase();
    const mapped = report.links.map((link, index) => ({
      link,
      index: index + 1,
      clicks: report.clickCounts[link.slug] ?? 0,
    }));
    const filtered = q
      ? mapped.filter(
          (row) =>
            row.link.slug.toLowerCase().includes(q) ||
            row.link.title.toLowerCase().includes(q) ||
            row.link.utmContent.toLowerCase().includes(q)
        )
      : mapped;
    return filtered.sort((a, b) => {
      if (sortBy === 'clicks_desc') return b.clicks - a.clicks || a.index - b.index;
      if (sortBy === 'clicks_asc') return a.clicks - b.clicks || a.index - b.index;
      return a.index - b.index;
    });
  }, [report, searchQuery, sortBy]);

  const maxTimeline = useMemo(() => {
    if (!report) return 1;
    return Math.max(1, ...report.timeline.map((d) => d.count));
  }, [report]);

  const handleDownloadExcel = async () => {
    if (!report) return;
    setExportingExcel(true);
    try {
      const base = report.batch.batchLabel
        ? `q4r-${report.batch.batchLabel.replace(/\s+/g, '-')}`
        : `q4r-batch-${report.batch.batchId}`;
      await downloadLinksExcel(report.links, base);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!report) return;
    const base = report.batch.batchLabel
      ? `q4r-${report.batch.batchLabel.replace(/\s+/g, '-')}`
      : `q4r-batch-${report.batch.batchId}`;
    downloadLinksCsv(report.links, base);
  };

  const handleCopyAll = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(
        report.links.map((item) => formatShortUrl(item.slug)).join('\n')
      );
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyOne = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(formatShortUrl(slug));
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((curr) => (curr === slug ? null : curr)), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteBatch(batchId);
      router.push('/');
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const avgClicks =
    report && report.batch.linkCount > 0
      ? (report.batch.totalClicks / report.batch.linkCount).toFixed(1)
      : '0';

  const expired = report ? isLinkExpired(report.batch.expiresAt) : false;

  return (
    <div
      dir="rtl"
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100 transition-colors duration-150"
    >
      {/* Top Bar */}
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623]">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowRight className="w-4 h-4" />
              <span>بازگشت به داشبورد</span>
            </Link>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">
                {report?.batch.batchLabel || 'گزارش گروه لینک‌ها'}
              </span>
            </span>
          </div>

          <ThemeToggle theme={theme} onChange={applyTheme} />
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6">
        {!authReady || loading ? (
          <div className="flex items-center justify-center py-28">
            <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" />
          </div>
        ) : !user ? (
          <div className="max-w-md mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center space-y-4">
            <Layers className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
            <div className="space-y-1">
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                ورود به حساب کاربری
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                برای مشاهده گزارش کامل این گروه لینک‌ها، لطفاً وارد حساب خود شوید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void openAuthModal('login')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>ورود</span>
            </button>
          </div>
        ) : error || !report ? (
          <div className="max-w-md mx-auto rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-[#111827] p-8 text-center space-y-4">
            <AlertCircle className="w-8 h-8 text-rose-600 dark:text-rose-400 mx-auto" />
            <p className="text-sm text-slate-700 dark:text-slate-300">
              {error || 'گروه لینک پیدا نشد.'}
            </p>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بازگشت به صفحه اصلی</span>
            </Link>
          </div>
        ) : (
          <>
            {/* Batch Header & Export Actions */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                    {report.batch.batchLabel ||
                      `گروه ${formatNumberFa(report.batch.linkCount)} لینک`}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/60 tabular-nums">
                    {formatNumberFa(report.batch.linkCount)} لینک
                  </span>
                  {expired ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      <Clock className="w-3 h-3" />
                      منقضی
                    </span>
                  ) : report.batch.isPasswordProtected ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      <Lock className="w-3 h-3" />
                      رمزدار
                    </span>
                  ) : null}
                </div>

                <a
                  href={report.batch.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="text-xs font-mono text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline block truncate text-right"
                >
                  {report.batch.originalUrl}
                </a>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {report.batch.createdAt && (
                    <span>ساخت: {formatPersianDateTime(report.batch.createdAt)}</span>
                  )}
                  <span>
                    انقضا:{' '}
                    {report.batch.expiresAt
                      ? formatPersianDateTime(report.batch.expiresAt)
                      : 'دائمی'}
                  </span>
                  {(report.batch.utmSource || report.batch.utmMedium || report.batch.utmCampaign) && (
                    <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                      <Tag className="w-3 h-3" />
                      <span dir="ltr" className="font-mono">
                        {[
                          report.batch.utmSource,
                          report.batch.utmMedium,
                          report.batch.utmCampaign,
                        ]
                          .filter(Boolean)
                          .join(' / ')}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel()}
                  disabled={exportingExcel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {exportingExcel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                  )}
                  <span>دانلود اکسل (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>دانلود CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyAll()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-900/60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copiedAll ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAll ? 'کپی شد' : 'کپی همه'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف گروه</span>
                </button>
              </div>
            </section>

            {/* KPI Cards */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>کل کلیک‌ها</span>
                  <MousePointerClick className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatNumberFa(report.batch.totalClicks)}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>تعداد لینک‌ها</span>
                  <Layers className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatNumberFa(report.batch.linkCount)}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>میانگین کلیک</span>
                  <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p dir="ltr" className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white text-right">
                  {avgClicks}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>لینک‌های کلیک‌خورده</span>
                  <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatNumberFa(report.batch.clickedLinksCount)}
                  <span className="text-xs font-normal text-slate-400 dark:text-slate-500 mr-1">
                    / {formatNumberFa(report.batch.linkCount)}
                  </span>
                </p>
              </div>
            </section>

            {/* 14-day timeline chart */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  روند کلیک ۱۴ روز گذشته
                </h2>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  مجموع: {formatNumberFa(report.timeline.reduce((s, d) => s + d.count, 0))} کلیک
                </span>
              </div>

              <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1.5 sm:gap-2 items-end h-36 pt-4">
                {report.timeline.map((day) => {
                  const pct = Math.round((day.count / maxTimeline) * 100);
                  const shortDate = day.dayKey.slice(5); // MM-DD
                  return (
                    <div
                      key={day.dayKey}
                      className="flex flex-col items-center justify-end gap-1.5 h-full min-w-0 group"
                      title={`${day.dayKey}: ${day.count} کلیک`}
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            day.count > 0
                              ? 'bg-blue-600 dark:bg-blue-500 group-hover:bg-blue-500 dark:group-hover:bg-blue-400'
                              : 'bg-slate-100 dark:bg-slate-800'
                          }`}
                          style={{ height: `${Math.max(pct, day.count > 0 ? 8 : 4)}%` }}
                        />
                      </div>
                      <span
                        dir="ltr"
                        className="text-[9px] sm:text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate w-full text-center"
                      >
                        {shortDate}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Breakdowns Grid */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <BreakdownCard
                title="دستگاه‌ها"
                items={report.devices}
                total={report.batch.totalClicks}
                labelMap={DEVICE_LABELS}
              />
              <BreakdownCard
                title="مرورگرها"
                items={report.browsers}
                total={report.batch.totalClicks}
              />
              <BreakdownCard
                title="سیستم‌عامل"
                items={report.os}
                total={report.batch.totalClicks}
              />
              <BreakdownCard
                title="منابع ارجاع"
                items={report.referrers}
                total={report.batch.totalClicks}
              />
            </section>

            {/* Per-link Table */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  جزئیات همه لینک‌های گروه ({formatNumberFa(filteredLinks.length)})
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:w-52">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="جستجو در لینک‌ها..."
                      className="w-full h-8 pr-8 pl-3 text-xs bg-slate-50 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'order' | 'clicks_desc' | 'clicks_asc')
                    }
                    className="h-8 px-2.5 text-xs bg-slate-50 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 focus:outline-none"
                  >
                    <option value="clicks_desc">بیشترین کلیک</option>
                    <option value="clicks_asc">کمترین کلیک</option>
                    <option value="order">ترتیب ساخت</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0f1623] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-medium w-12 text-center">#</th>
                      <th className="py-2.5 px-3 font-medium">لینک کوتاه</th>
                      <th className="py-2.5 px-3 font-medium">عنوان / UTM</th>
                      <th className="py-2.5 px-3 font-medium text-center">کلیک</th>
                      <th className="py-2.5 px-3 font-medium text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredLinks.map(({ link, index, clicks }) => {
                      const isCopied = copiedSlug === link.slug;
                      return (
                        <tr
                          key={link.slug}
                          className="hover:bg-slate-50/70 dark:hover:bg-[#151e30] transition-colors"
                        >
                          <td className="py-2.5 px-3 text-center text-slate-400 tabular-nums">
                            {formatNumberFa(index)}
                          </td>
                          <td className="py-2.5 px-3">
                            <a
                              href={`/${link.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              dir="ltr"
                              className="font-mono font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                            >
                              {formatDisplayShortUrl(link.slug)}
                            </a>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {link.title && <span>{link.title}</span>}
                              {link.utmContent && (
                                <span
                                  dir="ltr"
                                  className="font-mono text-[11px] text-slate-400 dark:text-slate-500"
                                >
                                  {link.utmContent}
                                </span>
                              )}
                              {!link.title && !link.utmContent && (
                                <span className="text-slate-400">—</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                            {formatNumberFa(clicks)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleCopyOne(link.slug)}
                                title="کپی"
                                aria-label="کپی"
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {isCopied ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQrLink({
                                    slug: link.slug,
                                    title: link.title,
                                    originalUrl: link.originalUrl,
                                  })
                                }
                                title="کیوآرکد"
                                aria-label="کیوآرکد"
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={`/${link.slug}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="باز کردن"
                                aria-label="باز کردن"
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>

      <QrModal link={qrLink} onClose={() => setQrLink(null)} />

      <AnimatePresence>
        {confirmDeleteOpen && report && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
            onClick={() => {
              if (!deleting) setConfirmDeleteOpen(false);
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
                  همه {formatNumberFa(report.batch.linkCount)} لینک داخل این گروه و آمار کلیک آن‌ها به‌طور کامل حذف می‌شوند.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>حذف کل گروه</span>
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="flex-1 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  انصراف
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
