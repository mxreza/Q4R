'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { ExternalLink, Loader2, MousePointerClick, RefreshCw, X } from 'lucide-react';
import {
  DEVICE_LABELS_FA,
  formatDayLabelFa,
  formatDisplayShortUrl,
  formatNumberFa,
  formatPersianDateTime,
  getDayKey,
  type ClickEvent,
  type ShortLink,
} from '@/lib/link-utils';
import { fetchLinkClicks, recordClickEvent } from '@/lib/link-service';

interface AnalyticsDrawerProps {
  link: ShortLink | null;
  totalCount: number;
  onClose: () => void;
  onClicksChanged: (slug: string, nextCount: number) => void;
}

export function AnalyticsDrawer({
  link,
  totalCount,
  onClose,
  onClicksChanged,
}: AnalyticsDrawerProps) {
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadClicks = useCallback(
    async (slug: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const rows = await fetchLinkClicks(slug, 250);
        setClicks(rows);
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
    fetchLinkClicks(slug, 250)
      .then((rows) => {
        if (cancelled) return;
        setClicks(rows);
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
      await loadClicks(link.slug);
      onClicksChanged(link.slug, Math.max(totalCount + 1, clicks.length + 1));
    } catch {
      setLoadError('ثبت کلیک آزمایشی انجام نشد.');
    } finally {
      setRecording(false);
    }
  };

  const dailyData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of clicks) {
      counts.set(c.dayKey, (counts.get(c.dayKey) ?? 0) + 1);
    }
    const result: { dayKey: string; label: string; count: number }[] = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getDayKey(d);
      result.push({
        dayKey: key,
        label: formatDayLabelFa(key),
        count: counts.get(key) ?? 0,
      });
    }
    return result;
  }, [clicks]);

  const last7Count = useMemo(
    () => dailyData.slice(-7).reduce((sum, item) => sum + item.count, 0),
    [dailyData]
  );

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

  const topReferrer = referrerList[0]?.[0] ?? '—';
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
                <h2 id="analytics-drawer-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  گزارش کلیک
                </h2>
                <p dir="ltr" className="text-xs font-mono text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                  {formatDisplayShortUrl(link.slug)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadClicks(link.slug)}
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
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate min-w-0 flex-1" dir="ltr">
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">کل کلیک‌ها</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNumberFa(displayTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">۷ روز اخیر</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatNumberFa(last7Count)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">مرورگر</div>
                  <div className="text-base font-semibold text-slate-900 dark:text-slate-100 font-mono truncate" dir="ltr">
                    {topBrowser}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">منبع</div>
                  <div className="text-base font-semibold text-slate-900 dark:text-slate-100 font-mono truncate" dir="ltr">
                    {topReferrer}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">۱۴ روز اخیر</h3>
                <div className="h-52 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyData} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="linkAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                          <stop offset="95%" stopColor="#2563eb" stopOpacity={0.01} />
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
                        formatter={(val) => [formatNumberFa(Number(val)), 'کلیک']}
                      />
                      <Area
                        type="monotone"
                        dataKey="count"
                        stroke="#2563eb"
                        strokeWidth={2}
                        fill="url(#linkAreaGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">دستگاه‌ها</h3>
                  <div className="space-y-3">
                    {deviceBreakdown.map((item) => (
                      <div key={item.key}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-700 dark:text-slate-300 font-medium">{item.label}</span>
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
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">منابع</h3>
                  {referrerList.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">—</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {referrerList.map(([ref, count]) => (
                        <li key={ref} className="py-2 flex items-center justify-between text-xs">
                          <span dir="ltr" className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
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
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">آخرین کلیک‌ها</h3>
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
                          <th className="py-2 text-right font-medium">دستگاه</th>
                          <th className="py-2 text-right font-medium">مرورگر</th>
                          <th className="py-2 text-right font-medium">سیستم‌عامل</th>
                          <th className="py-2 text-right font-medium">منبع</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {clicks.slice(0, 25).map((click) => (
                          <tr key={click.id} className="text-slate-700 dark:text-slate-300">
                            <td className="py-2.5 whitespace-nowrap tabular-nums">
                              {formatPersianDateTime(click.createdAt)}
                              {click.isTest && (
                                <span className="text-[10px] text-slate-400 mr-1.5">(تست)</span>
                              )}
                            </td>
                            <td className="py-2.5 whitespace-nowrap">{DEVICE_LABELS_FA[click.device]}</td>
                            <td className="py-2.5 font-mono" dir="ltr">{click.browser}</td>
                            <td className="py-2.5 font-mono" dir="ltr">{click.os}</td>
                            <td className="py-2.5 font-mono truncate max-w-[120px]" dir="ltr">
                              {click.referrer}
                            </td>
                          </tr>
                        ))}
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
