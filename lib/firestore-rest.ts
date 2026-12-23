import {
  getFirebaseProjectId,
  getFirestoreDatabaseId,
  getFirestoreRestCommitUrl,
  getFirestoreRestDocumentsBaseUrl,
} from './firebase-env';
import {
  FIELD_LIMITS,
  SLUG_REGEX,
  UTM_ID_REGEX,
  getDayKey,
  isSafeHttpUrl,
} from './link-utils';

interface FirestoreValue {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
}

interface FirestoreDocumentResponse {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

export interface RestPublicLink {
  slug: string;
  title: string;
  targetUrl: string;
  isPasswordProtected: boolean;
  passwordHint: string;
  expiresAtMs: number | null;
  isExpired: boolean;
}

export interface RestPublicUtm {
  id: string;
  slug: string;
  targetUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}

function getString(fields: Record<string, FirestoreValue>, key: string): string {
  return fields[key]?.stringValue ?? '';
}

function getBool(fields: Record<string, FirestoreValue>, key: string): boolean {
  return fields[key]?.booleanValue === true;
}

function getTimestampMs(fields: Record<string, FirestoreValue>, key: string): number | null {
  const iso = fields[key]?.timestampValue;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

export async function getPublicLinkRest(slug: string): Promise<RestPublicLink | null> {
  if (!SLUG_REGEX.test(slug)) return null;
  const url = `${getFirestoreRestDocumentsBaseUrl()}/publicLinks/${encodeURIComponent(slug)}`;

  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore REST error: ${res.status}`);
  }

  const data = (await res.json()) as FirestoreDocumentResponse;
  const fields = data.fields ?? {};

  const expiresAtMs = getTimestampMs(fields, 'expiresAt');

  return {
    slug: getString(fields, 'slug') || slug,
    title: getString(fields, 'title'),
    targetUrl: getString(fields, 'targetUrl'),
    isPasswordProtected: getBool(fields, 'isPasswordProtected'),
    passwordHint: getString(fields, 'passwordHint'),
    expiresAtMs,
    isExpired: expiresAtMs !== null && expiresAtMs <= Date.now(),
  };
}

export async function getPublicUtmRest(
  slug: string,
  utmId: string
): Promise<RestPublicUtm | null> {
  if (!SLUG_REGEX.test(slug) || !UTM_ID_REGEX.test(utmId)) return null;
  const url = `${getFirestoreRestDocumentsBaseUrl()}/publicLinks/${encodeURIComponent(slug)}/utms/${encodeURIComponent(utmId)}`;

  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!res.ok) return null;

  const data = (await res.json()) as FirestoreDocumentResponse;
  const fields = data.fields ?? {};

  return {
    id: getString(fields, 'id') || utmId,
    slug: getString(fields, 'slug') || slug,
    targetUrl: getString(fields, 'targetUrl'),
    utmSource: getString(fields, 'utmSource'),
    utmMedium: getString(fields, 'utmMedium'),
    utmCampaign: getString(fields, 'utmCampaign'),
  };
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

/**
 * Logs a click event directly via Firestore REST :commit with REQUEST_TIME transform
 * so server-side redirects never need the heavy Firebase SDK or Admin IAM keys.
 */
export async function recordClickEventRest(
  slug: string,
  meta: {
    userAgent: string;
    referer: string;
    targetUrl: string;
    isTest?: boolean;
  }
): Promise<void> {
  if (!SLUG_REGEX.test(slug)) return;
  const parsed = parseServerRequestMeta(meta);
  const clickId = crypto.randomUUID().replace(/-/g, '');
  const projectId = getFirebaseProjectId();
  const dbId = getFirestoreDatabaseId();
  const docName = `projects/${projectId}/databases/${dbId}/documents/links/${slug}/clicks/${clickId}`;

  const body = {
    writes: [
      {
        update: {
          name: docName,
          fields: {
            slug: { stringValue: slug },
            device: { stringValue: parsed.device },
            browser: { stringValue: parsed.browser },
            os: { stringValue: parsed.os },
            referrer: { stringValue: parsed.referrer },
            utmSource: { stringValue: parsed.utmSource },
            utmMedium: { stringValue: parsed.utmMedium },
            utmCampaign: { stringValue: parsed.utmCampaign },
            dayKey: { stringValue: parsed.dayKey },
            isTest: { booleanValue: Boolean(meta.isTest) },
          },
        },
        currentDocument: { exists: false },
        updateTransforms: [
          {
            fieldPath: 'createdAt',
            setToServerValue: 'REQUEST_TIME',
          },
        ],
      },
    ],
  };

  await fetch(getFirestoreRestCommitUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
}
