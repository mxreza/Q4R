'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Tag,
  X,
} from 'lucide-react';
import {
  DEVICE_LABELS_FA,
  formatDayLabelFa,
  formatDisplayShortUrl,
  formatNumberFa,
  formatPersianDateTime,
  formatShortUrlWithUtm,
  getDayKey,
  type ClickEvent,
  type ShortLink,
  type UtmProfile,
} from '@/lib/link-utils';
import { fetchLinkClicks, fetchLinkUtms, recordClickEvent } from '@/lib/link-service';

interface AnalyticsDrawerProps {
  link: ShortLink | null;
  totalCount: number;
  onClose: () => void;
  onClicksChanged: (slug: string, nextCount: number) => void;
}

type TrendMode = 'split' | 'total' | 'sources';
type UtmDimension = 'combo' | 'source' | 'medium' | 'campaign';

const SOURCE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#7c3aed', '#0891b2'];

function hasClickUtm(click: ClickEvent): boolean {
  return Boolean(
    click.utmSource?.trim() || click.utmMedium?.trim() || click.utmCampaign?.trim()
  );
}

function getUtmComboKey(utm: {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}): string {
  return [utm.utmSource.trim(), utm.utmMedium.trim(), utm.utmCampaign.trim()].join('||');
}

export function AnalyticsDrawer({
  link,
  totalCount,
  onClose,
  onClicksChanged,
}: AnalyticsDrawerProps) {
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [utms, setUtms] = useState<UtmProfile[]>([]);
  const [loading, setLoading] = useState(Boolean(link));
  const [recording, setRecording] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<TrendMode>('split');
  const [utmDimension, setUtmDimension] = useState<UtmDimension>('combo');
  const [copiedUtmId, setCopiedUtmId] = useState<string | null>(null);

  const loadData = useCallback(
    async (slug: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [rows, utmRows] = await Promise.all([
          fetchLinkClicks(slug, 250),
          fetchLinkUtms(slug).catch(() => [] as UtmProfile[]),
        ]);
        setClicks(rows);
        setUtms(utmRows);
        if (rows.length >= totalCount) {
          onClicksChanged(slug, rows.length);
        }
      } catch {
        setLoadError('دریافت گزارش کلیک‌ها انجام نشد.');
      } finally {
        setLoading(false);
      }
    },
    [onClicksChanged, totalCount]
  );

  useEffect(() => {
    const slug = link?.slug;
    if (!slug) return;
    let cancelled = false;
    Promise.all([
      fetchLinkClicks(slug, 250),
      fetchLinkUtms(slug).catch(() => [] as UtmProfile[]),
    ])
      .then(([rows, utmRows]) => {
        if (cancelled) return;
        setClicks(rows);
        setUtms(utmRows);
        setLoadError(null);
        if (rows.length >= totalCount) {
          onClicksChanged(slug, rows.length);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('دریافت گزارش کلیک‌ها انجام نشد.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [link?.slug, totalCount, onClicksChanged]);

  const handleRecordTestClick = async () => {
    if (!link) return;
    setRecording(true);
    try {
      await recordClickEvent(link.slug, {
        targetUrl: link.finalUrl,
        isTest: true,
        overrideReferrer: 'test',
      });
      await loadData(link.slug);
      onClicksChanged(link.slug, Math.max(totalCount + 1, clicks.length + 1));
    } catch {
      setLoadError('ثبت کلیک آزمایشی انجام نشد.');
    } finally {
      setRecording(false);
    }
  };

  const handleCopyUtmLink = async (slugValue: string, utmId: string) => {
    try {
      await navigator.clipboard.writeText(formatShortUrlWithUtm(slugValue, utmId));
      setCopiedUtmId(utmId);
      setTimeout(() => setCopiedUtmId((prev) => (prev === utmId ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  // Map combo key to saved UtmProfile so we can display label & ?u= ID
  const profileByCombo = useMemo(() => {
    const map = new Map<string, UtmProfile>();
    for (const p of utms) {
      map.set(getUtmComboKey(p), p);
    }
    return map;
  }, [utms]);

  const utmSummary = useMemo(() => {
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
    const pct = clicks.length > 0 ? Math.round((utmClicks / clicks.length) * 100) : 0;
    return {
      utmClicks,
      directClicks,
      utmPct: pct,
      sourceCount: sources.size,
      campaignCount: campaigns.size,
    };
  }, [clicks]);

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
    const totalCounts = new Map<string, number>();
    const utmCounts = new Map<string, number>();
    const directCounts = new Map<string, number>();
    const sourceDayCounts = new Map<string, Map<string, number>>();

    for (const c of clicks) {
      totalCounts.set(c.dayKey, (totalCounts.get(c.dayKey) ?? 0) + 1);
      if (hasClickUtm(c)) {
        utmCounts.set(c.dayKey, (utmCounts.get(c.dayKey) ?? 0) + 1);
      } else {
        directCounts.set(c.dayKey, (directCounts.get(c.dayKey) ?? 0) + 1);
      }
      const src = c.utmSource?.trim();
      if (src && topSourcesList.includes(src)) {
        let dayMap = sourceDayCounts.get(src);
        if (!dayMap) {
          dayMap = new Map<string, number>();
          sourceDayCounts.set(src, dayMap);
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
        total: totalCounts.get(key) ?? 0,
        utm: utmCounts.get(key) ?? 0,
        direct: directCounts.get(key) ?? 0,
      };
      topSourcesList.forEach((src, idx) => {
        row[`src_${idx}`] = sourceDayCounts.get(src)?.get(key) ?? 0;
      });
      result.push(row);
    }
    return result;
  }, [clicks, topSourcesList]);

  const last7Count = useMemo(
    () => dailyData.slice(-7).reduce((sum, item) => sum + Number(item.total ?? 0), 0),
    [dailyData]
  );

  // Full breakdown by selected UTM dimension (combo includes saved 0-click profiles too!)
  const utmBreakdown = useMemo(() => {
    const total = clicks.length || 1;
    if (utmDimension === 'combo') {
      const map = new Map<
        string,
        {
          key: string;
          label: string;
          utmSource: string;
          utmMedium: string;
          utmCampaign: string;
          profileId?: string;
          profileLabel?: string;
          count: number;
          isDirect: boolean;
        }
      >();

      // Seed saved profiles so users also see campaigns with 0 clicks
      for (const p of utms) {
        const key = getUtmComboKey(p);
        const parts = [p.utmSource, p.utmMedium, p.utmCampaign].filter(Boolean).join(' / ');
        map.set(key, {
          key,
          label: parts || p.label || p.id,
          utmSource: p.utmSource,
          utmMedium: p.utmMedium,
          utmCampaign: p.utmCampaign,
          profileId: p.id,
          profileLabel: p.label,
          count: 0,
          isDirect: false,
        });
      }

      for (const c of clicks) {
        if (!hasClickUtm(c)) {
          const prev = map.get('__direct__');
          if (prev) {
            prev.count += 1;
          } else {
            map.set('__direct__', {
              key: '__direct__',
              label: 'مستقیم (بدون UTM)',
              utmSource: '',
              utmMedium: '',
              utmCampaign: '',
              count: 1,
              isDirect: true,
            });
          }
          continue;
        }

        const key = getUtmComboKey({
          utmSource: c.utmSource || '',
          utmMedium: c.utmMedium || '',
          utmCampaign: c.utmCampaign || '',
        });
        const prev = map.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          const profile = profileByCombo.get(key);
          const parts = [c.utmSource, c.utmMedium, c.utmCampaign].filter(Boolean).join(' / ');
          map.set(key, {
            key,
            label: parts || '—',
            utmSource: c.utmSource || '',
            utmMedium: c.utmMedium || '',
            utmCampaign: c.utmCampaign || '',
            profileId: profile?.id,
            profileLabel: profile?.label,
            count: 1,
            isDirect: false,
          });
        }
      }

      return [...map.values()]
        .sort((a, b) => b.count - a.count)
        .map((item) => ({
          ...item,
          pct: clicks.length > 0 ? Math.round((item.count / total) * 100) : 0,
        }));
    }

    const field: 'utmSource' | 'utmMedium' | 'utmCampaign' =
      utmDimension === 'source'
        ? 'utmSource'
        : utmDimension === 'medium'
          ? 'utmMedium'
          : 'utmCampaign';

    const map = new Map<string, number>();
    for (const c of clicks) {
      const val = (c[field] || '').trim() || 'مستقیم (خالی)';
      map.set(val, (map.get(val) ?? 0) + 1);
    }

    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        key: name,
        label: name,
        utmSource: utmDimension === 'source' ? name : '',
        utmMedium: utmDimension === 'medium' ? name : '',
        utmCampaign: utmDimension === 'campaign' ? name : '',
        profileId: undefined,
        profileLabel: undefined,
        count,
        isDirect: name === 'مستقیم (خالی)',
        pct: clicks.length > 0 ? Math.round((count / total) * 100) : 0,
      }));
  }, [clicks, utms, utmDimension, profileByCombo]);

  const utmChartData = useMemo(() => {
    return utmBreakdown.slice(0, 6).map((item) => ({
      name:
        item.profileLabel && !item.isDirect
          ? item.profileLabel.slice(0, 18)
          : item.label.length > 22
            ? `${item.label.slice(0, 20)}…`
            : item.label,
      count: item.count,
      fullLabel: item.label,
    }));
  }, [utmBreakdown]);

  const deviceBreakdown = useMemo(() => {
    const map: Record<'mobile' | 'desktop' | 'tablet', number> = {
      mobile: 0,
      desktop: 0,
      tablet: 0,
    };
    for (const c of clicks) {
      map[c.device] = (map[c.device] ?? 0) + 1;
    }
    const total = clicks.length || 1;
    return (['mobile', 'desktop', 'tablet'] as const).map((key) => ({
      key,
      label: DEVICE_LABELS_FA[key],
      count: map[key],
      pct: Math.round((map[key] / total) * 100),
    }));
  }, [clicks]);

  const topBrowser = useMemo(() => {
    if (clicks.length === 0) return '—';
    const map = new Map<string, number>();
    for (const c of clicks) {
      map.set(c.browser, (map.get(c.browser) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
  }, [clicks]);

  const referrerList = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of clicks) {
      const key = c.referrer || 'direct';
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [clicks]);

  const displayTotal = Math.max(totalCount, clicks.length);

  return (
    <AnimatePresence>
      {link && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="analytics-drawer-title"
        >
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#111827] h-full border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h2
                  id="analytics-drawer-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  گزارش کلیک و UTM
                </h2>
                <p
                  dir="ltr"
                  className="text-xs font-mono text-blue-600 dark:text-blue-400 mt-0.5 truncate"
                >
                  {formatDisplayShortUrl(link.slug)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadData(link.slug)}
                  disabled={loading}
                  title="بروزرسانی"
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن"
                  className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p
                  className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate min-w-0 flex-1"
                  dir="ltr"
                >
                  {link.finalUrl}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRecordTestClick}
                    disabled={recording}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {recording ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MousePointerClick className="w-3.5 h-3.5" />
                    )}
                    <span>کلیک تست</span>
                  </button>
                  <a
                    href={`/${link.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>باز کردن</span>
                  </a>
                </div>
              </div>

              {loadError && (
                <div className="px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-lg">
                  {loadError}
                </div>
              )}

              {/* KPI summary row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کل کلیک‌ها</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNumberFa(displayTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کلیک UTM</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {formatNumberFa(utmSummary.utmClicks)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      ({formatNumberFa(utmSummary.utmPct)}٪)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کلیک مستقیم</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNumberFa(utmSummary.directClicks)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">۷ روز اخیر</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatNumberFa(last7Count)}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono truncate" dir="ltr">
                      {topBrowser}
                    </span>
                  </div>
                </div>
              </div>

              {/* 14-day Trend Chart with UTM Split / Sources Switcher */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    روند ۱۴ روز اخیر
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

                <div className="h-52 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyData} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="linkUtmGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="linkDirectGrad" x1="0" y1="0" x2="0" y2="1">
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
                          fill="url(#linkUtmGrad)"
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
                            fill="url(#linkUtmGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey="direct"
                            stackId="1"
                            stroke="#64748b"
                            strokeWidth={1.75}
                            fill="url(#linkDirectGrad)"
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

                {/* Compact Legend */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  {trendMode === 'split' && (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                        <span>کلیک UTM ({formatNumberFa(utmSummary.utmClicks)})</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-slate-500" />
                        <span>مستقیم ({formatNumberFa(utmSummary.directClicks)})</span>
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
              </div>

              {/* Detailed UTM Report Section */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <Tag className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      تحلیل کامل UTMها
                    </h3>
                    {(utms.length > 0 || utmSummary.campaignCount > 0) && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        ({formatNumberFa(utms.length)} تعریف‌شده ·{' '}
                        {formatNumberFa(utmSummary.sourceCount)} منبع)
                      </span>
                    )}
                  </div>

                  <div className="overflow-x-auto -mx-1 px-1">
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 min-w-max">
                      {(
                        [
                          { id: 'combo', label: 'ترکیب کامل' },
                          { id: 'source', label: 'منبع' },
                          { id: 'medium', label: 'رسانه' },
                          { id: 'campaign', label: 'کمپین' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setUtmDimension(tab.id)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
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

                {utmBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center bg-slate-50 dark:bg-[#0f1623] rounded-lg">
                    هنوز پروفایل یا کلیکی با پارامتر UTM ثبت نشده است
                  </p>
                ) : (
                  <>
                    {/* Bar Chart comparing UTM entries */}
                    {clicks.length > 0 && utmChartData.length > 0 && (
                      <div className="h-44 w-full bg-slate-50/70 dark:bg-[#0f1623]/70 border border-slate-200/70 dark:border-slate-800 rounded-xl p-2" dir="ltr">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={utmChartData}
                            layout="vertical"
                            margin={{ top: 4, right: 18, left: 4, bottom: 4 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="rgba(148,163,184,0.2)"
                              horizontal={false}
                            />
                            <XAxis
                              type="number"
                              allowDecimals={false}
                              tick={{ fontSize: 10, fill: '#94a3b8' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={110}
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
                            <Bar dataKey="count" fill="#2563eb" radius={[0, 4, 4, 0]} maxBarSize={22} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    {/* Detailed UTM list with bars, share %, and quick copy */}
                    <div className="space-y-2.5">
                      {utmBreakdown.map((item) => {
                        const isCopied = item.profileId ? copiedUtmId === item.profileId : false;
                        return (
                          <div
                            key={item.key}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0f1623]/60 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {item.profileLabel && (
                                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                      {item.profileLabel}
                                    </span>
                                  )}
                                  {item.profileId && (
                                    <span
                                      dir="ltr"
                                      className="px-1.5 py-0.5 text-[10px] font-mono text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 rounded"
                                    >
                                      ?u={item.profileId}
                                    </span>
                                  )}
                                  {!item.profileLabel && (
                                    <span
                                      dir={item.isDirect ? 'rtl' : 'ltr'}
                                      className={`text-xs font-medium truncate ${
                                        item.isDirect
                                          ? 'text-slate-600 dark:text-slate-400'
                                          : 'font-mono text-slate-900 dark:text-slate-100'
                                      }`}
                                    >
                                      {item.label}
                                    </span>
                                  )}
                                </div>

                                {utmDimension === 'combo' && !item.isDirect && (
                                  <div
                                    dir="ltr"
                                    className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400"
                                  >
                                    {item.utmSource && (
                                      <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                        src: {item.utmSource}
                                      </span>
                                    )}
                                    {item.utmMedium && (
                                      <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                        med: {item.utmMedium}
                                      </span>
                                    )}
                                    {item.utmCampaign && (
                                      <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                        cmp: {item.utmCampaign}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                                  {formatNumberFa(item.count)}{' '}
                                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    ({formatNumberFa(item.pct)}٪)
                                  </span>
                                </span>
                                {item.profileId && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyUtmLink(link.slug, item.profileId!)}
                                    title="کپی لینک این UTM"
                                    aria-label="کپی لینک این UTM"
                                    className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded transition-colors"
                                  >
                                    {isCopied ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="h-1.5 w-full bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  item.isDirect ? 'bg-slate-400 dark:bg-slate-500' : 'bg-blue-600'
                                }`}
                                style={{ width: `${item.pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    دستگاه‌ها
                  </h3>
                  <div className="space-y-3">
                    {deviceBreakdown.map((item) => (
                      <div key={item.key}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {item.label}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatNumberFa(item.count)} ({formatNumberFa(item.pct)}٪)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all"
                            style={{ width: `${item.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    منابع ارجاع (Referrer)
                  </h3>
                  {referrerList.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">—</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {referrerList.map(([ref, count]) => (
                        <li key={ref} className="py-2 flex items-center justify-between text-xs">
                          <span
                            dir="ltr"
                            className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[180px]"
                          >
                            {ref}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatNumberFa(count)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  آخرین کلیک‌ها
                </h3>
                {loading ? (
                  <div className="space-y-2 animate-pulse">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-9 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                    ))}
                  </div>
                ) : clicks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center bg-slate-50 dark:bg-[#0f1623] rounded-lg">
                    کلیکی ثبت نشده است
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 text-right font-medium">زمان</th>
                          <th className="py-2 text-right font-medium">UTM</th>
                          <th className="py-2 text-right font-medium">دستگاه</th>
                          <th className="py-2 text-right font-medium">مرورگر</th>
                          <th className="py-2 text-right font-medium">منبع</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {clicks.slice(0, 25).map((click) => {
                          const utmLabel = [
                            click.utmSource,
                            click.utmMedium,
                            click.utmCampaign,
                          ]
                            .filter(Boolean)
                            .join(' / ');
                          return (
                            <tr key={click.id} className="text-slate-700 dark:text-slate-300">
                              <td className="py-2.5 whitespace-nowrap tabular-nums">
                                {formatPersianDateTime(click.createdAt)}
                                {click.isTest && (
                                  <span className="text-[10px] text-slate-400 mr-1.5">(تست)</span>
                                )}
                              </td>
                              <td className="py-2.5 max-w-[160px] truncate">
                                {utmLabel ? (
                                  <span
                                    dir="ltr"
                                    title={utmLabel}
                                    className="inline-block px-1.5 py-0.5 text-[10px] font-mono text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 rounded truncate max-w-[155px]"
                                  >
                                    {utmLabel}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">مستقیم</span>
                                )}
                              </td>
                              <td className="py-2.5 whitespace-nowrap">
                                {DEVICE_LABELS_FA[click.device]}
                              </td>
                              <td className="py-2.5 font-mono" dir="ltr">
                                {click.browser}
                              </td>
                              <td
                                className="py-2.5 font-mono truncate max-w-[100px]"
                                dir="ltr"
                              >
                                {click.referrer}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
