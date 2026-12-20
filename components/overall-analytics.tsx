'use client';

import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { formatDisplayShortUrl, formatNumberFa, hasAnyUtm, type ShortLink } from '@/lib/link-utils';

interface OverallAnalyticsProps {
  links: ShortLink[];
  clickCounts: Record<string, number>;
  onOpenReport: (link: ShortLink) => void;
}

export function OverallAnalytics({ links, clickCounts, onOpenReport }: OverallAnalyticsProps) {
  const stats = useMemo(() => {
    const totalLinks = links.length;
    const totalClicks = Object.values(clickCounts).reduce((a, b) => a + b, 0);
    const pinnedCount = links.filter((l) => l.isPinned).length;
    const protectedCount = links.filter((l) => l.isPasswordProtected).length;
    const utmCount = links.filter((l) => hasAnyUtm(l)).length;
    return { totalLinks, totalClicks, pinnedCount, protectedCount, utmCount };
  }, [links, clickCounts]);

  const topLinks = useMemo(() => {
    return [...links]
      .map((link) => ({
        link,
        slug: link.slug,
        clicks: clickCounts[link.slug] ?? 0,
      }))
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 8);
  }, [links, clickCounts]);

  if (links.length === 0) {
    return (
      <section className="bg-white/95 dark:bg-[#111622]/90 border border-slate-200 dark:border-[#232b3c] rounded-2xl py-16 px-6 text-center">
        <div className="mx-auto w-11 h-11 rounded-full bg-[#144ee3]/15 text-[#144ee3] dark:text-blue-400 flex items-center justify-center mb-3">
          <BarChart3 className="w-5 h-5" />
        </div>
        <p className="text-sm text-slate-600 dark:text-[#98a2b3]">داده‌ای وجود ندارد</p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <section className="bg-white/95 dark:bg-[#111622]/90 border border-slate-200 dark:border-[#232b3c] rounded-2xl p-6 grid grid-cols-2 sm:grid-cols-4 gap-6">
        <div>
          <div className="text-xs text-slate-500 dark:text-[#8b94a5] mb-1">لینک‌ها</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatNumberFa(stats.totalLinks)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-[#8b94a5] mb-1">کلیک‌ها</div>
          <div className="text-2xl font-bold text-[#144ee3] dark:text-blue-400 tabular-nums">
            {formatNumberFa(stats.totalClicks)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-[#8b94a5] mb-1">UTM</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatNumberFa(stats.utmCount)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-[#8b94a5] mb-1">رمزدار / پین</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatNumberFa(stats.protectedCount)} / {formatNumberFa(stats.pinnedCount)}
          </div>
        </div>
      </section>

      <section className="bg-white/95 dark:bg-[#111622]/90 border border-slate-200 dark:border-[#232b3c] rounded-2xl p-6">
        <div className="h-64 w-full mb-5" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topLinks} margin={{ top: 8, right: 16, left: -16, bottom: 8 }}>
              <defs>
                <linearGradient id="linklyBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#144ee3" />
                  <stop offset="100%" stopColor="#eb568e" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
              <XAxis
                dataKey="slug"
                tick={{ fontSize: 11, fill: '#8b94a5' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#8b94a5' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '10px',
                  backgroundColor: '#181e29',
                  border: '1px solid #353c4a',
                  color: '#f1f5f9',
                  fontSize: '12px',
                }}
                formatter={(val) => [formatNumberFa(Number(val)), 'کلیک']}
              />
              <Bar dataKey="clicks" fill="url(#linklyBarGrad)" radius={[6, 6, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#1c2433] border-t border-slate-100 dark:border-[#1c2433]">
          {topLinks.map(({ link, clicks }) => (
            <button
              key={link.slug}
              type="button"
              onClick={() => onOpenReport(link)}
              className="w-full py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#181f2e] px-2 -mx-2 rounded-lg transition-colors text-right"
            >
              <div className="min-w-0">
                <span dir="ltr" className="font-mono text-sm font-semibold text-[#144ee3] dark:text-blue-400">
                  {formatDisplayShortUrl(link.slug)}
                </span>
                {link.title && (
                  <span className="text-xs text-slate-500 dark:text-[#8b94a5] mr-2.5 truncate">
                    {link.title}
                  </span>
                )}
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                {formatNumberFa(clicks)}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
