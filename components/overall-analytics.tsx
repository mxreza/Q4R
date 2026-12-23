'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { BarChart3, Loader2, RefreshCw, Tag } from 'lucide-react';
import {
  formatDayLabelFa,
  formatDisplayShortUrl,
  formatNumberFa,
  getDayKey,
  hasAnyUtm,
  type ClickEvent,
  type ShortLink,
} from '@/lib/link-utils';
import { fetchLinkClicks } from '@/lib/link-service';

interface OverallAnalyticsProps {
  links: ShortLink[];
  clickCounts: Record<string, number>;
  onOpenReport: (link: ShortLink) => void;
}

type TrendMode = 'split' | 'total' | 'sources';
type UtmDimension = 'combo' | 'source' | 'medium' | 'campaign';

const SOURCE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#7c3aed', '#0891b2'];
const PIE_COLORS = ['#2563eb', '#94a3b8'];

function hasClickUtm(click: ClickEvent): boolean {
  return Boolean(
    click.utmSource?.trim() || click.utmMedium?.trim() || click.utmCampaign?.trim()
  );
}

async function fetchClicksForActiveLinks(
  links: ShortLink[],
  clickCounts: Record<string, number>
): Promise<ClickEvent[]> {
  // Only read click docs for links that actually have clicks (0 reads for 0-click links)
  const activeLinks = links.filter((l) => (clickCounts[l.slug] ?? 0) > 0).slice(0, 40);
  if (activeLinks.length === 0) return [];

  const all: ClickEvent[] = [];
  const chunkSize = 8;
  for (let i = 0; i < activeLinks.length; i += chunkSize) {
    const chunk = activeLinks.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map((l) => fetchLinkClicks(l.slug, 150).catch(() => [] as ClickEvent[]))
    );
    for (const rows of results) {
      all.push(...rows);
    }
  }
  return all;
}

export function OverallAnalytics({ links, clickCounts, onOpenReport }: OverallAnalyticsProps) {
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [loadingClicks, setLoadingClicks] = useState(() =>
    links.some((l) => (clickCounts[l.slug] ?? 0) > 0)
  );
  const [trendMode, setTrendMode] = useState<TrendMode>('split');
  const [utmDimension, setUtmDimension] = useState<UtmDimension>('source');
  const [refreshTick, setRefreshTick] = useState(0);

  const activeSlugsKey = useMemo(
    () =>
      links
        .filter((l) => (clickCounts[l.slug] ?? 0) > 0)
        .map((l) => `${l.slug}:${clickCounts[l.slug] ?? 0}`)
        .sort()
        .join('|'),
    [links, clickCounts]
  );

  useEffect(() => {
    if (!activeSlugsKey) return;
    let cancelled = false;
    fetchClicksForActiveLinks(links, clickCounts)
      .then((rows) => {
        if (!cancelled) setClicks(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingClicks(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlugsKey, refreshTick]);

  const handleRefresh = useCallback(() => {
    setLoadingClicks(true);
    setRefreshTick((t) => t + 1);
  }, []);

  const stats = useMemo(() => {
    const totalLinks = links.length;
    const totalClicks = Object.values(clickCounts).reduce((a, b) => a + b, 0);
    const pinnedCount = links.filter((l) => l.isPinned).length;
    const protectedCount = links.filter((l) => l.isPasswordProtected).length;
    const utmLinkCount = links.filter(
      (l) => hasAnyUtm(l) || (l.utmCount && l.utmCount > 0)
    ).length;

    let utmClicks = 0;
    let directClicks = 0;
    const sources = new Set<string>();
    const campaigns = new Set<string>();
    for (const c of clicks) {
      if (hasClickUtm(c)) {
        utmClicks += 1;
        if (c.utmSource?.trim()) sources.add(c.utmSource.trim());
        if (c.utmCampaign?.trim()) campaigns.add(c.utmCampaign.trim());
      } else {
        directClicks += 1;
      }
    }
    const utmPct = clicks.length > 0 ? Math.round((utmClicks / clicks.length) * 100) : 0;

    return {
      totalLinks,
      totalClicks,
      pinnedCount,
      protectedCount,
      utmLinkCount,
      utmClicks,
      directClicks,
      utmPct,
      sourceCount: sources.size,
      campaignCount: campaigns.size,
    };
  }, [links, clickCounts, clicks]);

  const topSourcesList = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of clicks) {
      const src = c.utmSource?.trim();
      if (!src) continue;
      map.set(src, (map.get(src) ?? 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name]) => name);
  }, [clicks]);

  const dailyData = useMemo(() => {
    const totalMap = new Map<string, number>();
    const utmMap = new Map<string, number>();
    const directMap = new Map<string, number>();
    const srcDayMap = new Map<string, Map<string, number>>();

    for (const c of clicks) {
      totalMap.set(c.dayKey, (totalMap.get(c.dayKey) ?? 0) + 1);
      if (hasClickUtm(c)) {
        utmMap.set(c.dayKey, (utmMap.get(c.dayKey) ?? 0) + 1);
      } else {
        directMap.set(c.dayKey, (directMap.get(c.dayKey) ?? 0) + 1);
      }
      const src = c.utmSource?.trim();
      if (src && topSourcesList.includes(src)) {
        let dayMap = srcDayMap.get(src);
        if (!dayMap) {
          dayMap = new Map<string, number>();
          srcDayMap.set(src, dayMap);
        }
        dayMap.set(c.dayKey, (dayMap.get(c.dayKey) ?? 0) + 1);
      }
    }

    const result: Record<string, string | number>[] = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getDayKey(d);
      const row: Record<string, string | number> = {
        dayKey: key,
        label: formatDayLabelFa(key),
        total: totalMap.get(key) ?? 0,
        utm: utmMap.get(key) ?? 0,
        direct: directMap.get(key) ?? 0,
      };
      topSourcesList.forEach((src, idx) => {
        row[`src_${idx}`] = srcDayMap.get(src)?.get(key) ?? 0;
      });
      result.push(row);
    }
    return result;
  }, [clicks, topSourcesList]);

  const pieData = useMemo(
    () => [
      { name: 'کلیک UTM', value: stats.utmClicks },
      { name: 'کلیک مستقیم', value: stats.directClicks },
    ],
    [stats.utmClicks, stats.directClicks]
  );

  const utmBreakdown = useMemo(() => {
    const total = clicks.length || 1;
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        count: number;
        mobileCount: number;
        slugs: Set<string>;
        isDirect: boolean;
      }
    >();

    for (const c of clicks) {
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
        if (c.device === 'mobile') prev.mobileCount += 1;
        prev.slugs.add(c.slug);
      } else {
        map.set(key, {
          key,
          label,
          count: 1,
          mobileCount: c.device === 'mobile' ? 1 : 0,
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
        mobilePct: Math.round((item.mobileCount / (item.count || 1)) * 100),
        pct: clicks.length > 0 ? Math.round((item.count / total) * 100) : 0,
        isDirect: item.isDirect,
      }));
  }, [clicks, utmDimension]);

  const utmBarData = useMemo(
    () =>
      utmBreakdown.slice(0, 8).map((item) => ({
        name: item.label.length > 18 ? `${item.label.slice(0, 16)}…` : item.label,
        fullLabel: item.label,
        clicks: item.count,
        fill: item.isDirect ? '#94a3b8' : '#2563eb',
      })),
    [utmBreakdown]
  );

  const topLinks = useMemo(() => {
    return [...links]
      .map((link) => ({
        link,
        slug: link.slug,
        clicks: clickCounts[link.slug] ?? 0,
        utmCount: link.utmCount ?? (hasAnyUtm(link) ? 1 : 0),
      }))
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, 8);
  }, [links, clickCounts]);

  if (links.length === 0) {
    return (
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl py-16 px-6 text-center">
        <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-3">
          <BarChart3 className="w-5 h-5" />
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400">داده‌ای وجود ندارد</p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary KPI Bar */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            خلاصه عملکرد و UTM
          </h2>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loadingClicks}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingClicks ? 'animate-spin' : ''}`} />
            <span>بروزرسانی</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">لینک‌ها</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNumberFa(stats.totalLinks)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کلیک‌ها</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNumberFa(stats.totalClicks)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کلیک UTM</div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {formatNumberFa(stats.utmClicks)}
              </span>
              {clicks.length > 0 && (
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  ({formatNumberFa(stats.utmPct)}٪)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">منبع / کمپین فعال</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNumberFa(stats.sourceCount)} / {formatNumberFa(stats.campaignCount)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">لینک‌های UTM / رمزدار</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNumberFa(stats.utmLinkCount)} / {formatNumberFa(stats.protectedCount)}
            </div>
          </div>
        </div>
      </section>

      {/* Daily Trend + Attribution Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              روند ۱۴ روزه کلیک‌ها
            </h3>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTrendMode('split')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendMode === 'split'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                UTM و مستقیم
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('total')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendMode === 'total'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                کل
              </button>
              {topSourcesList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTrendMode('sources')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    trendMode === 'sources'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  منابع UTM
                </button>
              )}
            </div>
          </div>

          <div className="h-60 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="overallUtmGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="overallDirectGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#64748b" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#64748b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  interval={2}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    backgroundColor: '#0f172a',
                    border: '1px solid #1e293b',
                    color: '#f1f5f9',
                    fontSize: '12px',
                  }}
                  formatter={(val, name) => {
                    if (name === 'utm') return [formatNumberFa(Number(val)), 'کلیک UTM'];
                    if (name === 'direct') return [formatNumberFa(Number(val)), 'مستقیم'];
                    if (name === 'total') return [formatNumberFa(Number(val)), 'کل کلیک'];
                    if (String(name).startsWith('src_')) {
                      const idx = Number(String(name).replace('src_', ''));
                      return [formatNumberFa(Number(val)), topSourcesList[idx] ?? name];
                    }
                    return [formatNumberFa(Number(val)), String(name)];
                  }}
                />
                {trendMode === 'total' && (
                  <Area
                    type="monotone"
                    dataKey="total"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="url(#overallUtmGrad)"
                  />
                )}
                {trendMode === 'split' && (
                  <>
                    <Area
                      type="monotone"
                      dataKey="utm"
                      stackId="1"
                      stroke="#2563eb"
                      strokeWidth={2}
                      fill="url(#overallUtmGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="direct"
                      stackId="1"
                      stroke="#64748b"
                      strokeWidth={1.75}
                      fill="url(#overallDirectGrad)"
                    />
                  </>
                )}
                {trendMode === 'sources' &&
                  topSourcesList.map((src, idx) => (
                    <Area
                      key={src}
                      type="monotone"
                      dataKey={`src_${idx}`}
                      stroke={SOURCE_COLORS[idx % SOURCE_COLORS.length]}
                      strokeWidth={2}
                      fill={SOURCE_COLORS[idx % SOURCE_COLORS.length]}
                      fillOpacity={0.08}
                    />
                  ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            {trendMode === 'split' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                  <span>کلیک UTM ({formatNumberFa(stats.utmClicks)})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-500" />
                  <span>مستقیم ({formatNumberFa(stats.directClicks)})</span>
                </span>
              </>
            )}
            {trendMode === 'sources' &&
              topSourcesList.map((src, idx) => (
                <span key={src} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-xs"
                    style={{ backgroundColor: SOURCE_COLORS[idx % SOURCE_COLORS.length] }}
                  />
                  <span dir="ltr" className="font-mono">
                    {src}
                  </span>
                </span>
              ))}
          </div>
        </section>

        {/* Donut: UTM vs Direct Share */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            سهم ترافیک UTM
          </h3>

          {clicks.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-500 dark:text-slate-400">
              {loadingClicks ? (
                <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
              ) : (
                'هنوز کلیکی برای تحلیل UTM ثبت نشده است'
              )}
            </div>
          ) : (
            <>
              <div className="h-44 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={74}
                      paddingAngle={2}
                      stroke="none"
                    >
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

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                    <span>دارای UTM</span>
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNumberFa(stats.utmClicks)} ({formatNumberFa(stats.utmPct)}٪)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" />
                    <span>مستقیم</span>
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNumberFa(stats.directClicks)} ({formatNumberFa(100 - stats.utmPct)}٪)
                  </span>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Full UTM Analytics Section */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              گزارش کامل منابع، رسانه‌ها و کمپین‌های UTM
            </h3>
          </div>

          <div className="overflow-x-auto -mx-1 px-1">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 min-w-max">
              {(
                [
                  { id: 'source', label: 'منبع (Source)' },
                  { id: 'medium', label: 'رسانه (Medium)' },
                  { id: 'campaign', label: 'کمپین (Campaign)' },
                  { id: 'combo', label: 'ترکیب کامل' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUtmDimension(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    utmDimension === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {clicks.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0f1623] rounded-xl">
            {loadingClicks ? 'در حال بارگذاری آمار UTM...' : 'کلیکی برای نمایش آمار UTM وجود ندارد'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={utmBarData} margin={{ top: 8, right: 12, left: -16, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      color: '#f1f5f9',
                      fontSize: '12px',
                    }}
                    formatter={(val) => [formatNumberFa(Number(val)), 'کلیک']}
                    labelFormatter={(_label, payload) =>
                      String(payload?.[0]?.payload?.fullLabel ?? _label)
                    }
                  />
                  <Bar dataKey="clicks" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    {utmBarData.map((entry) => (
                      <Cell key={entry.fullLabel} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 text-right font-medium">مقدار UTM</th>
                    <th className="py-2 text-right font-medium whitespace-nowrap">لینک‌ها</th>
                    <th className="py-2 text-right font-medium whitespace-nowrap">موبایل</th>
                    <th className="py-2 text-left font-medium whitespace-nowrap">کلیک / سهم</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {utmBreakdown.slice(0, 10).map((item) => (
                    <tr key={item.key} className="text-slate-700 dark:text-slate-300">
                      <td className="py-2.5 max-w-[180px]">
                        <div
                          dir={item.isDirect ? 'rtl' : 'ltr'}
                          className={`truncate ${
                            item.isDirect
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'font-mono font-medium text-slate-900 dark:text-slate-100'
                          }`}
                          title={item.label}
                        >
                          {item.label}
                        </div>
                        <div className="mt-1 h-1 w-full max-w-[140px] bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.isDirect ? 'bg-slate-400 dark:bg-slate-500' : 'bg-blue-600'
                            }`}
                            style={{ width: `${item.pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 tabular-nums">{formatNumberFa(item.linkCount)}</td>
                      <td className="py-2.5 tabular-nums text-slate-500 dark:text-slate-400">
                        {formatNumberFa(item.mobilePct)}٪
                      </td>
                      <td className="py-2.5 text-left whitespace-nowrap tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatNumberFa(item.count)}
                        </span>{' '}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          ({formatNumberFa(item.pct)}٪)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Top Links Chart & List */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
          پربازدیدترین لینک‌ها
        </h3>

        <div className="h-64 w-full mb-5" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topLinks} margin={{ top: 8, right: 16, left: -16, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
              <XAxis
                dataKey="slug"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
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
              <Bar dataKey="clicks" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={44} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
          {topLinks.map(({ link, clicks: linkClicks, utmCount }) => (
            <button
              key={link.slug}
              type="button"
              onClick={() => onOpenReport(link)}
              className="w-full py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#182030] px-2 -mx-2 rounded-lg transition-colors text-right"
            >
              <div className="min-w-0 flex flex-wrap items-center gap-2">
                <span
                  dir="ltr"
                  className="font-mono text-sm font-medium text-blue-600 dark:text-blue-400"
                >
                  {formatDisplayShortUrl(link.slug)}
                </span>
                {link.title && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {link.title}
                  </span>
                )}
                {utmCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 rounded tabular-nums">
                    <Tag className="w-2.5 h-2.5" />
                    {formatNumberFa(utmCount)} UTM
                  </span>
                )}
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                {formatNumberFa(linkClicks)}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
