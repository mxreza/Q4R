import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, isDbConfigured } from '@/lib/db';
import { RESERVED_SLUGS, SLUG_REGEX } from '@/lib/link-utils';
import { handleApiError } from '@/lib/api-response';

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
  if (!slug || !SLUG_REGEX.test(slug) || RESERVED_SLUGS.has(slug.toLowerCase())) {
    return NextResponse.json({ available: false });
  }
  if (!isDbConfigured()) {
    return NextResponse.json({ available: true });
  }
  try {
    const sql = await ensureSchema();
    const rows = await sql`SELECT 1 FROM links WHERE slug = ${slug} LIMIT 1`;
    return NextResponse.json({ available: rows.length === 0 });
  } catch (error) {
    return handleApiError(error, 'بررسی آدرس کوتاه انجام نشد.');
  }
}
