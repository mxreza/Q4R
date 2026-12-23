'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  Pencil,
  Pin,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  extractDomain,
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

export type LinkFilter = 'all' | 'pinned' | 'protected' | 'expired' | 'utm';
export type LinkSort = 'pinned_newest' | 'most_clicks' | 'oldest';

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
}

const FILTER_TABS: { id: LinkFilter; label: string }[] = [
  { id: 'all', label: 'همه' },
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
}: LinksTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<LinkFilter>('all');
  const [sort, setSort] = useState<LinkSort>('pinned_newest');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = links.filter((item) => {
      if (filter === 'pinned' && !item.isPinned) return false;
      if (filter === 'protected' && !item.isPasswordProtected) return false;
      if (filter === 'expired' && !isLinkExpired(item.expiresAt, nowMs)) return false;
      if (filter === 'utm' && !hasAnyUtm(item) && !(item.utmCount && item.utmCount > 0)) {
        return false;
      }
      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.originalUrl.toLowerCase().includes(q) ||
        item.utmCampaign.toLowerCase().includes(q) ||
        item.utmSource.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sort === 'pinned_newest') {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        const ta = toMillisSafe(a.createdAt) ?? 0;
        const tb = toMillisSafe(b.createdAt) ?? 0;
        return tb - ta;
      }
      if (sort === 'most_clicks') {
        const ca = clickCounts[a.slug] ?? 0;
        const cb = clickCounts[b.slug] ?? 0;
        if (cb !== ca) return cb - ca;
        return a.isPinned === b.isPinned ? 0 : a.isPinned ? -1 : 1;
      }
      const ta = toMillisSafe(a.createdAt) ?? 0;
      const tb = toMillisSafe(b.createdAt) ?? 0;
      return ta - tb;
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
      ) : filteredLinks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-[#111827]/70 py-12 px-6 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {links.length === 0
              ? 'اولین لینک خود را در کادر بالا کوتاه کنید'
              : 'لینکی با این فیلتر پیدا نشد'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredLinks.map((link) => {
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

                  {!expired && (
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
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors tabular-nums"
                    title="مشاهده گزارش کلیک"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                    <span>{formatNumberFa(clicks)} کلیک</span>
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
