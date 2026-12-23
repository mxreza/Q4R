import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { isAdminEmail } from '@/lib/link-utils';
import { handleApiError } from '@/lib/api-response';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ uid: string }> }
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

    const { uid } = await context.params;
    const body = (await req.json().catch(() => null)) as { isBlocked?: unknown } | null;
    const isBlocked = Boolean(body?.isBlocked);

    const sql = await ensureSchema();
    const targetRows = await sql`
      SELECT id, email, role FROM users WHERE id = ${uid} LIMIT 1
    `;
    if (targetRows.length === 0) {
      return NextResponse.json({ error: 'کاربر پیدا نشد.' }, { status: 404 });
    }
    const target = targetRows[0] as { id: string; email: string; role: string };
    if (target.role === 'admin' || isAdminEmail(target.email)) {
      return NextResponse.json({ error: 'امکان مسدود کردن حساب ادمین وجود ندارد.' }, { status: 400 });
    }

    await sql`
      UPDATE users
      SET is_blocked = ${isBlocked}, updated_at = NOW()
      WHERE id = ${uid}
    `;

    // Immediately revoke active sessions when blocking a user
    if (isBlocked) {
      await sql`DELETE FROM sessions WHERE user_id = ${uid}`;
    }

    return NextResponse.json({ ok: true, isBlocked });
  } catch (error) {
    return handleApiError(error, 'تغییر وضعیت کاربر انجام نشد.');
  }
}
