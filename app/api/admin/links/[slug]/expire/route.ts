import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { SLUG_REGEX } from '@/lib/link-utils';
import { handleApiError } from '@/lib/api-response';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'لطفاً وارد حساب شوید.' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return NextResponse.json({ error: 'دسترسی مدیریت ندارید.' }, { status: 403 });
    }

    const { slug } = await context.params;
    if (!SLUG_REGEX.test(slug)) {
      return NextResponse.json({ error: 'شناسه لینک معتبر نیست.' }, { status: 400 });
    }

    const expiredIso = new Date(Date.now() - 1000).toISOString();
    const sql = await ensureSchema();
    const rows = await sql`
      UPDATE links
      SET expires_at = ${expiredIso}, updated_at = NOW()
      WHERE slug = ${slug}
      RETURNING expires_at
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, expiresAt: expiredIso });
  } catch (error) {
    return handleApiError(error, 'غیرفعال‌سازی لینک انجام نشد.');
  }
}
