import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { SLUG_REGEX } from '@/lib/link-utils';
import { mapClickRow, recordClickPg } from '@/lib/pg-repo';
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

    const countOnly = req.nextUrl.searchParams.get('countOnly') === '1';
    if (countOnly) {
      const countRows = await sql`SELECT COUNT(*)::int AS cnt FROM clicks WHERE slug = ${slug}`;
      return NextResponse.json({ count: Number((countRows[0] as { cnt?: number })?.cnt ?? 0) });
    }

    const rawLimit = Number(req.nextUrl.searchParams.get('limit') || '250');
    const maxRows = Number.isFinite(rawLimit) ? Math.min(500, Math.max(1, Math.floor(rawLimit))) : 250;

    const rows = await sql`
      SELECT *
      FROM clicks
      WHERE slug = ${slug}
      ORDER BY created_at DESC
      LIMIT ${maxRows}
    `;

    return NextResponse.json({
      clicks: rows.map((r) => mapClickRow(r as Record<string, unknown>)),
    });
  } catch (error) {
    return handleApiError(error, 'دریافت آمار کلیک‌ها انجام نشد.');
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    if (!SLUG_REGEX.test(slug)) {
      return NextResponse.json({ error: 'شناسه لینک معتبر نیست.' }, { status: 400 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      targetUrl?: unknown;
      isTest?: unknown;
    };

    const userAgent = req.headers.get('user-agent') || '';
    const referer = req.headers.get('referer') || '';
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl : '';
    const isTest = Boolean(body.isTest);

    await recordClickPg(slug, {
      userAgent,
      referer,
      targetUrl,
      isTest,
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error, 'ثبت کلیک انجام نشد.');
  }
}
