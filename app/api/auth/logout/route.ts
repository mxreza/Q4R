import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  deleteSessionByToken,
  extractSessionToken,
  isSameOriginRequest,
} from '@/lib/auth-server';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }
  const token = extractSessionToken(req);
  if (token) {
    await deleteSessionByToken(token).catch(() => {});
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
