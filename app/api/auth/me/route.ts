import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth-server';
import { isDbConfigured } from '@/lib/db';
import { isResendConfigured } from '@/lib/email';

export async function GET(req: NextRequest) {
  const emailConfigured = isResendConfigured();
  if (!isDbConfigured()) {
    return NextResponse.json({ user: null, dbConfigured: false, emailConfigured });
  }
  try {
    const user = await getSessionUser(req);
    return NextResponse.json({ user, dbConfigured: true, emailConfigured });
  } catch (error) {
    console.error('Auth me error:', error);
    return NextResponse.json({ user: null, dbConfigured: true, emailConfigured });
  }
}
