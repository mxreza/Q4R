import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { SLUG_REGEX, buildFinalUrlWithUtm } from '@/lib/link-utils';
import { mapUtmRow, normalizeUtmProfilesServer, syncUtmsPg } from '@/lib/pg-repo';
import { handleApiError } from '@/lib/api-response';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'لطفاً ابتدا وارد حساب شوید.' }, { status: 401 });
    }

    const { slug } = await context.params;
    if (!SLUG_REGEX.test(slug)) {
      return NextResponse.json({ error: 'شناسه لینک معتبر نیست.' }, { status: 400 });
    }

    const sql = await ensureSchema();
    const linkRows = await sql`SELECT owner_id FROM links WHERE slug = ${slug} LIMIT 1`;
    if (linkRows.length === 0) {
      return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
    }
    if ((linkRows[0] as { owner_id: string }).owner_id !== user.uid && user.role !== 'admin') {
      return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 });
    }

    const rows = await sql`
      SELECT *
      FROM link_utms
      WHERE slug = ${slug}
      ORDER BY created_at ASC
    `;

    return NextResponse.json({
      utms: rows.map((r) => mapUtmRow(r as Record<string, unknown>)),
    });
  } catch (error) {
    return handleApiError(error, 'دریافت پروفایل‌های UTM انجام نشد.');
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'لطفاً ابتدا وارد حساب شوید.' }, { status: 401 });
    }

    const { slug } = await context.params;
    if (!SLUG_REGEX.test(slug)) {
      return NextResponse.json({ error: 'شناسه لینک معتبر نیست.' }, { status: 400 });
    }

    const sql = await ensureSchema();
    const linkRows = await sql`
      SELECT owner_id, original_url
      FROM links
      WHERE slug = ${slug}
      LIMIT 1
    `;
    if (linkRows.length === 0) {
      return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
    }
    const linkRow = linkRows[0] as { owner_id: string; original_url: string };
    if (linkRow.owner_id !== user.uid && user.role !== 'admin') {
      return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as { profiles?: unknown } | null;
    const cleanProfiles = normalizeUtmProfilesServer(body?.profiles);
    const savedUtms = await syncUtmsPg(slug, linkRow.original_url, cleanProfiles);
    const primary = cleanProfiles[0] ?? {
      utmSource: '',
      utmMedium: '',
      utmCampaign: '',
      utmTerm: '',
      utmContent: '',
    };
    const finalUrl = buildFinalUrlWithUtm(linkRow.original_url, primary);

    await sql`
      UPDATE links
      SET
        utm_source = ${primary.utmSource},
        utm_medium = ${primary.utmMedium},
        utm_campaign = ${primary.utmCampaign},
        utm_term = ${primary.utmTerm},
        utm_content = ${primary.utmContent},
        utm_count = ${cleanProfiles.length},
        final_url = ${finalUrl},
        updated_at = NOW()
      WHERE slug = ${slug}
    `;

    return NextResponse.json({
      utms: savedUtms,
      savedProfiles: cleanProfiles,
    });
  } catch (error) {
    return handleApiError(error, 'ذخیره پروفایل‌های UTM انجام نشد.');
  }
}
