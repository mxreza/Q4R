import { NextRequest, NextResponse } from 'next/server';
import { SLUG_REGEX, UTM_ID_REGEX } from '@/lib/link-utils';
import { getPublicLinkPg, getPublicUtmPg } from '@/lib/pg-repo';
import { handleApiError } from '@/lib/api-response';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    if (!SLUG_REGEX.test(slug)) {
      return NextResponse.json({ link: null, utm: null }, { status: 404 });
    }
    const rawU = req.nextUrl.searchParams.get('u') || '';
    const validUtmId = UTM_ID_REGEX.test(rawU) ? rawU : '';

    const [link, utm] = await Promise.all([
      getPublicLinkPg(slug),
      validUtmId ? getPublicUtmPg(slug, validUtmId) : Promise.resolve(null),
    ]);

    if (!link) {
      return NextResponse.json({ link: null, utm: null }, { status: 404 });
    }
    return NextResponse.json({ link, utm });
  } catch (error) {
    return handleApiError(error, 'دریافت اطلاعات لینک انجام نشد.');
  }
}
