import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, hashPassword, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema, isPgUniqueViolation } from '@/lib/db';
import {
  FIELD_LIMITS,
  buildFinalUrlWithUtm,
  normalizeAndValidateUrl,
  validateSlug,
} from '@/lib/link-utils';
import { mapLinkRow, normalizeUtmProfilesServer, syncUtmsPg } from '@/lib/pg-repo';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';
import { purgeExpiredLinksMaybe } from '@/lib/cleanup';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'برای مشاهده لینک‌ها وارد حساب شوید.' }, { status: 401 });
    }
    const sql = await ensureSchema();
    await purgeExpiredLinksMaybe(sql);
    const rows = await sql`
      SELECT *
      FROM links
      WHERE owner_id = ${user.uid}
      ORDER BY created_at DESC
      LIMIT 1000
    `;
    const countRows = await sql`
      SELECT c.slug, COUNT(*)::int AS cnt
      FROM clicks c
      INNER JOIN links l ON l.slug = c.slug
      WHERE l.owner_id = ${user.uid}
      GROUP BY c.slug
    `;
    const clickCounts: Record<string, number> = {};
    for (const r of countRows) {
      const row = r as Record<string, unknown>;
      clickCounts[String(row.slug)] = Number(row.cnt ?? 0);
    }
    return NextResponse.json({
      links: rows.map((r) => mapLinkRow(r as Record<string, unknown>)),
      clickCounts,
    });
  } catch (error) {
    return handleApiError(error, 'دریافت لینک‌ها انجام نشد.');
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`create-link:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد درخواست‌های شما زیاد است. لطفاً کمی بعد دوباره تلاش کنید.' },
      { status: 429 }
    );
  }

  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'برای ساخت لینک کوتاه وارد حساب شوید.' }, { status: 401 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    const slugError = validateSlug(slug);
    if (slugError) {
      return NextResponse.json({ error: slugError }, { status: 400 });
    }

    const rawUrl = typeof body.originalUrl === 'string' ? body.originalUrl : '';
    const { url: originalUrl, error: urlError } = normalizeAndValidateUrl(rawUrl);
    if (urlError || !originalUrl) {
      return NextResponse.json({ error: urlError || 'آدرس مقصد معتبر نیست.' }, { status: 400 });
    }

    const title =
      typeof body.title === 'string' ? body.title.trim().slice(0, FIELD_LIMITS.titleMax) : '';
    const isPinned = Boolean(body.isPinned);
    const isPasswordProtected = Boolean(body.isPasswordProtected);
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const passwordHint =
      typeof body.passwordHint === 'string'
        ? body.passwordHint.trim().slice(0, FIELD_LIMITS.passwordHintMax)
        : '';

    if (isPasswordProtected && (rawPassword.length < 4 || rawPassword.length > 128)) {
      return NextResponse.json({ error: 'رمز عبور باید بین ۴ تا ۱۲۸ کاراکتر باشد.' }, { status: 400 });
    }

    let expiresAtIso: string | null = null;
    if (typeof body.expiresAt === 'string' && body.expiresAt.trim()) {
      const parsedDate = new Date(body.expiresAt);
      if (!Number.isNaN(parsedDate.getTime())) {
        expiresAtIso = parsedDate.toISOString();
      }
    }

    const cleanProfiles = normalizeUtmProfilesServer(body.utmProfiles);
    const fallbackUtm = {
      utmSource:
        typeof body.utmSource === 'string'
          ? body.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax)
          : '',
      utmMedium:
        typeof body.utmMedium === 'string'
          ? body.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax)
          : '',
      utmCampaign:
        typeof body.utmCampaign === 'string'
          ? body.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax)
          : '',
      utmTerm:
        typeof body.utmTerm === 'string'
          ? body.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax)
          : '',
      utmContent:
        typeof body.utmContent === 'string'
          ? body.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax)
          : '',
    };

    const primaryUtm = cleanProfiles[0] ?? fallbackUtm;
    const finalUrl = buildFinalUrlWithUtm(originalUrl, primaryUtm);
    const passwordHash = isPasswordProtected ? hashPassword(rawPassword) : null;

    const sql = await ensureSchema();
    const inserted = await sql`
      INSERT INTO links (
        slug, owner_id, title, original_url, final_url,
        utm_source, utm_medium, utm_campaign, utm_term, utm_content,
        utm_count, is_pinned, is_password_protected, password_hash, password_hint, expires_at
      )
      VALUES (
        ${slug}, ${user.uid}, ${title}, ${originalUrl}, ${finalUrl},
        ${primaryUtm.utmSource}, ${primaryUtm.utmMedium}, ${primaryUtm.utmCampaign},
        ${primaryUtm.utmTerm}, ${primaryUtm.utmContent},
        ${cleanProfiles.length}, ${isPinned}, ${isPasswordProtected}, ${passwordHash},
        ${isPasswordProtected ? passwordHint : ''}, ${expiresAtIso}
      )
      RETURNING *
    `;

    if (cleanProfiles.length > 0) {
      await syncUtmsPg(slug, originalUrl, cleanProfiles);
    }

    return NextResponse.json(
      {
        link: mapLinkRow(inserted[0] as Record<string, unknown>),
        savedProfiles: cleanProfiles,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      return NextResponse.json({ error: 'این آدرس کوتاه قبلاً ساخته شده است.' }, { status: 409 });
    }
    return handleApiError(error, 'ساخت لینک کوتاه انجام نشد.');
  }
}
