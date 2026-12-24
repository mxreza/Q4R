import crypto from 'node:crypto';
import { ensureSchema } from './db';
import {
  FIELD_LIMITS,
  SLUG_REGEX,
  UTM_ID_REGEX,
  buildFinalUrlWithUtm,
  deriveUtmId,
  getDayKey,
  isSafeHttpUrl,
  type ClickEvent,
  type PublicLink,
  type PublicUtm,
  type ShortLink,
  type UserProfile,
  type UtmProfile,
  type UtmProfileInput,
} from './link-utils';

function toIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

export function mapLinkRow(row: Record<string, unknown>): ShortLink {
  return {
    slug: String(row.slug ?? ''),
    ownerId: String(row.owner_id ?? ''),
    title: String(row.title ?? ''),
    originalUrl: String(row.original_url ?? ''),
    finalUrl: String(row.final_url ?? ''),
    utmSource: String(row.utm_source ?? ''),
    utmMedium: String(row.utm_medium ?? ''),
    utmCampaign: String(row.utm_campaign ?? ''),
    utmTerm: String(row.utm_term ?? ''),
    utmContent: String(row.utm_content ?? ''),
    utmCount: Number(row.utm_count ?? 0),
    isPinned: Boolean(row.is_pinned),
    isPasswordProtected: Boolean(row.is_password_protected),
    passwordHint: String(row.password_hint ?? ''),
    expiresAt: toIso(row.expires_at),
    batchId: row.batch_id ? String(row.batch_id) : null,
    batchLabel: String(row.batch_label ?? ''),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapUtmRow(row: Record<string, unknown>): UtmProfile {
  return {
    id: String(row.id ?? ''),
    slug: String(row.slug ?? ''),
    label: String(row.label ?? ''),
    utmSource: String(row.utm_source ?? ''),
    utmMedium: String(row.utm_medium ?? ''),
    utmCampaign: String(row.utm_campaign ?? ''),
    utmTerm: String(row.utm_term ?? ''),
    utmContent: String(row.utm_content ?? ''),
    finalUrl: String(row.target_url ?? ''),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapClickRow(row: Record<string, unknown>): ClickEvent {
  const deviceRaw = String(row.device ?? 'desktop');
  const device: 'mobile' | 'desktop' | 'tablet' =
    deviceRaw === 'mobile' || deviceRaw === 'tablet' ? deviceRaw : 'desktop';
  return {
    id: String(row.id ?? ''),
    slug: String(row.slug ?? ''),
    device,
    browser: String(row.browser ?? 'Other'),
    os: String(row.os ?? 'Other'),
    referrer: String(row.referrer ?? 'direct'),
    utmSource: String(row.utm_source ?? ''),
    utmMedium: String(row.utm_medium ?? ''),
    utmCampaign: String(row.utm_campaign ?? ''),
    dayKey: String(row.day_key ?? ''),
    isTest: Boolean(row.is_test),
    createdAt: toIso(row.created_at),
  };
}

export function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    uid: String(row.id ?? ''),
    email: String(row.email ?? ''),
    displayName: String(row.display_name ?? ''),
    photoURL: '',
    role: row.role === 'admin' ? 'admin' : 'user',
    isBlocked: Boolean(row.is_blocked),
    createdAt: toIso(row.created_at),
    lastSeenAt: toIso(row.last_seen_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function normalizeUtmProfilesServer(raw: unknown): UtmProfileInput[] {
  if (!Array.isArray(raw)) return [];
  const used = new Set<string>();
  const out: UtmProfileInput[] = [];
  for (let i = 0; i < raw.length && out.length < FIELD_LIMITS.maxUtmProfiles; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const utmSource = String(item.utmSource ?? '').trim().slice(0, FIELD_LIMITS.utmSourceMax);
    const utmMedium = String(item.utmMedium ?? '').trim().slice(0, FIELD_LIMITS.utmMediumMax);
    const utmCampaign = String(item.utmCampaign ?? '').trim().slice(0, FIELD_LIMITS.utmCampaignMax);
    const utmTerm = String(item.utmTerm ?? '').trim().slice(0, FIELD_LIMITS.utmTermMax);
    const utmContent = String(item.utmContent ?? '').trim().slice(0, FIELD_LIMITS.utmContentMax);
    const label = String(item.label ?? '').trim().slice(0, FIELD_LIMITS.utmLabelMax);
    if (!utmSource && !utmMedium && !utmCampaign && !utmTerm && !utmContent) continue;
    const id = deriveUtmId(
      {
        id: typeof item.id === 'string' ? item.id : undefined,
        utmSource,
        utmCampaign,
        label,
      },
      used,
      out.length + 1
    );
    used.add(id);
    out.push({
      id,
      label: label || utmSource || utmCampaign || id,
      utmSource,
      utmMedium,
      utmCampaign,
      utmTerm,
      utmContent,
    });
  }
  return out;
}

export function parseServerRequestMeta(params: {
  userAgent: string;
  referer: string;
  targetUrl: string;
}) {
  const ua = params.userAgent || '';
  let device: 'mobile' | 'desktop' | 'tablet' = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) {
    device = 'tablet';
  } else if (/Mobile|Android|iPhone|iPod|Opera Mini|IEMobile/i.test(ua)) {
    device = 'mobile';
  }

  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  let os = 'Other';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let referrer = 'direct';
  if (params.referer) {
    try {
      const refUrl = new URL(params.referer);
      referrer =
        refUrl.hostname.replace(/^www\./, '').slice(0, FIELD_LIMITS.referrerMax) || 'direct';
    } catch {
      referrer = 'direct';
    }
  }

  let utmSource = '';
  let utmMedium = '';
  let utmCampaign = '';
  if (params.targetUrl && isSafeHttpUrl(params.targetUrl)) {
    try {
      const parsed = new URL(params.targetUrl);
      utmSource = (parsed.searchParams.get('utm_source') || '').slice(0, FIELD_LIMITS.utmSourceMax);
      utmMedium = (parsed.searchParams.get('utm_medium') || '').slice(0, FIELD_LIMITS.utmMediumMax);
      utmCampaign = (parsed.searchParams.get('utm_campaign') || '').slice(
        0,
        FIELD_LIMITS.utmCampaignMax
      );
    } catch {
      // ignore invalid URL
    }
  }

  return {
    device,
    browser: browser.slice(0, FIELD_LIMITS.browserMax),
    os: os.slice(0, FIELD_LIMITS.osMax),
    referrer,
    utmSource,
    utmMedium,
    utmCampaign,
    dayKey: getDayKey(new Date()),
  };
}

export async function getPublicLinkPg(slug: string): Promise<(PublicLink & { isExpired: boolean }) | null> {
  if (!SLUG_REGEX.test(slug)) return null;
  const sql = await ensureSchema();
  const rows = await sql`
    SELECT slug, title, final_url, is_password_protected, password_hint, expires_at, updated_at
    FROM links
    WHERE slug = ${slug}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0] as Record<string, unknown>;
  const isProtected = Boolean(r.is_password_protected);
  const expiresIso = toIso(r.expires_at);
  const expiresMs = expiresIso ? Date.parse(expiresIso) : null;
  return {
    slug: String(r.slug),
    title: String(r.title ?? ''),
    // Never leak destination URL for password-protected links
    targetUrl: isProtected ? '' : String(r.final_url ?? ''),
    isPasswordProtected: isProtected,
    passwordHint: String(r.password_hint ?? ''),
    expiresAt: expiresIso,
    updatedAt: toIso(r.updated_at),
    isExpired: expiresMs !== null && expiresMs <= Date.now(),
  };
}

export async function getPublicUtmPg(slug: string, utmId: string): Promise<PublicUtm | null> {
  if (!SLUG_REGEX.test(slug) || !UTM_ID_REGEX.test(utmId)) return null;
  const sql = await ensureSchema();
  const rows = await sql`
    SELECT u.id, u.slug, u.utm_source, u.utm_medium, u.utm_campaign, u.utm_term, u.utm_content, u.target_url, u.updated_at, l.is_password_protected
    FROM link_utms u
    INNER JOIN links l ON l.slug = u.slug
    WHERE u.slug = ${slug} AND u.id = ${utmId}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0] as Record<string, unknown>;
  const isProtected = Boolean(r.is_password_protected);
  return {
    id: String(r.id),
    slug: String(r.slug),
    utmSource: String(r.utm_source ?? ''),
    utmMedium: String(r.utm_medium ?? ''),
    utmCampaign: String(r.utm_campaign ?? ''),
    utmTerm: String(r.utm_term ?? ''),
    utmContent: String(r.utm_content ?? ''),
    targetUrl: isProtected ? '' : String(r.target_url ?? ''),
    updatedAt: toIso(r.updated_at),
  };
}

export async function recordClickPg(
  slug: string,
  meta: { userAgent: string; referer: string; targetUrl: string; isTest?: boolean }
): Promise<void> {
  if (!SLUG_REGEX.test(slug)) return;
  const sql = await ensureSchema();
  const parsed = parseServerRequestMeta(meta);
  const id = crypto.randomUUID().replace(/-/g, '');
  await sql`
    INSERT INTO clicks (
      id, slug, device, browser, os, referrer, utm_source, utm_medium, utm_campaign, day_key, is_test
    )
    VALUES (
      ${id}, ${slug}, ${parsed.device}, ${parsed.browser}, ${parsed.os},
      ${parsed.referrer}, ${parsed.utmSource}, ${parsed.utmMedium}, ${parsed.utmCampaign},
      ${parsed.dayKey}, ${Boolean(meta.isTest)}
    )
  `;
}

export async function syncUtmsPg(
  slug: string,
  originalUrl: string,
  profiles: UtmProfileInput[]
): Promise<UtmProfile[]> {
  const sql = await ensureSchema();
  await sql`DELETE FROM link_utms WHERE slug = ${slug}`;
  const out: UtmProfile[] = [];
  for (const p of profiles) {
    const targetUrl = buildFinalUrlWithUtm(originalUrl, p);
    const rows = await sql`
      INSERT INTO link_utms (
        id, slug, label, utm_source, utm_medium, utm_campaign, utm_term, utm_content, target_url
      )
      VALUES (
        ${p.id}, ${slug}, ${p.label}, ${p.utmSource}, ${p.utmMedium}, ${p.utmCampaign},
        ${p.utmTerm}, ${p.utmContent}, ${targetUrl}
      )
      RETURNING *
    `;
    if (rows[0]) {
      out.push(mapUtmRow(rows[0] as Record<string, unknown>));
    }
  }
  return out;
}
