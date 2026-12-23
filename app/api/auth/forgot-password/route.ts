import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  hashSessionToken,
  isSameOriginRequest,
  isValidEmail,
  normalizeEmail,
} from '@/lib/auth-server';
import { ensureSchema, isDbConfigured } from '@/lib/db';
import {
  isResendConfigured,
  resolveAppBaseUrl,
  sendPasswordResetEmail,
} from '@/lib/email';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { handleApiError } from '@/lib/api-response';

const RESET_TTL_MINUTES = 30;
const RESET_TTL_MS = RESET_TTL_MINUTES * 60 * 1000;
const GENERIC_SUCCESS_MESSAGE =
  'اگر این ایمیل در سیستم ثبت شده باشد، لینک بازیابی رمز عبور برای شما ارسال شد. لطفاً صندوق ورودی و پوشه Spam را بررسی کنید.';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`auth-forgot:${ip}`, 6, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تعداد درخواست‌ها زیاد است. لطفاً کمی صبر کنید.' },
      { status: 429 }
    );
  }

  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: 'دیتابیس هنوز روی سرور متصل نشده است.' },
      { status: 503 }
    );
  }

  if (!isResendConfigured()) {
    return NextResponse.json(
      { error: 'سرویس ایمیل (Resend) هنوز روی سرور تنظیم نشده است.' },
      { status: 503 }
    );
  }

  let body: { email?: unknown } = {};
  try {
    body = (await req.json()) as { email?: unknown };
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'لطفاً یک ایمیل معتبر وارد کنید.' }, { status: 400 });
  }

  try {
    const sql = await ensureSchema();
    const userRows = await sql`
      SELECT id, email, display_name, is_blocked
      FROM users
      WHERE email = ${email}
      LIMIT 1
    `;

    // Always return the same generic message to prevent email enumeration
    if (userRows.length === 0) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    const user = userRows[0] as {
      id: string;
      email: string;
      display_name: string;
      is_blocked: boolean;
    };

    if (user.is_blocked) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    // DB-backed per-user cooldown (60 seconds) across serverless instances
    const recentRows = await sql`
      SELECT 1
      FROM password_resets
      WHERE user_id = ${user.id}
        AND created_at > NOW() - INTERVAL '60 seconds'
      LIMIT 1
    `;
    if (recentRows.length > 0) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    // Clean up expired tokens and any older unused tokens for this user
    await sql`DELETE FROM password_resets WHERE expires_at <= NOW() OR user_id = ${user.id}`;

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TTL_MS);

    await sql`
      INSERT INTO password_resets (token_hash, user_id, expires_at)
      VALUES (${tokenHash}, ${user.id}, ${expiresAt.toISOString()})
    `;

    const baseUrl = resolveAppBaseUrl(req);
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const mailResult = await sendPasswordResetEmail({
      to: user.email,
      displayName: user.display_name,
      resetUrl,
      expiresMinutes: RESET_TTL_MINUTES,
    });

    if (!mailResult.ok) {
      console.error('Password reset email failed:', mailResult.error);
      await sql`DELETE FROM password_resets WHERE token_hash = ${tokenHash}`;
    }

    return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
  } catch (error) {
    return handleApiError(error, 'ارسال درخواست بازیابی انجام نشد. لطفاً دوباره تلاش کنید.');
  }
}
