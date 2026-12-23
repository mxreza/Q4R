import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, hashPassword, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { handleApiError } from '@/lib/api-response';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ uid: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  try {
    const admin = await getSessionUser(req);
    if (!admin) {
      return NextResponse.json({ error: 'لطفاً وارد حساب شوید.' }, { status: 401 });
    }
    if (admin.role !== 'admin') {
      return NextResponse.json({ error: 'دسترسی مدیریت ندارید.' }, { status: 403 });
    }

    const { uid } = await context.params;
    const body = (await req.json().catch(() => null)) as { newPassword?: unknown } | null;
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 6 || newPassword.length > 128) {
      return NextResponse.json(
        { error: 'رمز عبور جدید باید بین ۶ تا ۱۲۸ کاراکتر باشد.' },
        { status: 400 }
      );
    }

    const sql = await ensureSchema();
    const targetRows = await sql`SELECT id FROM users WHERE id = ${uid} LIMIT 1`;
    if (targetRows.length === 0) {
      return NextResponse.json({ error: 'کاربر پیدا نشد.' }, { status: 404 });
    }

    const passwordHash = hashPassword(newPassword);
    await sql`
      UPDATE users
      SET password_hash = ${passwordHash}, updated_at = NOW()
      WHERE id = ${uid}
    `;

    // Revoke all old sessions for that user after password reset
    await sql`DELETE FROM sessions WHERE user_id = ${uid}`;

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, 'بازنشانی رمز عبور انجام نشد.');
  }
}
