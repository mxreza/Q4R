import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { purgeExpiredLinks } from '@/lib/cleanup';
import { handleApiError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

function isAuthorizedCronRequest(req: NextRequest): { ok: boolean; status?: number; error?: string } {
  const secret = process.env.CRON_SECRET?.trim() || '';
  if (!secret) {
    return { ok: false, status: 503, error: 'CRON_SECRET تنظیم نشده است.' };
  }

  const authHeader = req.headers.get('authorization') || '';
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) {
    return { ok: false, status: 401, error: 'دسترسی غیرمجاز است.' };
  }

  const provided = authHeader.slice(prefix.length).trim();
  const expectedHash = crypto.createHash('sha256').update(secret).digest();
  const providedHash = crypto.createHash('sha256').update(provided).digest();

  if (!crypto.timingSafeEqual(expectedHash, providedHash)) {
    return { ok: false, status: 401, error: 'دسترسی غیرمجاز است.' };
  }
  return { ok: true };
}

export async function GET(req: NextRequest) {
  const auth = isAuthorizedCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const result = await purgeExpiredLinks();
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (error) {
    return handleApiError(error, 'پاک‌سازی لینک‌های منقضی انجام نشد.');
  }
}
