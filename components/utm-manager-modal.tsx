'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Copy, ExternalLink, Loader2, QrCode, Tag, X } from 'lucide-react';
import {
  formatDisplayShortUrl,
  formatDisplayShortUrlWithUtm,
  formatShortUrlWithUtm,
  hasAnyUtm,
  type ShortLink,
  type UtmProfileInput,
} from '@/lib/link-utils';
import { fetchLinkUtms, saveLinkUtms } from '@/lib/link-service';
import { getFriendlyErrorMessage } from '@/lib/firestore-errors';
import { createEmptyUtmProfile, UtmProfilesEditor } from './utm-profiles-editor';

interface UtmManagerModalProps {
  link: ShortLink | null;
  onClose: () => void;
  onSaved: (slug: string, count: number, primary: UtmProfileInput | null) => void;
  onOpenQr: (item: { slug: string; title: string; originalUrl: string; utmId?: string }) => void;
}

export function UtmManagerModal({
  link,
  onClose,
  onSaved,
  onOpenQr,
}: UtmManagerModalProps) {
  const [profiles, setProfiles] = useState<UtmProfileInput[]>([]);
  const [savedList, setSavedList] = useState<UtmProfileInput[]>([]);
  const [loading, setLoading] = useState(Boolean(link));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'links' | 'edit'>('links');

  useEffect(() => {
    if (!link) return;
    let cancelled = false;

    fetchLinkUtms(link.slug)
      .then((rows) => {
        if (cancelled) return;
        let initial: UtmProfileInput[] = rows.map((r) => ({
          id: r.id,
          label: r.label,
          utmSource: r.utmSource,
          utmMedium: r.utmMedium,
          utmCampaign: r.utmCampaign,
          utmTerm: r.utmTerm,
          utmContent: r.utmContent,
        }));

        // Legacy single-UTM link support: seed the editor with existing flat fields
        if (initial.length === 0 && hasAnyUtm(link)) {
          initial = [
            {
              id: link.utmSource ? link.utmSource.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'default' : 'default',
              label: link.utmSource || 'UTM اصلی',
              utmSource: link.utmSource,
              utmMedium: link.utmMedium,
              utmCampaign: link.utmCampaign,
              utmTerm: link.utmTerm,
              utmContent: link.utmContent,
            },
          ];
        }

        setSavedList(initial);
        setProfiles(initial.length > 0 ? initial : [createEmptyUtmProfile()]);
        setTab(initial.length > 0 ? 'links' : 'edit');
      })
      .catch((err) => {
        if (!cancelled) setError(getFriendlyErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [link]);

  const handleCopy = async (utmId: string) => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(formatShortUrlWithUtm(link.slug, utmId));
      setCopiedId(utmId);
      setTimeout(() => setCopiedId((prev) => (prev === utmId ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSave = async () => {
    if (!link) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveLinkUtms(link.slug, link.originalUrl, profiles);
      setSavedList(saved);
      setProfiles(saved.length > 0 ? saved : [createEmptyUtmProfile()]);
      onSaved(link.slug, saved.length, saved[0] ?? null);
      if (saved.length > 0) setTab('links');
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {link && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px] overflow-y-auto"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="utm-manager-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden my-auto"
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id="utm-manager-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
                >
                  <Tag className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>مدیریت UTMها</span>
                </h2>
                <p dir="ltr" className="text-xs font-mono text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                  {formatDisplayShortUrl(link.slug)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 sm:px-6 pt-3.5 flex items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTab('links')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    tab === 'links'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  لینک‌های آماده ({savedList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    tab === 'edit'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  ویرایش و افزودن
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 max-h-[68vh] overflow-y-auto space-y-4">
              {error && (
                <div className="px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-lg">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="py-12 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin" />
                </div>
              ) : tab === 'links' ? (
                savedList.length === 0 ? (
                  <div className="py-10 text-center space-y-3 bg-slate-50 dark:bg-[#0f1623] rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      هنوز UTM برای این لینک ثبت نشده است
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('edit')}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                    >
                      افزودن اولین UTM
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {savedList.map((u) => {
                      const isCopied = copiedId === u.id;
                      const summary = [u.utmSource, u.utmMedium, u.utmCampaign]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <div
                          key={u.id}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0f1623] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {u.label || u.id}
                              </span>
                              {summary && (
                                <span
                                  dir="ltr"
                                  className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate"
                                >
                                  {summary}
                                </span>
                              )}
                            </div>
                            <a
                              href={`/${link.slug}?u=${encodeURIComponent(u.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              dir="ltr"
                              className="font-mono text-xs text-blue-600 dark:text-blue-400 hover:underline block truncate mt-1"
                            >
                              {formatDisplayShortUrlWithUtm(link.slug, u.id)}
                            </a>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleCopy(u.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{isCopied ? 'کپی شد' : 'کپی'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenQr({
                                  slug: link.slug,
                                  title: `${link.title || link.slug} — ${u.label || u.id}`,
                                  originalUrl: link.originalUrl,
                                  utmId: u.id,
                                })
                              }
                              title="کیوآرکد این UTM"
                              aria-label="کیوآرکد این UTM"
                              className="p-1.5 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                            >
                              <QrCode className="w-4 h-4" />
                            </button>
                            <a
                              href={`/${link.slug}?u=${encodeURIComponent(u.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="باز کردن"
                              aria-label="باز کردن"
                              className="p-1.5 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <UtmProfilesEditor
                  profiles={profiles}
                  onChange={setProfiles}
                  originalUrl={link.originalUrl}
                  slug={link.slug}
                />
              )}
            </div>

            {tab === 'edit' && (
              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  بستن
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>ذخیره UTMها</span>
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
