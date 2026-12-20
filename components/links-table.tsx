'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Check,
  Clock,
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
  formatRemainingTimeFa,
  formatShortUrl,
  hasAnyUtm,
  isLinkExpired,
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
  'bg-orange-500 text-white',
  'bg-red-500 text-white',
  'bg-rose-500 text-white',
  'bg-amber-500 text-white',
  'bg-emerald-500 text-white',
  'bg-stone-600 text-white',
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
  }, [links, searchQuery, filter, sort, clickCounts, nowMs]);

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
            <div className="flex items-center gap-1 p-1 rounded-full bg-stone-100 dark:bg-[#1f1614] border border-stone-200 dark:border-[#342622]">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-gradient-to-l from-[#ef4444] to-[#f97316] text-white'
                      : 'text-stone-600 dark:text-[#a89f9b] hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-stone-400 dark:text-[#7d726e] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در لینک‌ها..."
                className="w-full pr-8 pl-3 py-1.5 text-xs text-stone-900 dark:text-white placeholder:text-stone-400 dark:placeholder:text-[#7d726e] bg-white dark:bg-[#1f1614] border border-stone-200 dark:border-[#342622] rounded-full focus:border-[#f97316] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="مرتب‌سازی"
              value={sort}
              onChange={(e) => setSort(e.target.value as LinkSort)}
              className="px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-[#d4ccc9] bg-white dark:bg-[#1f1614] border border-stone-200 dark:border-[#342622] rounded-full focus:border-[#f97316] focus:outline-none shrink-0"
            >
              <option value="pinned_newest">جدیدترین</option>
              <option value="most_clicks">پربازدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
            </select>
          </div>
        </div>
      )}

      {/* Table Container */}
      <div className="rounded-xl overflow-hidden border border-stone-200 dark:border-[#2a1f1c] bg-white/95 dark:bg-[#17100f]/90 backdrop-blur-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-orange-50/70 dark:bg-[#1f1614] text-stone-700 dark:text-[#d4ccc9] text-xs font-semibold">
                <th className="py-3.5 px-4 text-right whitespace-nowrap">لینک کوتاه</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">لینک اصلی</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">کیوآرکد</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">کلیک</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">وضعیت</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">
                  <button
                    type="button"
                    onClick={toggleDateSort}
                    className="inline-flex items-center gap-1 hover:text-[#ea580c] dark:hover:text-orange-300 transition-colors"
                  >
                    <span>تاریخ</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-left whitespace-nowrap">عملیات</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-stone-100 dark:divide-[#2a1f1c]">
              {loading ? (
                [1, 2, 3].map((row) => (
                  <tr key={row} className="animate-pulse">
                    <td colSpan={7} className="py-4 px-4">
                      <div className="h-6 bg-stone-100 dark:bg-[#1f1614] rounded-md w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredLinks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-6 text-center">
                    <p className="text-sm text-stone-500 dark:text-[#a89f9b]">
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
                  const expired = isLinkExpired(link.expiresAt, nowMs);
                  const remainingLabel = formatRemainingTimeFa(link.expiresAt, nowMs);

                  return (
                    <tr
                      key={link.slug}
                      className={`transition-colors hover:bg-orange-50/40 dark:hover:bg-[#221714] ${
                        link.isPinned ? 'bg-orange-50/55 dark:bg-[#f97316]/[0.07]' : ''
                      } ${expired ? 'opacity-75' : ''}`}
                    >
                      {/* Short Link + round Copy button */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <a
                            href={`/${link.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="font-mono text-xs sm:text-[13px] font-medium text-stone-800 dark:text-[#d4ccc9] hover:text-[#ea580c] dark:hover:text-orange-400 transition-colors"
                          >
                            https://{formatDisplayShortUrl(link.slug)}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(link.slug)}
                            title={isCopied ? 'کپی شد' : 'کپی لینک'}
                            aria-label={`کپی ${formatDisplayShortUrl(link.slug)}`}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-stone-100 dark:bg-[#261b18] hover:bg-stone-200 dark:hover:bg-[#332420] text-stone-600 dark:text-[#d4ccc9] transition-colors shrink-0"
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
                              className="text-xs font-mono text-stone-600 dark:text-[#a89f9b] truncate"
                              title={link.originalUrl}
                            >
                              {link.originalUrl}
                            </p>
                            {(link.title || utmActive) && (
                              <p className="text-[11px] text-stone-400 dark:text-[#7d726e] truncate mt-0.5">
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
                          className="font-mono text-xs sm:text-sm font-medium text-stone-800 dark:text-[#ece6e3] hover:text-[#ea580c] dark:hover:text-orange-400 tabular-nums transition-colors"
                          title="مشاهده گزارش کلیک"
                        >
                          {formatNumberFa(clicks)}
                        </button>
                      </td>

                      {/* Status indicator */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {expired ? (
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                            <span>منقضی‌شده</span>
                            <span className="w-7 h-7 rounded-full bg-rose-500/15 flex items-center justify-center">
                              <Clock className="w-3.5 h-3.5" />
                            </span>
                          </span>
                        ) : link.isPasswordProtected ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-2 text-xs font-medium text-amber-600 dark:text-[#e4b64c]">
                              <span>رمزدار</span>
                              <span className="w-7 h-7 rounded-full bg-amber-500/15 flex items-center justify-center">
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            </span>
                            {remainingLabel && (
                              <span className="text-[10px] text-stone-400 dark:text-[#a89f9b]">
                                {remainingLabel}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-[#1eb036]">
                              <span>فعال</span>
                              <span className="w-7 h-7 rounded-full bg-emerald-500/15 flex items-center justify-center">
                                <Link2 className="w-3.5 h-3.5" />
                              </span>
                            </span>
                            {remainingLabel && (
                              <span className="text-[10px] text-stone-400 dark:text-[#a89f9b]">
                                {remainingLabel}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Date */}
                      <td className="py-3.5 px-4 text-center text-xs text-stone-500 dark:text-[#a89f9b] whitespace-nowrap tabular-nums">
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
                                ? 'text-[#f97316] bg-[#f97316]/15'
                                : 'text-stone-400 dark:text-[#a89f9b] hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#291d1a]'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReport(link)}
                            title="گزارش کلیک"
                            aria-label="گزارش کلیک"
                            className="p-1.5 text-stone-400 dark:text-[#a89f9b] hover:text-[#ea580c] dark:hover:text-orange-400 hover:bg-stone-100 dark:hover:bg-[#291d1a] rounded-full transition-colors"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEdit(link)}
                            title="ویرایش"
                            aria-label="ویرایش"
                            className="p-1.5 text-stone-400 dark:text-[#a89f9b] hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#291d1a] rounded-full transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(link)}
                            title="حذف"
                            aria-label="حذف"
                            className="p-1.5 text-stone-400 dark:text-[#a89f9b] hover:text-rose-500 hover:bg-rose-500/10 rounded-full transition-colors"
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
