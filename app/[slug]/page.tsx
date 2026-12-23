import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { waitUntil } from '@vercel/functions';
import { RedirectGate } from '@/components/redirect-gate';
import { isDbConfigured } from '@/lib/db';
import { getPublicLinkPg, getPublicUtmPg, recordClickPg } from '@/lib/pg-repo';
import { SLUG_REGEX, UTM_ID_REGEX, isSafeHttpUrl } from '@/lib/link-utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'لینک کوتاه',
  description: 'این لینک کوتاه توسط q4r.ir مدیریت می‌شود.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ShortLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ u?: string | string[] }>;
}) {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const rawU = resolvedSearch?.u;
  const utmParam = Array.isArray(rawU) ? rawU[0] : rawU;
  const validUtmId = utmParam && UTM_ID_REGEX.test(utmParam) ? utmParam : '';

  if (!SLUG_REGEX.test(slug)) {
    return <RedirectGate slug={slug} utmId={validUtmId} initialState="not_found" />;
  }

  if (!isDbConfigured()) {
    return <RedirectGate slug={slug} utmId={validUtmId} initialState="not_found" />;
  }

  let publicDoc = null;
  let publicUtm = null;
  try {
    [publicDoc, publicUtm] = await Promise.all([
      getPublicLinkPg(slug),
      validUtmId ? getPublicUtmPg(slug, validUtmId) : Promise.resolve(null),
    ]);
  } catch {
    return <RedirectGate slug={slug} utmId={validUtmId} />;
  }

  if (!publicDoc) {
    return <RedirectGate slug={slug} utmId={validUtmId} initialState="not_found" />;
  }

  if (publicDoc.isExpired && publicDoc.expiresAt) {
    return (
      <RedirectGate
        slug={slug}
        utmId={validUtmId}
        initialState="expired"
        initialExpiresAtIso={
          typeof publicDoc.expiresAt === 'string'
            ? publicDoc.expiresAt
            : publicDoc.expiresAt.toISOString()
        }
      />
    );
  }

  // Password-protected links never leak destination URLs from the server
  if (publicDoc.isPasswordProtected) {
    return <RedirectGate slug={slug} utmId={validUtmId} />;
  }

  const resolvedTarget =
    publicUtm && publicUtm.targetUrl && isSafeHttpUrl(publicUtm.targetUrl)
      ? publicUtm.targetUrl
      : publicDoc.targetUrl;

  if (!isSafeHttpUrl(resolvedTarget)) {
    return <RedirectGate slug={slug} utmId={validUtmId} initialState="not_found" />;
  }

  // Schedule non-blocking analytics write so the HTTP 307 redirect returns immediately
  const reqHeaders = await headers();
  const userAgent = reqHeaders.get('user-agent') || '';
  const referer = reqHeaders.get('referer') || '';

  try {
    waitUntil(
      recordClickPg(slug, {
        userAgent,
        referer,
        targetUrl: resolvedTarget,
        isTest: false,
      }).catch(() => {
        // Never affect visitor redirect if analytics write fails
      })
    );
  } catch {
    void recordClickPg(slug, {
      userAgent,
      referer,
      targetUrl: resolvedTarget,
      isTest: false,
    }).catch(() => {});
  }

  redirect(resolvedTarget);
}
