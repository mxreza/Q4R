import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  createSession,
  getAdminEmailAllowlist,
  hashPassword,
  isSameOriginRequest,
  isValidEmail,
  normalizeEmail,
} from '@/lib/auth-server';
import { ensureSchema, isPgUniqueViolation } from '@/lib/db';
import { FIELD_LIMITS } from '@/lib/link-utils';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`auth-register:${ip}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد تلاش‌های شما زیاد است. لطفاً کمی بعد دوباره امتحان کنید.' },
      { status: 429 }
    );
  }

  let body: { email?: unknown; password?: unknown; displayName?: unknown } = {};
  try {
    body = (await req.json()) as { email?: unknown; password?: unknown; displayName?: unknown };
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const displayName =
    typeof body.displayName === 'string'
      ? body.displayName.trim().slice(0, FIELD_LIMITS.displayNameMax)
      : '';

  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'ایمیل معتبر وارد کنید.' }, { status: 400 });
  }
  if (password.length < 6 || password.length > 128) {
    return NextResponse.json(
      { error: 'رمز عبور باید بین ۶ تا ۱۲۸ کاراکتر باشد.' },
      { status: 400 }
    );
  }

  try {
    const sql = await ensureSchema();
    const adminEmails = getAdminEmailAllowlist();
    const role: 'admin' | 'user' = adminEmails.has(email) ? 'admin' : 'user';
    const uid = crypto.randomUUID();
    const passwordHash = hashPassword(password);

    await sql`
      INSERT INTO users (id, email, password_hash, display_name, role)
      VALUES (${uid}, ${email}, ${passwordHash}, ${displayName}, ${role})
    `;

    const { token, expiresAt } = await createSession(uid);
    const res = NextResponse.json(
      {
        user: {
          uid,
          email,
          displayName,
          role,
          isBlocked: false,
        },
      },
      { status: 201 }
    );
    attachSessionCookie(res, req, token, expiresAt);
    return res;
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      return NextResponse.json(
        { error: 'این ایمیل قبلاً ثبت شده است. لطفاً وارد شوید.' },
        { status: 409 }
      );
    }
    return handleApiError(error, 'ثبت‌نام انجام نشد. لطفاً دوباره تلاش کنید.');
  }
}
