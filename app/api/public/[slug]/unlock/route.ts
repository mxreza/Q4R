import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { SLUG_REGEX, isSafeHttpUrl } from '@/lib/link-utils';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const ip = getClientIp(req.headers);
  const { slug } = await context.params;
  const limit = checkRateLimit(`unlock:${ip}:${slug}`, 12, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد تلاش‌های اشتباه زیاد است. لطفاً کمی صبر کنید.' },
      { status: 429 }
    );
  }

  if (!SLUG_REGEX.test(slug)) {
    return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
  }

  const body = (await req.json().catch(() => null)) as { password?: unknown } | null;
  const password = typeof body?.password === 'string' ? body.password.trim() : '';
  if (!password) {
    return NextResponse.json({ error: 'رمز عبور را وارد کنید.' }, { status: 400 });
  }

  try {
    const sql = await ensureSchema();
    const rows = await sql`
      SELECT final_url, is_password_protected, password_hash, expires_at
      FROM links
      WHERE slug = ${slug}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: 'لینک پیدا نشد.' }, { status: 404 });
    }

    const row = rows[0] as {
      final_url: string;
      is_password_protected: boolean;
      password_hash: string | null;
      expires_at: string | Date | null;
    };

    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
      return NextResponse.json({ error: 'این لینک منقضی شده است.' }, { status: 410 });
    }

    if (row.is_password_protected && !verifyPassword(password, row.password_hash)) {
      return NextResponse.json({ targetUrl: null, error: 'رمز عبور اشتباه است.' }, { status: 401 });
    }

    if (!isSafeHttpUrl(row.final_url)) {
      return NextResponse.json({ error: 'مقصد لینک معتبر نیست.' }, { status: 400 });
    }

    return NextResponse.json({ targetUrl: row.final_url });
  } catch (error) {
    return handleApiError(error, 'بررسی رمز عبور انجام نشد.');
  }
}
