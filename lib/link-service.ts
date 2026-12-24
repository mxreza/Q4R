import { ApiError } from './firestore-errors';
import type {
  ClickEvent,
  LinkFormInput,
  PublicLink,
  PublicUtm,
  ShortLink,
  UserProfile,
  UtmProfile,
  UtmProfileInput,
} from './link-utils';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    throw new ApiError(data?.error || 'خطایی در ارتباط با سرور رخ داد.', res.status);
  }
  return (data ?? {}) as T;
}

export async function checkSlugAvailable(slug: string): Promise<boolean> {
  const data = await apiJson<{ available: boolean }>(
    `/api/links/check?slug=${encodeURIComponent(slug)}`
  );
  return Boolean(data.available);
}

export async function fetchAllLinks(_ownerId?: string): Promise<ShortLink[]> {
  void _ownerId;
  const data = await apiJson<{ links: ShortLink[] }>('/api/links');
  return data.links ?? [];
}

export async function fetchAllLinksWithCounts(_ownerId?: string): Promise<{
  links: ShortLink[];
  clickCounts: Record<string, number>;
}> {
  void _ownerId;
  const data = await apiJson<{ links: ShortLink[]; clickCounts?: Record<string, number> }>(
    '/api/links'
  );
  return {
    links: data.links ?? [],
    clickCounts: data.clickCounts ?? {},
  };
}

export async function fetchLinkUtms(slug: string): Promise<UtmProfile[]> {
  const data = await apiJson<{ utms: UtmProfile[] }>(
    `/api/links/${encodeURIComponent(slug)}/utms`
  );
  return data.utms ?? [];
}

export async function fetchPublicLink(slug: string): Promise<PublicLink | null> {
  const res = await fetch(`/api/public/${encodeURIComponent(slug)}`, {
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  const data = (await res.json().catch(() => null)) as { link?: PublicLink | null; error?: string } | null;
  if (!res.ok) {
    throw new ApiError(data?.error || 'خطا در باز کردن لینک.', res.status);
  }
  return data?.link ?? null;
}

export async function fetchPublicUtm(slug: string, utmId: string): Promise<PublicUtm | null> {
  const res = await fetch(
    `/api/public/${encodeURIComponent(slug)}?u=${encodeURIComponent(utmId)}`,
    { cache: 'no-store' }
  );
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { utm?: PublicUtm | null } | null;
  return data?.utm ?? null;
}

export async function fetchLinkClickCount(slug: string): Promise<number> {
  const data = await apiJson<{ count: number }>(
    `/api/links/${encodeURIComponent(slug)}/clicks?countOnly=1`
  );
  return Number(data.count ?? 0);
}

export async function fetchLinkClicks(slug: string, maxRows = 250): Promise<ClickEvent[]> {
  const data = await apiJson<{ clicks: ClickEvent[] }>(
    `/api/links/${encodeURIComponent(slug)}/clicks?limit=${encodeURIComponent(String(maxRows))}`
  );
  return data.clicks ?? [];
}

export async function createShortLink(
  _ownerId: string,
  input: LinkFormInput
): Promise<UtmProfileInput[]> {
  void _ownerId;
  const data = await apiJson<{ link: ShortLink; savedProfiles: UtmProfileInput[] }>('/api/links', {
    method: 'POST',
    body: JSON.stringify({
      slug: input.slug,
      title: input.title,
      originalUrl: input.originalUrl,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      utmTerm: input.utmTerm,
      utmContent: input.utmContent,
      utmProfiles: input.utmProfiles ?? [],
      isPinned: input.isPinned,
      isPasswordProtected: input.isPasswordProtected,
      password: input.password,
      passwordHint: input.passwordHint,
      expiresAt: input.expiresAt ? input.expiresAt.toISOString() : null,
    }),
  });
  return data.savedProfiles ?? [];
}

export interface BulkLinksInput {
  originalUrl: string;
  count: number;
  slugPrefix?: string;
  titlePrefix?: string;
  isPasswordProtected: boolean;
  password: string;
  passwordHint: string;
  expiresAt: Date | null;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  autoUtmContent?: boolean;
}

export async function createBulkShortLinks(
  input: BulkLinksInput
): Promise<{ links: ShortLink[]; count: number; batchId: string; batchLabel: string }> {
  const data = await apiJson<{
    links: ShortLink[];
    count: number;
    batchId?: string;
    batchLabel?: string;
  }>('/api/links/bulk', {
    method: 'POST',
    body: JSON.stringify({
      originalUrl: input.originalUrl,
      count: input.count,
      slugPrefix: input.slugPrefix ?? '',
      titlePrefix: input.titlePrefix ?? '',
      isPasswordProtected: input.isPasswordProtected,
      password: input.password,
      passwordHint: input.passwordHint,
      expiresAt: input.expiresAt ? input.expiresAt.toISOString() : null,
      utmSource: input.utmSource ?? '',
      utmMedium: input.utmMedium ?? '',
      utmCampaign: input.utmCampaign ?? '',
      utmTerm: input.utmTerm ?? '',
      utmContent: input.utmContent ?? '',
      autoUtmContent: Boolean(input.autoUtmContent),
    }),
  });
  return {
    links: data.links ?? [],
    count: Number(data.count ?? data.links?.length ?? 0),
    batchId: data.batchId ?? '',
    batchLabel: data.batchLabel ?? '',
  };
}

export interface BatchBreakdownItem {
  label: string;
  count: number;
}

export interface BatchReportData {
  batch: {
    batchId: string;
    batchLabel: string;
    originalUrl: string;
    linkCount: number;
    totalClicks: number;
    clickedLinksCount: number;
    isPasswordProtected: boolean;
    expiresAt: string | null;
    createdAt: string | null;
    utmSource: string;
    utmMedium: string;
    utmCampaign: string;
  };
  links: ShortLink[];
  clickCounts: Record<string, number>;
  timeline: { dayKey: string; count: number }[];
  devices: BatchBreakdownItem[];
  browsers: BatchBreakdownItem[];
  os: BatchBreakdownItem[];
  referrers: BatchBreakdownItem[];
}

export async function fetchBatchReport(batchId: string): Promise<BatchReportData> {
  return apiJson<BatchReportData>(`/api/batches/${encodeURIComponent(batchId)}`);
}

export async function deleteBatch(batchId: string): Promise<{ ok: boolean; deletedCount: number }> {
  return apiJson<{ ok: boolean; deletedCount: number }>(
    `/api/batches/${encodeURIComponent(batchId)}`,
    { method: 'DELETE' }
  );
}

export async function saveLinkUtms(
  slug: string,
  _originalUrl: string,
  profiles: UtmProfileInput[]
): Promise<UtmProfileInput[]> {
  void _originalUrl;
  const data = await apiJson<{ savedProfiles: UtmProfileInput[] }>(
    `/api/links/${encodeURIComponent(slug)}/utms`,
    {
      method: 'PUT',
      body: JSON.stringify({ profiles }),
    }
  );
  return data.savedProfiles ?? [];
}

export async function updateShortLink(
  existing: ShortLink,
  input: Omit<LinkFormInput, 'slug'>
): Promise<void> {
  await apiJson<{ link: ShortLink }>(`/api/links/${encodeURIComponent(existing.slug)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      title: input.title,
      originalUrl: input.originalUrl,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      utmTerm: input.utmTerm,
      utmContent: input.utmContent,
      ...(input.utmProfiles !== undefined ? { utmProfiles: input.utmProfiles } : {}),
      isPinned: input.isPinned,
      isPasswordProtected: input.isPasswordProtected,
      password: input.password,
      passwordHint: input.passwordHint,
      expiresAt: input.expiresAt ? input.expiresAt.toISOString() : null,
    }),
  });
}

export async function togglePinLink(slug: string, isPinned: boolean): Promise<void> {
  await apiJson<{ link: ShortLink }>(`/api/links/${encodeURIComponent(slug)}`, {
    method: 'PATCH',
    body: JSON.stringify({ isPinned }),
  });
}

export async function deleteShortLink(link: ShortLink): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/links/${encodeURIComponent(link.slug)}`, {
    method: 'DELETE',
  });
}

export async function unlockProtectedLink(slug: string, password: string): Promise<string | null> {
  const res = await fetch(`/api/public/${encodeURIComponent(slug)}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (res.status === 401) return null;
  const data = (await res.json().catch(() => null)) as { targetUrl?: string | null; error?: string } | null;
  if (!res.ok) {
    throw new ApiError(data?.error || 'خطا در بررسی رمز.', res.status);
  }
  return data?.targetUrl ?? null;
}

export async function recordClickEvent(
  slug: string,
  options?: { targetUrl?: string; isTest?: boolean }
): Promise<void> {
  await fetch(`/api/links/${encodeURIComponent(slug)}/clicks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetUrl: options?.targetUrl ?? '',
      isTest: Boolean(options?.isTest),
    }),
  });
}

export async function fetchAdminOverview(): Promise<{
  users: UserProfile[];
  links: ShortLink[];
  clickCounts: Record<string, number>;
}> {
  return apiJson('/api/admin/overview');
}

export async function fetchAllUsersAdmin(): Promise<UserProfile[]> {
  const data = await fetchAdminOverview();
  return data.users ?? [];
}

export async function fetchAllLinksAdmin(): Promise<ShortLink[]> {
  const data = await fetchAdminOverview();
  return data.links ?? [];
}

export async function setUserBlockedAdmin(uid: string, isBlocked: boolean): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(uid)}`, {
    method: 'PATCH',
    body: JSON.stringify({ isBlocked }),
  });
}

export async function expireLinkAdmin(slug: string): Promise<string> {
  const data = await apiJson<{ ok: boolean; expiresAt: string }>(
    `/api/admin/links/${encodeURIComponent(slug)}/expire`,
    { method: 'POST' }
  );
  return data.expiresAt;
}

export async function resetUserPasswordAdmin(uid: string, newPassword: string): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(uid)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
  });
}
