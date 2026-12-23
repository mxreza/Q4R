import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, hashPassword, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import {
  FIELD_LIMITS,
  SLUG_REGEX,
  buildFinalUrlWithUtm,
  normalizeAndValidateUrl,
} from '@/lib/link-utils';
import { mapLinkRow, normalizeUtmProfilesServer, syncUtmsPg } from '@/lib/pg-repo';
import { handleApiError } from '@/lib/api-response';

export async function PATCH(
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
    const existingRows = await sql`SELECT * FROM links WHERE slug = ${slug} LIMIT 1`;
    if (existingRows.length === 0) {
      return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
    }
    const existing = existingRows[0] as Record<string, unknown>;
    if (existing.owner_id !== user.uid && user.role !== 'admin') {
      return NextResponse.json({ error: 'اجازه ویرایش این لینک را ندارید.' }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    // Fast toggle pin update
    if (Object.keys(body).length === 1 && 'isPinned' in body) {
      const updated = await sql`
        UPDATE links
        SET is_pinned = ${Boolean(body.isPinned)}, updated_at = NOW()
        WHERE slug = ${slug}
        RETURNING *
      `;
      return NextResponse.json({ link: mapLinkRow(updated[0] as Record<string, unknown>) });
    }

    const rawUrl =
      typeof body.originalUrl === 'string'
        ? body.originalUrl
        : String(existing.original_url ?? '');
    const { url: originalUrl, error: urlError } = normalizeAndValidateUrl(rawUrl);
    if (urlError || !originalUrl) {
      return NextResponse.json({ error: urlError || 'آدرس مقصد معتبر نیست.' }, { status: 400 });
    }

    const title =
      typeof body.title === 'string'
        ? body.title.trim().slice(0, FIELD_LIMITS.titleMax)
        : String(existing.title ?? '');
    const isPinned =
      'isPinned' in body ? Boolean(body.isPinned) : Boolean(existing.is_pinned);
    const isPasswordProtected =
      'isPasswordProtected' in body
        ? Boolean(body.isPasswordProtected)
        : Boolean(existing.is_password_protected);
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const passwordHint =
      typeof body.passwordHint === 'string'
        ? body.passwordHint.trim().slice(0, FIELD_LIMITS.passwordHintMax)
        : String(existing.password_hint ?? '');

    let nextPasswordHash: string | null =
      typeof existing.password_hash === 'string' ? existing.password_hash : null;
    if (!isPasswordProtected) {
      nextPasswordHash = null;
    } else if (rawPassword.length > 0) {
      if (rawPassword.length < 4 || rawPassword.length > 128) {
        return NextResponse.json(
          { error: 'رمز عبور باید بین ۴ تا ۱۲۸ کاراکتر باشد.' },
          { status: 400 }
        );
      }
      nextPasswordHash = hashPassword(rawPassword);
    } else if (!nextPasswordHash) {
      return NextResponse.json(
        { error: 'برای لینک رمزدار، رمز عبور را وارد کنید.' },
        { status: 400 }
      );
    }

    let expiresAtIso: string | null = existing.expires_at
      ? new Date(String(existing.expires_at)).toISOString()
      : null;
    if ('expiresAt' in body) {
      if (body.expiresAt === null || body.expiresAt === '') {
        expiresAtIso = null;
      } else if (typeof body.expiresAt === 'string') {
        const d = new Date(body.expiresAt);
        expiresAtIso = Number.isNaN(d.getTime()) ? null : d.toISOString();
      }
    }

    let utmCount = Number(existing.utm_count ?? 0);
    let primaryUtm = {
      utmSource:
        typeof body.utmSource === 'string'
          ? body.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax)
          : String(existing.utm_source ?? ''),
      utmMedium:
        typeof body.utmMedium === 'string'
          ? body.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax)
          : String(existing.utm_medium ?? ''),
      utmCampaign:
        typeof body.utmCampaign === 'string'
          ? body.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax)
          : String(existing.utm_campaign ?? ''),
      utmTerm:
        typeof body.utmTerm === 'string'
          ? body.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax)
          : String(existing.utm_term ?? ''),
      utmContent:
        typeof body.utmContent === 'string'
          ? body.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax)
          : String(existing.utm_content ?? ''),
    };

    if ('utmProfiles' in body && body.utmProfiles !== undefined) {
      const cleanProfiles = normalizeUtmProfilesServer(body.utmProfiles);
      await syncUtmsPg(slug, originalUrl, cleanProfiles);
      utmCount = cleanProfiles.length;
      if (cleanProfiles[0]) {
        primaryUtm = cleanProfiles[0];
      } else {
        primaryUtm = {
          utmSource: '',
          utmMedium: '',
          utmCampaign: '',
          utmTerm: '',
          utmContent: '',
        };
      }
    }

    const finalUrl = buildFinalUrlWithUtm(originalUrl, primaryUtm);

    const updated = await sql`
      UPDATE links
      SET
        title = ${title},
        original_url = ${originalUrl},
        final_url = ${finalUrl},
        utm_source = ${primaryUtm.utmSource},
        utm_medium = ${primaryUtm.utmMedium},
        utm_campaign = ${primaryUtm.utmCampaign},
        utm_term = ${primaryUtm.utmTerm},
        utm_content = ${primaryUtm.utmContent},
        utm_count = ${utmCount},
        is_pinned = ${isPinned},
        is_password_protected = ${isPasswordProtected},
        password_hash = ${nextPasswordHash},
        password_hint = ${isPasswordProtected ? passwordHint : ''},
        expires_at = ${expiresAtIso},
        updated_at = NOW()
      WHERE slug = ${slug}
      RETURNING *
    `;

    return NextResponse.json({ link: mapLinkRow(updated[0] as Record<string, unknown>) });
  } catch (error) {
    return handleApiError(error, 'ویرایش لینک انجام نشد.');
  }
}

export async function DELETE(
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
    const rows = await sql`SELECT owner_id FROM links WHERE slug = ${slug} LIMIT 1`;
    if (rows.length === 0) {
      return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
    }
    if ((rows[0] as { owner_id: string }).owner_id !== user.uid && user.role !== 'admin') {
      return NextResponse.json({ error: 'اجازه حذف این لینک را ندارید.' }, { status: 403 });
    }

    await sql`DELETE FROM links WHERE slug = ${slug}`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, 'حذف لینک انجام نشد.');
  }
}
