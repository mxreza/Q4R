export type DateValue = Date | string | null;

export const SHORT_DOMAIN = 'q4r.ir';
export const SHORT_BASE_URL = `https://${SHORT_DOMAIN}`;

// Validation constants
export const FIELD_LIMITS = {
  slugMin: 3,
  slugMax: 40,
  titleMax: 120,
  originalUrlMax: 2000,
  finalUrlMax: 2500,
  utmSourceMax: 100,
  utmMediumMax: 100,
  utmCampaignMax: 120,
  utmTermMax: 100,
  utmContentMax: 120,
  utmIdMax: 32,
  utmLabelMax: 80,
  maxUtmProfiles: 20,
  passwordHintMax: 120,
  browserMax: 40,
  osMax: 40,
  referrerMax: 120,
  emailMax: 200,
  displayNameMax: 120,
  photoURLMax: 500,
} as const;

export const ADMIN_EMAILS = ['ixmreza@gmail.com'] as const;

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export const SLUG_REGEX = /^[a-zA-Z0-9_-]{3,40}$/;
export const UTM_ID_REGEX = /^[a-zA-Z0-9_-]{1,32}$/;
export const URL_REGEX = /^https?:\/\/\S+$/;

export const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'login',
  'logout',
  'reset-password',
  'forgot-password',
  'dashboard',
  'batches',
  'settings',
  'analytics',
  'about',
  'privacy',
  'terms',
  'favicon',
  'robots',
  'sitemap',
  'manifest',
  'og-image',
  'apple-icon',
  'icon-192',
  'icon-512',
  '_next',
]);

export interface UtmParams {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm: string;
  utmContent: string;
}

export type ExpirationPreset = '1d' | '7d' | '30d' | '180d' | '365d' | 'never';

export interface ExpirationOption {
  id: ExpirationPreset;
  label: string;
  shortLabel: string;
  durationMs: number | null;
}

export const EXPIRATION_OPTIONS: readonly ExpirationOption[] = [
  { id: '1d', label: '۱ روز', shortLabel: '۱ روز', durationMs: 24 * 60 * 60 * 1000 },
  { id: '7d', label: '۱ هفته', shortLabel: '۱ هفته', durationMs: 7 * 24 * 60 * 60 * 1000 },
  { id: '30d', label: '۱ ماه', shortLabel: '۱ ماه', durationMs: 30 * 24 * 60 * 60 * 1000 },
  { id: '180d', label: '۶ ماه', shortLabel: '۶ ماه', durationMs: 180 * 24 * 60 * 60 * 1000 },
  { id: '365d', label: '۱ سال', shortLabel: '۱ سال', durationMs: 365 * 24 * 60 * 60 * 1000 },
  { id: 'never', label: 'بی‌نهایت', shortLabel: 'بی‌نهایت', durationMs: null },
] as const;

export interface UtmProfile extends UtmParams {
  id: string;
  slug: string;
  label: string;
  finalUrl: string;
  createdAt: DateValue;
  updatedAt: DateValue;
}

export interface PublicUtm extends UtmParams {
  id: string;
  slug: string;
  targetUrl: string;
  updatedAt: DateValue;
}

export interface UtmProfileInput extends UtmParams {
  id: string;
  label: string;
}

export interface ShortLink extends UtmParams {
  slug: string;
  ownerId: string;
  title: string;
  originalUrl: string;
  finalUrl: string;
  utmCount?: number;
  isPinned: boolean;
  isPasswordProtected: boolean;
  unlockDocId?: string;
  passwordHint: string;
  expiresAt?: DateValue;
  batchId?: string | null;
  batchLabel?: string;
  createdAt: DateValue;
  updatedAt: DateValue;
}

export interface PublicLink {
  slug: string;
  title: string;
  targetUrl: string;
  isPasswordProtected: boolean;
  passwordHint: string;
  expiresAt?: DateValue;
  updatedAt: DateValue;
}

export interface ClickEvent {
  id: string;
  slug: string;
  device: 'mobile' | 'desktop' | 'tablet';
  browser: string;
  os: string;
  referrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  dayKey: string;
  isTest: boolean;
  createdAt: DateValue;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: 'user' | 'admin';
  isBlocked: boolean;
  createdAt: DateValue;
  lastSeenAt: DateValue;
  updatedAt: DateValue;
}

export interface LinkFormInput extends UtmParams {
  slug: string;
  title: string;
  originalUrl: string;
  isPinned: boolean;
  isPasswordProtected: boolean;
  password: string;
  passwordHint: string;
  expiresAt: Date | null;
  utmProfiles?: UtmProfileInput[];
}

export function sanitizeSlugInput(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, FIELD_LIMITS.slugMax);
}

export function validateSlug(slug: string): string | null {
  if (!slug) return 'آدرس کوتاه را وارد کنید یا روی گزینه تصادفی بزنید.';
  if (slug.length < FIELD_LIMITS.slugMin) return 'آدرس کوتاه باید حداقل ۳ کاراکتر باشد.';
  if (slug.length > FIELD_LIMITS.slugMax) return 'آدرس کوتاه نباید بیشتر از ۴۰ کاراکتر باشد.';
  if (!SLUG_REGEX.test(slug)) return 'فقط حروف انگلیسی، اعداد، خط تیره (-) و زیرخط (_) مجاز است.';
  if (RESERVED_SLUGS.has(slug.toLowerCase())) return 'این نام رزرو شده است. آدرس دیگری انتخاب کنید.';
  return null;
}

export function generateRandomSlug(length = 6): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function normalizeAndValidateUrl(rawInput: string): { url: string | null; error: string | null } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { url: null, error: 'آدرس لینک مقصد را وارد کنید.' };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      return { url: null, error: 'فقط لینک‌های با پروتکل http:// یا https:// مجاز هستند.' };
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: null, error: 'فقط لینک‌های http و https پشتیبانی می‌شوند.' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { url: null, error: 'دامنه لینک مقصد معتبر نیست.' };
    }
    const serialized = parsed.toString();
    if (serialized.length > FIELD_LIMITS.originalUrlMax || !URL_REGEX.test(serialized)) {
      return { url: null, error: 'طول لینک مقصد بیش از حد مجاز است.' };
    }
    return { url: serialized, error: null };
  } catch {
    return { url: null, error: 'فرمت لینک مقصد معتبر نیست. مثال: https://example.com' };
  }
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildFinalUrlWithUtm(originalUrl: string, utm: UtmParams): string {
  const base = originalUrl.trim();
  if (!isSafeHttpUrl(base)) return base;
  try {
    const parsed = new URL(base);
    const entries: [string, string][] = [
      ['utm_source', utm.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax)],
      ['utm_medium', utm.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax)],
      ['utm_campaign', utm.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax)],
      ['utm_term', utm.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax)],
      ['utm_content', utm.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax)],
    ];
    for (const [key, val] of entries) {
      if (val) {
        parsed.searchParams.set(key, val);
      }
    }
    return parsed.toString().slice(0, FIELD_LIMITS.finalUrlMax);
  } catch {
    return base.slice(0, FIELD_LIMITS.finalUrlMax);
  }
}

export function hasAnyUtm(link: Partial<UtmParams> | null | undefined): boolean {
  if (!link) return false;
  return Boolean(
    link.utmSource?.trim() ||
      link.utmMedium?.trim() ||
      link.utmCampaign?.trim() ||
      link.utmTerm?.trim() ||
      link.utmContent?.trim()
  );
}

export async function deriveUnlockDocId(slug: string, password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${slug}:q4r:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${slug}__${hashHex.slice(0, 32)}`;
}

export function formatShortUrl(slug: string): string {
  return `${SHORT_BASE_URL}/${slug}`;
}

export function formatDisplayShortUrl(slug: string): string {
  return `${SHORT_DOMAIN}/${slug}`;
}

export function sanitizeUtmId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, FIELD_LIMITS.utmIdMax);
}

export function deriveUtmId(
  input: { id?: string; utmSource?: string; utmCampaign?: string; label?: string },
  existingIds: Set<string> = new Set(),
  fallbackIndex = 1
): string {
  const candidates = [input.id || '', input.utmSource || '', input.utmCampaign || '', input.label || ''];
  let base = '';
  for (const c of candidates) {
    const cleaned = sanitizeUtmId(c);
    if (cleaned) {
      base = cleaned;
      break;
    }
  }
  if (!base) {
    base = `utm-${fallbackIndex}`;
  }
  if (!existingIds.has(base)) {
    return base;
  }
  for (let i = 2; i < 100; i++) {
    const suffix = `-${i}`;
    const candidate = `${base.slice(0, FIELD_LIMITS.utmIdMax - suffix.length)}${suffix}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `utm-${Date.now().toString(36).slice(-6)}`;
}

export function formatShortUrlWithUtm(slug: string, utmId: string): string {
  return `${SHORT_BASE_URL}/${slug}?u=${encodeURIComponent(utmId)}`;
}

export function formatDisplayShortUrlWithUtm(slug: string, utmId: string): string {
  return `${SHORT_DOMAIN}/${slug}?u=${utmId}`;
}

export function getDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDateSafe(ts: DateValue | undefined): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts;
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatPersianDate(ts: DateValue | undefined): string {
  const date = toDateSafe(ts);
  if (!date) return 'همین الان';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return getDayKey(date);
  }
}

export function formatPersianDateTime(ts: DateValue | undefined): string {
  const date = toDateSafe(ts);
  if (!date) return 'همین الان';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return getDayKey(date);
  }
}

export function formatNumberFa(num: number): string {
  try {
    return new Intl.NumberFormat('fa-IR').format(num);
  } catch {
    return String(num);
  }
}

export function computeExpiresAt(preset: ExpirationPreset, fromMs = Date.now()): Date | null {
  const option = EXPIRATION_OPTIONS.find((item) => item.id === preset);
  if (!option || option.durationMs === null) return null;
  return new Date(fromMs + option.durationMs);
}

export function getExpirationPresetLabel(preset: ExpirationPreset): string {
  return EXPIRATION_OPTIONS.find((item) => item.id === preset)?.shortLabel ?? '۱ ماه';
}

export function toMillisSafe(ts: DateValue | undefined): number | null {
  const date = toDateSafe(ts);
  return date ? date.getTime() : null;
}

export function isLinkExpired(expiresAt: DateValue | undefined, nowMs = Date.now()): boolean {
  const ms = toMillisSafe(expiresAt);
  if (ms === null) return false;
  return ms <= nowMs;
}

export function formatRemainingTimeFa(
  expiresAt: DateValue | undefined,
  nowMs = Date.now()
): string | null {
  const ms = toMillisSafe(expiresAt);
  if (ms === null) return null;
  const diff = ms - nowMs;
  if (diff <= 0) return 'منقضی‌شده';

  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < hour) {
    const mins = Math.max(1, Math.ceil(diff / minute));
    return `${formatNumberFa(mins)} دقیقه مانده`;
  }
  if (diff < day) {
    const hours = Math.ceil(diff / hour);
    return `${formatNumberFa(hours)} ساعت مانده`;
  }
  const days = Math.ceil(diff / day);
  return `${formatNumberFa(days)} روز مانده`;
}

export const EXPIRED_LINK_RETENTION_DAYS = 30;

export function formatAutoDeleteRemainingFa(
  expiresAt: DateValue | undefined,
  nowMs = Date.now()
): string | null {
  const ms = toMillisSafe(expiresAt);
  if (ms === null || ms > nowMs) return null;
  const deleteAtMs = ms + EXPIRED_LINK_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const diff = deleteAtMs - nowMs;
  if (diff <= 0) return 'در صف حذف خودکار';
  const days = Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
  return `حذف خودکار: ${formatNumberFa(days)} روز دیگر`;
}

export function formatDayLabelFa(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const date = new Date(y, m - 1, d);
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return dayKey;
  }
}

export function parseClientEnvironment(targetUrl?: string): {
  device: 'mobile' | 'desktop' | 'tablet';
  browser: string;
  os: string;
  referrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  dayKey: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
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
  if (typeof document !== 'undefined' && document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      referrer = refUrl.hostname.replace(/^www\./, '').slice(0, FIELD_LIMITS.referrerMax) || 'direct';
    } catch {
      referrer = 'direct';
    }
  }

  let utmSource = '';
  let utmMedium = '';
  let utmCampaign = '';
  if (targetUrl && isSafeHttpUrl(targetUrl)) {
    try {
      const parsed = new URL(targetUrl);
      utmSource = (parsed.searchParams.get('utm_source') || '').slice(0, FIELD_LIMITS.utmSourceMax);
      utmMedium = (parsed.searchParams.get('utm_medium') || '').slice(0, FIELD_LIMITS.utmMediumMax);
      utmCampaign = (parsed.searchParams.get('utm_campaign') || '').slice(0, FIELD_LIMITS.utmCampaignMax);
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

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const UTM_PRESETS = [
  { id: 'instagram', label: 'اینستاگرام', source: 'instagram', medium: 'social', campaign: 'bio_link' },
  { id: 'telegram', label: 'تلگرام', source: 'telegram', medium: 'channel', campaign: 'post' },
  { id: 'linkedin', label: 'لینکدین', source: 'linkedin', medium: 'social', campaign: 'share' },
  { id: 'email', label: 'خبرنامه ایمیلی', source: 'newsletter', medium: 'email', campaign: 'campaign' },
] as const;

export const DEVICE_LABELS_FA: Record<'mobile' | 'desktop' | 'tablet', string> = {
  mobile: 'موبایل',
  desktop: 'دسکتاپ',
  tablet: 'تبلت',
};
