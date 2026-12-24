'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Pin,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { downloadLinksCsv, downloadLinksExcel } from '@/lib/export-links';
import {
  extractDomain,
  formatAutoDeleteRemainingFa,
  formatDisplayShortUrl,
  formatNumberFa,
  formatPersianDate,
  formatRemainingTimeFa,
  formatShortUrl,
  hasAnyUtm,
  isLinkExpired,
  toMillisSafe,
  type ShortLink,
} from '@/lib/link-utils';
import { InlineQr } from './inline-qr';

export type LinkFilter = 'all' | 'batch' | 'pinned' | 'protected' | 'expired' | 'utm';
export type LinkSort = 'pinned_newest' | 'most_clicks' | 'oldest';

export interface LinkBatchGroup {
  batchId: string;
  batchLabel: string;
  originalUrl: string;
  links: ShortLink[];
  totalClicks: number;
  isPasswordProtected: boolean;
  expiresAt: ShortLink['expiresAt'];
  createdAt: ShortLink['createdAt'];
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}

type DisplayEntry =
  | { kind: 'single'; sortMs: number; clicks: number; isPinned: boolean; link: ShortLink }
  | { kind: 'batch'; sortMs: number; clicks: number; isPinned: boolean; batch: LinkBatchGroup };

interface LinksTableProps {
  links: ShortLink[];
  clickCounts: Record<string, number>;
  loading: boolean;
  isDark: boolean;
  onTogglePin: (link: ShortLink) => void;
  onOpenQr: (link: ShortLink) => void;
  onOpenReport: (link: ShortLink) => void;
  onOpenUtmManager: (link: ShortLink) => void;
  onEdit: (link: ShortLink) => void;
  onDelete: (link: ShortLink) => void;
  onDeleteBatch: (batch: LinkBatchGroup) => void;
}

const FILTER_TABS: { id: LinkFilter; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'batch', label: 'گروهی' },
  { id: 'pinned', label: 'پین‌شده' },
  { id: 'protected', label: 'رمزدار' },
  { id: 'expired', label: 'منقضی' },
  { id: 'utm', label: 'UTM' },
];

const MONOGRAM_COLORS = [
  'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  'bg-slate-300 text-slate-800 dark:bg-slate-700 dark:text-slate-200',
];

function getDomainBadgeColor(domain: string): string {
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = domain.charCodeAt(i) + ((hash << 5) - hash);
  }
  return MONOGRAM_COLORS[Math.abs(hash) % MONOGRAM_COLORS.length];
}

export function LinksTable({
  links,
  clickCounts,
  loading,
  isDark,
  onTogglePin,
  onOpenQr,
  onOpenReport,
  onOpenUtmManager,
  onEdit,
  onDelete,
  onDeleteBatch,
}: LinksTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<LinkFilter>('all');
  const [sort, setSort] = useState<LinkSort>('pinned_newest');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [copiedBatchId, setCopiedBatchId] = useState<string | null>(null);
  const [exportingBatchId, setExportingBatchId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const entries = useMemo<DisplayEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const batchMap = new Map<string, ShortLink[]>();
    const singles: ShortLink[] = [];

    for (const item of links) {
      if (item.batchId && item.batchId.trim()) {
        const key = item.batchId.trim();
        const arr = batchMap.get(key);
        if (arr) arr.push(item);
        else batchMap.set(key, [item]);
      } else {
        singles.push(item);
      }
    }

    const out: DisplayEntry[] = [];

    for (const [batchId, groupLinks] of batchMap.entries()) {
      const sample = groupLinks[0];
      const totalClicks = groupLinks.reduce((sum, l) => sum + (clickCounts[l.slug] ?? 0), 0);
      const batchExpired = isLinkExpired(sample.expiresAt, nowMs);
      const batchHasUtm =
        Boolean(sample.utmSource || sample.utmMedium || sample.utmCampaign) ||
        groupLinks.some((l) => hasAnyUtm(l));

      if (filter === 'pinned') continue;
      if (filter === 'protected' && !sample.isPasswordProtected) continue;
      if (filter === 'expired' && !batchExpired) continue;
      if (filter === 'utm' && !batchHasUtm) continue;

      if (q) {
        const matchesBatch =
          (sample.batchLabel || '').toLowerCase().includes(q) ||
          sample.originalUrl.toLowerCase().includes(q) ||
          batchId.toLowerCase().includes(q) ||
          groupLinks.some(
            (l) =>
              l.slug.toLowerCase().includes(q) ||
              l.title.toLowerCase().includes(q) ||
              l.utmCampaign.toLowerCase().includes(q) ||
              l.utmSource.toLowerCase().includes(q)
          );
        if (!matchesBatch) continue;
      }

      const newestMs = Math.max(...groupLinks.map((l) => toMillisSafe(l.createdAt) ?? 0));
      out.push({
        kind: 'batch',
        sortMs: newestMs,
        clicks: totalClicks,
        isPinned: false,
        batch: {
          batchId,
          batchLabel: sample.batchLabel || '',
          originalUrl: sample.originalUrl,
          links: groupLinks,
          totalClicks,
          isPasswordProtected: sample.isPasswordProtected,
          expiresAt: sample.expiresAt,
          createdAt: sample.createdAt,
          utmSource: sample.utmSource,
          utmMedium: sample.utmMedium,
          utmCampaign: sample.utmCampaign,
        },
      });
    }

    if (filter !== 'batch') {
      for (const item of singles) {
        if (filter === 'pinned' && !item.isPinned) continue;
        if (filter === 'protected' && !item.isPasswordProtected) continue;
        if (filter === 'expired' && !isLinkExpired(item.expiresAt, nowMs)) continue;
        if (filter === 'utm' && !hasAnyUtm(item) && !(item.utmCount && item.utmCount > 0)) {
          continue;
        }
        if (q) {
          const matches =
            item.slug.toLowerCase().includes(q) ||
            item.title.toLowerCase().includes(q) ||
            item.originalUrl.toLowerCase().includes(q) ||
            item.utmCampaign.toLowerCase().includes(q) ||
            item.utmSource.toLowerCase().includes(q);
          if (!matches) continue;
        }
        out.push({
          kind: 'single',
          sortMs: toMillisSafe(item.createdAt) ?? 0,
          clicks: clickCounts[item.slug] ?? 0,
          isPinned: item.isPinned,
          link: item,
        });
      }
    }

    return out.sort((a, b) => {
      if (sort === 'pinned_newest') {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.sortMs - a.sortMs;
      }
      if (sort === 'most_clicks') {
        if (b.clicks !== a.clicks) return b.clicks - a.clicks;
        return a.isPinned === b.isPinned ? b.sortMs - a.sortMs : a.isPinned ? -1 : 1;
      }
      return a.sortMs - b.sortMs;
    });
  }, [links, searchQuery, filter, sort, clickCounts, nowMs]);

  const handleCopy = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(formatShortUrl(slug));
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((prev) => (prev === slug ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyBatchAll = async (batch: LinkBatchGroup) => {
    try {
      await navigator.clipboard.writeText(
        batch.links.map((item) => formatShortUrl(item.slug)).join('\n')
      );
      setCopiedBatchId(batch.batchId);
      setTimeout(() => setCopiedBatchId((prev) => (prev === batch.batchId ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportBatchExcel = async (batch: LinkBatchGroup) => {
    setExportingBatchId(batch.batchId);
    try {
      const base = batch.batchLabel
        ? `q4r-${batch.batchLabel.replace(/\s+/g, '-')}`
        : `q4r-batch-${batch.batchId}`;
      await downloadLinksExcel(batch.links, base);
    } finally {
      setExportingBatchId((curr) => (curr === batch.batchId ? null : curr));
    }
  };

  const handleExportBatchCsv = (batch: LinkBatchGroup) => {
    const base = batch.batchLabel
      ? `q4r-${batch.batchLabel.replace(/\s+/g, '-')}`
      : `q4r-batch-${batch.batchId}`;
    downloadLinksCsv(batch.links, base);
  };

  return (
    <section className="w-full max-w-6xl mx-auto">
      {/* Compact filter bar */}
      {links.length > 0 && (
        <div className="mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="overflow-x-auto -mx-1 px-1">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 min-w-max">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو..."
                aria-label="جستجو در لینک‌ها"
                className="w-full h-9 pr-8 pl-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none transition-colors"
              />
            </div>

            <div className="relative shrink-0">
              <select
                aria-label="مرتب‌سازی"
                value={sort}
                onChange={(e) => setSort(e.target.value as LinkSort)}
                className="h-9 appearance-none pr-3.5 pl-9 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none transition-colors cursor-pointer"
              >
                <option value="pinned_newest">جدیدترین</option>
                <option value="most_clicks">پربازدیدترین</option>
                <option value="oldest">قدیمی‌ترین</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      )}

      {/* Responsive Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 animate-pulse flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-48 max-w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
                </div>
                <div className="w-10 h-10 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0" />
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-6 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-[#111827]/70 py-12 px-6 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {links.length === 0
              ? 'اولین لینک خود را در کادر بالا کوتاه کنید'
              : 'لینکی با این فیلتر پیدا نشد'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {entries.map((entry) => {
            if (entry.kind === 'batch') {
              const { batch } = entry;
              const domain = extractDomain(batch.originalUrl);
              const letter = (domain[0] || 'B').toUpperCase();
              const expired = isLinkExpired(batch.expiresAt, nowMs);
              const remainingLabel = formatRemainingTimeFa(batch.expiresAt, nowMs);
              const isCopied = copiedBatchId === batch.batchId;
              const isExporting = exportingBatchId === batch.batchId;
              const hasUtm = Boolean(batch.utmSource || batch.utmMedium || batch.utmCampaign);

              return (
                <article
                  key={`batch-${batch.batchId}`}
                  className={`rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/25 dark:bg-blue-950/15 p-4 flex flex-col justify-between gap-3.5 transition-colors hover:border-blue-300 dark:hover:border-blue-800 ${
                    expired ? 'opacity-75' : ''
                  }`}
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-blue-600/10 dark:bg-blue-500/20 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                          <Layers className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/batches/${encodeURIComponent(batch.batchId)}`}
                            className="text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors block truncate"
                          >
                            {batch.batchLabel ||
                              `گروه ${formatNumberFa(batch.links.length)} لینک`}
                          </Link>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mt-0.5 text-[10px] font-medium rounded bg-blue-100/80 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 tabular-nums">
                            {formatNumberFa(batch.links.length)} لینک
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-md text-[11px] font-semibold flex items-center justify-center shrink-0 ${getDomainBadgeColor(
                          domain
                        )}`}
                        aria-hidden="true"
                      >
                        {letter}
                      </span>
                      <p
                        dir="ltr"
                        className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate min-w-0"
                        title={batch.originalUrl}
                      >
                        {batch.originalUrl}
                      </p>
                    </div>

                    {hasUtm && (
                      <div className="flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 truncate">
                        <Tag className="w-3 h-3 shrink-0" />
                        <span dir="ltr" className="font-mono truncate">
                          {[batch.utmSource, batch.utmMedium, batch.utmCampaign]
                            .filter(Boolean)
                            .join(' / ')}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {expired ? (
                      <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                        <Clock className="w-3 h-3" />
                        <span>منقضی</span>
                      </span>
                    ) : batch.isPasswordProtected ? (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                        <Lock className="w-3 h-3" />
                        <span>رمزدار</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                        <Link2 className="w-3 h-3" />
                        <span>فعال</span>
                      </span>
                    )}
                    {expired ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-rose-600/80 dark:text-rose-400/80">
                          {formatAutoDeleteRemainingFa(batch.expiresAt, nowMs)}
                        </span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{remainingLabel ?? 'دائمی'}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatPersianDate(batch.createdAt)}</span>
                  </div>

                  <div className="pt-3 border-t border-blue-200/70 dark:border-blue-900/50 flex items-center justify-between gap-2">
                    <Link
                      href={`/batches/${encodeURIComponent(batch.batchId)}`}
                      title="باز کردن صفحه گزارش گروه"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-100/70 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-800/70 rounded-lg transition-colors tabular-nums whitespace-nowrap"
                    >
                      <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatNumberFa(batch.totalClicks)} کلیک</span>
                      <span className="opacity-50" aria-hidden="true">
                        ·
                      </span>
                      <span>گزارش</span>
                    </Link>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleExportBatchExcel(batch)}
                        title="دانلود اکسل (.xlsx)"
                        aria-label="دانلود اکسل"
                        className="inline-flex items-center justify-center w-8 h-8 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition-colors disabled:opacity-50"
                      >
                        {isExporting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportBatchCsv(batch)}
                        title="دانلود CSV"
                        aria-label="دانلود CSV"
                        className="inline-flex items-center justify-center w-8 h-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyBatchAll(batch)}
                        title={isCopied ? 'کپی شد' : 'کپی همه لینک‌ها'}
                        aria-label="کپی همه لینک‌ها"
                        className="inline-flex items-center justify-center w-8 h-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBatch(batch)}
                        title="حذف کل گروه"
                        aria-label="حذف کل گروه"
                        className="inline-flex items-center justify-center w-8 h-8 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            }

            const link = entry.link;
            const clicks = clickCounts[link.slug] ?? 0;
            const domain = extractDomain(link.originalUrl);
            const letter = (domain[0] || 'L').toUpperCase();
            const isCopied = copiedSlug === link.slug;
            const utmActive = hasAnyUtm(link);
            const utmCount = link.utmCount ?? (utmActive ? 1 : 0);
            const expired = isLinkExpired(link.expiresAt, nowMs);
            const remainingLabel = formatRemainingTimeFa(link.expiresAt, nowMs);

            return (
              <article
                key={link.slug}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                  link.isPinned
                    ? 'bg-blue-50/30 dark:bg-blue-500/[0.05] border-blue-300 dark:border-blue-800/80'
                    : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                } ${expired ? 'opacity-75' : ''}`}
              >
                {/* Top row: Short URL + Copy + Inline QR */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <a
                        href={`/${link.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline truncate"
                      >
                        {formatDisplayShortUrl(link.slug)}
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopy(link.slug)}
                        title={isCopied ? 'کپی شد' : 'کپی لینک'}
                        aria-label={`کپی ${formatDisplayShortUrl(link.slug)}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Destination URL */}
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-md text-[11px] font-semibold flex items-center justify-center shrink-0 ${getDomainBadgeColor(
                          domain
                        )}`}
                        aria-hidden="true"
                      >
                        {letter}
                      </span>
                      <p
                        dir="ltr"
                        className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate min-w-0"
                        title={link.originalUrl}
                      >
                        {link.originalUrl}
                      </p>
                    </div>

                    {(link.title || utmCount > 0) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {link.title && <span className="truncate">{link.title}</span>}
                        {link.title && utmCount > 0 && <span aria-hidden="true">·</span>}
                        {utmCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenUtmManager(link)}
                            className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                          >
                            <Tag className="w-3 h-3 shrink-0" />
                            <span className="tabular-nums">{formatNumberFa(utmCount)} UTM</span>
                            {link.utmSource && utmCount === 1 && (
                              <span dir="ltr" className="font-mono text-slate-500 dark:text-slate-400">
                                ({link.utmSource})
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    <InlineQr
                      slug={link.slug}
                      isDark={isDark}
                      onClick={() => onOpenQr(link)}
                    />
                  </div>
                </div>

                {/* Meta line (unboxed text) */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {expired ? (
                    <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                      <Clock className="w-3 h-3" />
                      <span>منقضی</span>
                    </span>
                  ) : link.isPasswordProtected ? (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                      <Lock className="w-3 h-3" />
                      <span>رمزدار</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                      <Link2 className="w-3 h-3" />
                      <span>فعال</span>
                    </span>
                  )}

                  {expired ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-rose-600/80 dark:text-rose-400/80">
                        {formatAutoDeleteRemainingFa(link.expiresAt, nowMs)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{remainingLabel ?? 'دائمی'}</span>
                    </>
                  )}

                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatPersianDate(link.createdAt)}</span>
                </div>

                {/* Bottom action row */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReport(link)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-300 bg-slate-100/80 dark:bg-slate-800/70 hover:bg-blue-50 dark:hover:bg-blue-500/15 border border-slate-200/80 dark:border-slate-700/70 hover:border-blue-200 dark:hover:border-blue-800/70 rounded-lg transition-colors tabular-nums whitespace-nowrap"
                    title="مشاهده گزارش کلیک"
                    aria-label="مشاهده گزارش کلیک"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>{formatNumberFa(clicks)} کلیک</span>
                    <span className="opacity-45" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">گزارش</span>
                  </button>

                  <div className="flex items-center gap-0.5">
                    <a
                      href={`/${link.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="باز کردن"
                      aria-label={`باز کردن ${formatDisplayShortUrl(link.slug)}`}
                      className="inline-flex items-center justify-center w-8 h-8 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onTogglePin(link)}
                      title={link.isPinned ? 'برداشتن پین' : 'پین'}
                      aria-label={link.isPinned ? 'برداشتن پین' : 'پین'}
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
                        link.isPinned
                          ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/15'
                          : 'text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenUtmManager(link)}
                      title="مدیریت UTMها"
                      aria-label="مدیریت UTMها"
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
                        utmCount > 0
                          ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/15'
                          : 'text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(link)}
                      title="ویرایش"
                      aria-label="ویرایش"
                      className="inline-flex items-center justify-center w-8 h-8 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(link)}
                      title="حذف"
                      aria-label="حذف"
                      className="inline-flex items-center justify-center w-8 h-8 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
