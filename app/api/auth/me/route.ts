import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth-server';
import { isDbConfigured } from '@/lib/db';

export async function GET(req: NextRequest) {
  if (!isDbConfigured()) {
    return NextResponse.json({ user: null, dbConfigured: false });
  }
  try {
    const user = await getSessionUser(req);
    return NextResponse.json({ user, dbConfigured: true });
  } catch (error) {
    console.error('Auth me error:', error);
    return NextResponse.json({ user: null, dbConfigured: true });
  }
}
