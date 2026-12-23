import { NextRequest, NextResponse } from 'next/server';
import {
  hashPassword,
  hashSessionToken,
  isSameOriginRequest,
} from '@/lib/auth-server';
import { ensureSchema, isDbConfigured } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`auth-reset:${ip}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد تلاش‌ها زیاد است. لطفاً کمی صبر کنید.' },
      { status: 429 }
    );
  }

  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: 'دیتابیس هنوز روی سرور متصل نشده است.' },
      { status: 503 }
    );
  }

  let body: { token?: unknown; newPassword?: unknown } = {};
  try {
    body = (await req.json()) as { token?: unknown; newPassword?: unknown };
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (token.length < 32 || token.length > 200) {
    return NextResponse.json(
      { error: 'لینک بازیابی نامعتبر یا منقضی شده است.' },
      { status: 400 }
    );
  }

  if (newPassword.length < 6 || newPassword.length > 128) {
    return NextResponse.json(
      { error: 'رمز عبور جدید باید بین ۶ تا ۱۲۸ کاراکتر باشد.' },
      { status: 400 }
    );
  }

  try {
    const sql = await ensureSchema();
    const tokenHash = hashSessionToken(token);

    // Atomically consume single-use token only if unexpired
    const consumedRows = await sql`
      DELETE FROM password_resets
      WHERE token_hash = ${tokenHash}
        AND expires_at > NOW()
      RETURNING user_id
    `;

    if (consumedRows.length === 0) {
      return NextResponse.json(
        { error: 'لینک بازیابی نامعتبر یا منقضی شده است.' },
        { status: 400 }
      );
    }

    const userId = String((consumedRows[0] as { user_id: string }).user_id);
    const userRows = await sql`
      SELECT id, is_blocked
      FROM users
      WHERE id = ${userId}
      LIMIT 1
    `;
    if (userRows.length === 0) {
      return NextResponse.json(
        { error: 'حساب کاربری پیدا نشد.' },
        { status: 404 }
      );
    }
    if ((userRows[0] as { is_blocked: boolean }).is_blocked) {
      return NextResponse.json(
        { error: 'حساب کاربری شما توسط مدیریت مسدود شده است.' },
        { status: 403 }
      );
    }

    const passwordHash = hashPassword(newPassword);
    await sql`
      UPDATE users
      SET password_hash = ${passwordHash}, updated_at = NOW()
      WHERE id = ${userId}
    `;

    // Invalidate all remaining reset tokens and all active sessions for security
    await sql`DELETE FROM password_resets WHERE user_id = ${userId}`;
    await sql`DELETE FROM sessions WHERE user_id = ${userId}`;

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, 'تغییر رمز عبور انجام نشد. لطفاً دوباره تلاش کنید.');
  }
}
