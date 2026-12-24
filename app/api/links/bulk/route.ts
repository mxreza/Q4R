import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, hashPassword, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import {
  FIELD_LIMITS,
  buildFinalUrlWithUtm,
  normalizeAndValidateUrl,
  sanitizeSlugInput,
  validateSlug,
} from '@/lib/link-utils';
import { mapLinkRow } from '@/lib/pg-repo';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';

const MAX_BULK_COUNT = 200;
const MIN_BULK_COUNT = 2;
const SLUG_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cryptoRandomSlug(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

function makeCandidateSlug(prefix: string): string {
  if (!prefix) {
    return cryptoRandomSlug(6);
  }
  const suffix = cryptoRandomSlug(5);
  const sep = prefix.endsWith('-') || prefix.endsWith('_') ? '' : '-';
  return `${prefix}${sep}${suffix}`.slice(0, FIELD_LIMITS.slugMax);
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`create-bulk-links:${ip}`, 6, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد درخواست‌های ساخت گروهی زیاد است. لطفاً کمی بعد دوباره تلاش کنید.' },
      { status: 429 }
    );
  }

  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'برای ساخت گروهی لینک کوتاه وارد حساب شوید.' }, { status: 401 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    const rawUrl = typeof body.originalUrl === 'string' ? body.originalUrl : '';
    const { url: originalUrl, error: urlError } = normalizeAndValidateUrl(rawUrl);
    if (urlError || !originalUrl) {
      return NextResponse.json({ error: urlError || 'آدرس مقصد معتبر نیست.' }, { status: 400 });
    }

    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.floor(rawCount) : 0;
    if (count < MIN_BULK_COUNT || count > MAX_BULK_COUNT) {
      return NextResponse.json(
        { error: `تعداد لینک باید بین ${MIN_BULK_COUNT} تا ${MAX_BULK_COUNT} عدد باشد.` },
        { status: 400 }
      );
    }

    const rawPrefix = typeof body.slugPrefix === 'string' ? sanitizeSlugInput(body.slugPrefix) : '';
    const slugPrefix = rawPrefix.slice(0, 16);
    if (slugPrefix && !/^[a-zA-Z0-9_-]+$/.test(slugPrefix)) {
      return NextResponse.json(
        { error: 'پیشوند شناسه فقط می‌تواند شامل حروف انگلیسی، عدد، خط تیره و زیرخط باشد.' },
        { status: 400 }
      );
    }

    const titlePrefix =
      typeof body.titlePrefix === 'string'
        ? body.titlePrefix.trim().slice(0, Math.max(10, FIELD_LIMITS.titleMax - 10))
        : '';

    const isPasswordProtected = Boolean(body.isPasswordProtected);
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const passwordHint =
      typeof body.passwordHint === 'string'
        ? body.passwordHint.trim().slice(0, FIELD_LIMITS.passwordHintMax)
        : '';

    if (isPasswordProtected && (rawPassword.length < 4 || rawPassword.length > 128)) {
      return NextResponse.json(
        { error: 'رمز عبور باید بین ۴ تا ۱۲۸ کاراکتر باشد.' },
        { status: 400 }
      );
    }

    let expiresAtIso: string | null = null;
    if (typeof body.expiresAt === 'string' && body.expiresAt.trim()) {
      const parsedDate = new Date(body.expiresAt);
      if (!Number.isNaN(parsedDate.getTime())) {
        expiresAtIso = parsedDate.toISOString();
      }
    }

    const utmSource =
      typeof body.utmSource === 'string'
        ? body.utmSource.trim().slice(0, FIELD_LIMITS.utmSourceMax)
        : '';
    const utmMedium =
      typeof body.utmMedium === 'string'
        ? body.utmMedium.trim().slice(0, FIELD_LIMITS.utmMediumMax)
        : '';
    const utmCampaign =
      typeof body.utmCampaign === 'string'
        ? body.utmCampaign.trim().slice(0, FIELD_LIMITS.utmCampaignMax)
        : '';
    const utmTerm =
      typeof body.utmTerm === 'string'
        ? body.utmTerm.trim().slice(0, FIELD_LIMITS.utmTermMax)
        : '';
    const utmContentBase =
      typeof body.utmContent === 'string'
        ? body.utmContent.trim().slice(0, FIELD_LIMITS.utmContentMax - 8)
        : '';
    const autoUtmContent = Boolean(body.autoUtmContent);

    // Hash password once per batch to avoid expensive repeated scrypt work
    const passwordHash = isPasswordProtected ? hashPassword(rawPassword) : null;
    const batchId = crypto.randomBytes(6).toString('hex');
    const batchLabel = (titlePrefix || slugPrefix || '').trim().slice(0, FIELD_LIMITS.titleMax);
    const sql = await ensureSchema();

    const createdRows: Record<string, unknown>[] = [];
    const seenSlugs = new Set<string>();
    const maxAttempts = 5;

    for (let attempt = 0; attempt < maxAttempts && createdRows.length < count; attempt++) {
      const remaining = count - createdRows.length;
      const batchSlugs: string[] = [];
      const batchTitles: string[] = [];
      const batchFinalUrls: string[] = [];
      const batchUtmContents: string[] = [];

      let guard = 0;
      while (batchSlugs.length < remaining && guard < remaining * 10) {
        guard++;
        const candidate = makeCandidateSlug(slugPrefix);
        if (seenSlugs.has(candidate)) continue;
        if (validateSlug(candidate) !== null) continue;
        seenSlugs.add(candidate);

        const seqIndex = createdRows.length + batchSlugs.length + 1;
        const itemTitle = titlePrefix
          ? `${titlePrefix} #${seqIndex}`.slice(0, FIELD_LIMITS.titleMax)
          : '';
        const itemUtmContent = autoUtmContent
          ? `${utmContentBase || 'link'}-${seqIndex}`.slice(0, FIELD_LIMITS.utmContentMax)
          : utmContentBase;
        const itemFinalUrl = buildFinalUrlWithUtm(originalUrl, {
          utmSource,
          utmMedium,
          utmCampaign,
          utmTerm,
          utmContent: itemUtmContent,
        });

        batchSlugs.push(candidate);
        batchTitles.push(itemTitle);
        batchFinalUrls.push(itemFinalUrl);
        batchUtmContents.push(itemUtmContent);
      }

      if (batchSlugs.length === 0) break;

      const inserted = await sql`
        INSERT INTO links (
          slug, owner_id, title, original_url, final_url,
          utm_source, utm_medium, utm_campaign, utm_term, utm_content,
          utm_count, is_pinned, is_password_protected, password_hash, password_hint, expires_at,
          batch_id, batch_label
        )
        SELECT
          s.slug,
          ${user.uid},
          s.title,
          ${originalUrl},
          s.final_url,
          ${utmSource},
          ${utmMedium},
          ${utmCampaign},
          ${utmTerm},
          s.utm_content,
          0,
          FALSE,
          ${isPasswordProtected},
          ${passwordHash},
          ${isPasswordProtected ? passwordHint : ''},
          ${expiresAtIso}::timestamptz,
          ${batchId},
          ${batchLabel}
        FROM UNNEST(
          ${batchSlugs}::text[],
          ${batchTitles}::text[],
          ${batchFinalUrls}::text[],
          ${batchUtmContents}::text[]
        ) AS s(slug, title, final_url, utm_content)
        ON CONFLICT (slug) DO NOTHING
        RETURNING *
      `;

      for (const row of inserted) {
        createdRows.push(row as Record<string, unknown>);
      }
    }

    if (createdRows.length === 0) {
      return NextResponse.json(
        { error: 'امکان تولید شناسه‌های یکتا فراهم نشد. لطفاً دوباره تلاش کنید.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        links: createdRows.map((row) => mapLinkRow(row)),
        count: createdRows.length,
        batchId,
        batchLabel,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, 'ساخت گروهی لینک‌ها انجام نشد.');
  }
}
