import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSession,
  isAdminRole,
  isSameOriginRequest,
  isValidEmail,
  normalizeEmail,
  verifyPassword,
} from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`auth-login:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد تلاش‌های ورود زیاد است. لطفاً کمی صبر کنید.' },
      { status: 429 }
    );
  }

  let body: { email?: unknown; password?: unknown } = {};
  try {
    body = (await req.json()) as { email?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidEmail(email) || !password) {
    return NextResponse.json({ error: 'ایمیل و رمز عبور را وارد کنید.' }, { status: 400 });
  }

  try {
    const sql = await ensureSchema();
    const rows = await sql`
      SELECT id, email, password_hash, display_name, role, is_blocked
      FROM users
      WHERE email = ${email}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return NextResponse.json({ error: 'ایمیل یا رمز عبور اشتباه است.' }, { status: 401 });
    }

    const row = rows[0] as {
      id: string;
      email: string;
      password_hash: string;
      display_name: string;
      role: string;
      is_blocked: boolean;
    };

    if (!verifyPassword(password, row.password_hash)) {
      return NextResponse.json({ error: 'ایمیل یا رمز عبور اشتباه است.' }, { status: 401 });
    }

    if (row.is_blocked) {
      return NextResponse.json(
        { error: 'حساب کاربری شما توسط مدیریت مسدود شده است.' },
        { status: 403 }
      );
    }

    await sql`
      UPDATE users
      SET last_seen_at = NOW(), updated_at = NOW()
      WHERE id = ${row.id}
    `;

    const { token, expiresAt } = await createSession(row.id);
    const res = NextResponse.json({
      user: {
        uid: row.id,
        email: row.email,
        displayName: row.display_name || '',
        role: isAdminRole(row) ? 'admin' : 'user',
        isBlocked: false,
      },
    });
    attachSessionCookie(res, req, token, expiresAt);
    return res;
  } catch (error) {
    return handleApiError(error, 'ورود انجام نشد. لطفاً دوباره تلاش کنید.');
  }
}
