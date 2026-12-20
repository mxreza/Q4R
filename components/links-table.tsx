'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Check,
  Copy,
  Link2,
  Lock,
  Pencil,
  Pin,
  Search,
  Trash2,
} from 'lucide-react';
import {
  extractDomain,
  formatDisplayShortUrl,
  formatNumberFa,
  formatPersianDate,
  formatShortUrl,
  hasAnyUtm,
  type ShortLink,
} from '@/lib/link-utils';
import { InlineQr } from './inline-qr';

export type LinkFilter = 'all' | 'pinned' | 'protected' | 'utm';
export type LinkSort = 'pinned_newest' | 'most_clicks' | 'oldest';

interface LinksTableProps {
  links: ShortLink[];
  clickCounts: Record<string, number>;
  loading: boolean;
  isDark: boolean;
  onTogglePin: (link: ShortLink) => void;
  onOpenQr: (link: ShortLink) => void;
  onOpenReport: (link: ShortLink) => void;
  onEdit: (link: ShortLink) => void;
  onDelete: (link: ShortLink) => void;
}

const FILTER_TABS: { id: LinkFilter; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'pinned', label: 'پین‌شده' },
  { id: 'protected', label: 'رمزدار' },
  { id: 'utm', label: 'UTM' },
];

const MONOGRAM_COLORS = [
  'bg-sky-500 text-white',
  'bg-rose-500 text-white',
  'bg-indigo-500 text-white',
  'bg-emerald-500 text-white',
  'bg-amber-500 text-white',
  'bg-violet-500 text-white',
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
  onEdit,
  onDelete,
}: LinksTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<LinkFilter>('all');
  const [sort, setSort] = useState<LinkSort>('pinned_newest');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = links.filter((item) => {
      if (filter === 'pinned' && !item.isPinned) return false;
      if (filter === 'protected' && !item.isPasswordProtected) return false;
      if (filter === 'utm' && !hasAnyUtm(item)) return false;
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
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      }
      if (sort === 'most_clicks') {
        const ca = clickCounts[a.slug] ?? 0;
        const cb = clickCounts[b.slug] ?? 0;
        if (cb !== ca) return cb - ca;
        return a.isPinned === b.isPinned ? 0 : a.isPinned ? -1 : 1;
      }
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return ta - tb;
    });
  }, [links, searchQuery, filter, sort, clickCounts]);

  const handleCopy = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(formatShortUrl(slug));
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((prev) => (prev === slug ? null : prev)), 1600);
    } catch {
      // ignore
    }
  };

  const toggleDateSort = () => {
    setSort((prev) => (prev === 'pinned_newest' ? 'oldest' : 'pinned_newest'));
  };

  return (
    <section className="w-full max-w-6xl mx-auto">
      {/* Compact filter bar above table */}
      {links.length > 0 && (
        <div className="mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-full bg-slate-100 dark:bg-[#181e29] border border-slate-200 dark:border-[#252d3d]">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-[#144ee3] text-white'
                      : 'text-slate-600 dark:text-[#98a2b3] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#6f7787] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در لینک‌ها..."
                className="w-full pr-8 pl-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#6f7787] bg-white dark:bg-[#181e29] border border-slate-200 dark:border-[#252d3d] rounded-full focus:border-[#144ee3] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="مرتب‌سازی"
              value={sort}
              onChange={(e) => setSort(e.target.value as LinkSort)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#c9ced6] bg-white dark:bg-[#181e29] border border-slate-200 dark:border-[#252d3d] rounded-full focus:border-[#144ee3] focus:outline-none shrink-0"
            >
              <option value="pinned_newest">جدیدترین</option>
              <option value="most_clicks">پربازدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
            </select>
          </div>
        </div>
      )}

      {/* Linkly-style Table Container */}
      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#1c2433] bg-white/95 dark:bg-[#111622]/90 backdrop-blur-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-100/90 dark:bg-[#181e29] text-slate-700 dark:text-[#c9ced6] text-xs font-semibold">
                <th className="py-3.5 px-4 text-right whitespace-nowrap">لینک کوتاه</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">لینک اصلی</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">کیوآرکد</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">کلیک</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">وضعیت</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">
                  <button
                    type="button"
                    onClick={toggleDateSort}
                    className="inline-flex items-center gap-1 hover:text-[#144ee3] dark:hover:text-white transition-colors"
                  >
                    <span>تاریخ</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-left whitespace-nowrap">عملیات</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-[#1c2433]">
              {loading ? (
                [1, 2, 3].map((row) => (
                  <tr key={row} className="animate-pulse">
                    <td colSpan={7} className="py-4 px-4">
                      <div className="h-6 bg-slate-100 dark:bg-[#181e29] rounded-md w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredLinks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-6 text-center">
                    <p className="text-sm text-slate-500 dark:text-[#8b94a5]">
                      {links.length === 0
                        ? 'اولین لینک خود را در نوار بالا کوتاه کنید'
                        : 'لینکی با این فیلتر پیدا نشد'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredLinks.map((link) => {
                  const clicks = clickCounts[link.slug] ?? 0;
                  const domain = extractDomain(link.originalUrl);
                  const letter = (domain[0] || 'L').toUpperCase();
                  const isCopied = copiedSlug === link.slug;
                  const utmActive = hasAnyUtm(link);

                  return (
                    <tr
                      key={link.slug}
                      className={`transition-colors hover:bg-slate-50 dark:hover:bg-[#181f2e] ${
                        link.isPinned ? 'bg-blue-50/40 dark:bg-[#144ee3]/[0.06]' : ''
                      }`}
                    >
                      {/* Short Link + round Copy button */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <a
                            href={`/${link.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="font-mono text-xs sm:text-[13px] font-medium text-slate-800 dark:text-[#c9ced6] hover:text-[#144ee3] dark:hover:text-blue-400 transition-colors"
                          >
                            https://{formatDisplayShortUrl(link.slug)}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(link.slug)}
                            title={isCopied ? 'کپی شد' : 'کپی لینک'}
                            aria-label={`کپی ${formatDisplayShortUrl(link.slug)}`}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 dark:bg-[#1f2636] hover:bg-slate-200 dark:hover:bg-[#2a3347] text-slate-600 dark:text-[#c9ced6] transition-colors shrink-0"
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Original Link with domain monogram */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5 max-w-[260px]">
                          <span
                            className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${getDomainBadgeColor(
                              domain
                            )}`}
                            aria-hidden="true"
                          >
                            {letter}
                          </span>
                          <div className="min-w-0">
                            <p
                              dir="ltr"
                              className="text-xs font-mono text-slate-600 dark:text-[#98a2b3] truncate"
                              title={link.originalUrl}
                            >
                              {link.originalUrl}
                            </p>
                            {(link.title || utmActive) && (
                              <p className="text-[11px] text-slate-400 dark:text-[#6f7787] truncate mt-0.5">
                                {link.title}
                                {link.title && utmActive ? ' · ' : ''}
                                {utmActive ? `UTM${link.utmSource ? `: ${link.utmSource}` : ''}` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Live Inline QR Code */}
                      <td className="py-3 px-3 text-center">
                        <InlineQr
                          slug={link.slug}
                          isDark={isDark}
                          onClick={() => onOpenQr(link)}
                        />
                      </td>

                      {/* Clicks */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenReport(link)}
                          className="font-mono text-xs sm:text-sm font-medium text-slate-800 dark:text-[#e2e8f0] hover:text-[#144ee3] dark:hover:text-blue-400 tabular-nums transition-colors"
                          title="مشاهده گزارش کلیک"
                        >
                          {formatNumberFa(clicks)}
                        </button>
                      </td>

                      {/* Status indicator matching Linkly screenshot */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {link.isPasswordProtected ? (
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-amber-600 dark:text-[#e4b64c]">
                            <span>رمزدار</span>
                            <span className="w-7 h-7 rounded-full bg-amber-500/15 flex items-center justify-center">
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-[#1eb036]">
                            <span>فعال</span>
                            <span className="w-7 h-7 rounded-full bg-emerald-500/15 flex items-center justify-center">
                              <Link2 className="w-3.5 h-3.5" />
                            </span>
                          </span>
                        )}
                      </td>

                      {/* Date */}
                      <td className="py-3.5 px-4 text-center text-xs text-slate-500 dark:text-[#8b94a5] whitespace-nowrap tabular-nums">
                        {formatPersianDate(link.createdAt)}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onTogglePin(link)}
                            title={link.isPinned ? 'برداشتن پین' : 'پین'}
                            aria-label={link.isPinned ? 'برداشتن پین' : 'پین'}
                            className={`p-1.5 rounded-full transition-colors ${
                              link.isPinned
                                ? 'text-[#eb568e] bg-[#eb568e]/15'
                                : 'text-slate-400 dark:text-[#8b94a5] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222a3a]'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReport(link)}
                            title="گزارش کلیک"
                            aria-label="گزارش کلیک"
                            className="p-1.5 text-slate-400 dark:text-[#8b94a5] hover:text-[#144ee3] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#222a3a] rounded-full transition-colors"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(link)}
                            title="ویرایش"
                            aria-label="ویرایش"
                            className="p-1.5 text-slate-400 dark:text-[#8b94a5] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#222a3a] rounded-full transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(link)}
                            title="حذف"
                            aria-label="حذف"
                            className="p-1.5 text-slate-400 dark:text-[#8b94a5] hover:text-rose-500 hover:bg-rose-500/10 rounded-full transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
