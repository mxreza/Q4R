'use client';

import { Plus, Trash2 } from 'lucide-react';
import {
  FIELD_LIMITS,
  SHORT_DOMAIN,
  UTM_PRESETS,
  buildFinalUrlWithUtm,
  deriveUtmId,
  hasAnyUtm,
  normalizeAndValidateUrl,
  sanitizeUtmId,
  type UtmProfileInput,
} from '@/lib/link-utils';

interface UtmProfilesEditorProps {
  profiles: UtmProfileInput[];
  onChange: (next: UtmProfileInput[]) => void;
  originalUrl?: string;
  slug?: string;
}

export function createEmptyUtmProfile(): UtmProfileInput {
  return {
    id: '',
    label: '',
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    utmTerm: '',
    utmContent: '',
  };
}

export function UtmProfilesEditor({
  profiles,
  onChange,
  originalUrl = '',
  slug = '',
}: UtmProfilesEditorProps) {
  const normalizedUrl = originalUrl ? normalizeAndValidateUrl(originalUrl).url : null;

  const updateItem = (index: number, patch: Partial<UtmProfileInput>) => {
    const next = profiles.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onChange(next);
  };

  const applyPreset = (index: number, preset: (typeof UTM_PRESETS)[number]) => {
    const current = profiles[index];
    const otherIds = new Set(
      profiles
        .filter((_, i) => i !== index)
        .map((p) => sanitizeUtmId(p.id || p.utmSource))
        .filter(Boolean)
    );
    const suggestedId = current.id
      ? current.id
      : deriveUtmId({ utmSource: preset.source, utmCampaign: preset.campaign }, otherIds, index + 1);
    updateItem(index, {
      id: suggestedId,
      label: current.label.trim() ? current.label : preset.label,
      utmSource: preset.source,
      utmMedium: preset.medium,
      utmCampaign: preset.campaign,
    });
  };

  const addProfile = () => {
    if (profiles.length >= FIELD_LIMITS.maxUtmProfiles) return;
    onChange([...profiles, createEmptyUtmProfile()]);
  };

  const removeProfile = (index: number) => {
    onChange(profiles.filter((_, i) => i !== index));
  };

  const clearItem = (index: number) => {
    updateItem(index, createEmptyUtmProfile());
  };

  // Compute preview IDs so users immediately see the ?u= parameter each profile will use
  const previewIds: string[] = [];
  const used = new Set<string>();
  profiles.forEach((p, idx) => {
    const id = deriveUtmId({ id: p.id, utmSource: p.utmSource, utmCampaign: p.utmCampaign, label: p.label }, used, idx + 1);
    used.add(id);
    previewIds.push(id);
  });

  return (
    <div className="space-y-3">
      {profiles.map((profile, index) => {
        const hasValues = hasAnyUtm(profile);
        const displayId = previewIds[index];
        const previewUrl =
          normalizedUrl && hasValues ? buildFinalUrlWithUtm(normalizedUrl, profile) : '';

        return (
          <div
            key={index}
            className="p-3.5 bg-slate-50/70 dark:bg-[#0f1623]/80 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5"
          >
            {/* Header row: Label, ?u= key, clear/remove */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  #{index + 1}
                </span>
                <input
                  type="text"
                  value={profile.label}
                  onChange={(e) => updateItem(index, { label: e.target.value })}
                  placeholder="نام (مثلاً: استوری اینستاگرام)"
                  maxLength={FIELD_LIMITS.utmLabelMax}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div
                  dir="ltr"
                  className="flex items-center bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden focus-within:border-blue-600 dark:focus-within:border-blue-500"
                  title="شناسه کوتاه این UTM در لینک"
                >
                  <span className="px-2 py-1.5 text-[11px] font-mono text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-[#182030] border-r border-slate-300 dark:border-slate-700 select-none">
                    ?u=
                  </span>
                  <input
                    type="text"
                    value={profile.id}
                    onChange={(e) => updateItem(index, { id: sanitizeUtmId(e.target.value) })}
                    placeholder={displayId}
                    maxLength={FIELD_LIMITS.utmIdMax}
                    className="w-24 px-2 py-1.5 text-[11px] font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-transparent focus:outline-none"
                  />
                </div>

                {hasValues && (
                  <button
                    type="button"
                    onClick={() => clearItem(index)}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                  >
                    پاک
                  </button>
                )}

                {profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeProfile(index)}
                    title="حذف این UTM"
                    aria-label="حذف این UTM"
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {UTM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(index, preset)}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* 5 UTM fields */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                type="text"
                dir="ltr"
                value={profile.utmSource}
                onChange={(e) => updateItem(index, { utmSource: e.target.value })}
                placeholder="utm_source"
                maxLength={FIELD_LIMITS.utmSourceMax}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                dir="ltr"
                value={profile.utmMedium}
                onChange={(e) => updateItem(index, { utmMedium: e.target.value })}
                placeholder="utm_medium"
                maxLength={FIELD_LIMITS.utmMediumMax}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                dir="ltr"
                value={profile.utmCampaign}
                onChange={(e) => updateItem(index, { utmCampaign: e.target.value })}
                placeholder="utm_campaign"
                maxLength={FIELD_LIMITS.utmCampaignMax}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                dir="ltr"
                value={profile.utmTerm}
                onChange={(e) => updateItem(index, { utmTerm: e.target.value })}
                placeholder="utm_term"
                maxLength={FIELD_LIMITS.utmTermMax}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                dir="ltr"
                value={profile.utmContent}
                onChange={(e) => updateItem(index, { utmContent: e.target.value })}
                placeholder="utm_content"
                maxLength={FIELD_LIMITS.utmContentMax}
                className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none"
              />
            </div>

            {hasValues && (
              <div className="space-y-1">
                {slug && (
                  <p
                    dir="ltr"
                    className="text-[11px] font-mono text-blue-600 dark:text-blue-400 truncate"
                  >
                    {SHORT_DOMAIN}/{slug}?u={displayId}
                  </p>
                )}
                {previewUrl && (
                  <p
                    dir="ltr"
                    className="text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 break-all"
                  >
                    {previewUrl}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}

      {profiles.length < FIELD_LIMITS.maxUtmProfiles && (
        <button
          type="button"
          onClick={addProfile}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 border border-dashed border-blue-300 dark:border-blue-800 rounded-xl transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>افزودن UTM جدید</span>
        </button>
      )}
    </div>
  );
}
