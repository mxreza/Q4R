import { NextRequest, NextResponse } from 'next/server';
import { normalizeAndValidateUrl, validateSlug } from '@/lib/link-utils';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const limitResult = checkRateLimit(`create-link:${ip}`, 20, 60_000);

  if (!limitResult.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: 'تعداد درخواست‌های شما زیاد است. لطفاً کمی بعد دوباره تلاش کنید.',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.max(1, Math.ceil((limitResult.resetAt - Date.now()) / 1000))),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  let body: { url?: unknown; slug?: unknown } = {};
  try {
    body = (await req.json()) as { url?: unknown; slug?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const rawUrl = typeof body.url === 'string' ? body.url : '';
  const { url, error: urlError } = normalizeAndValidateUrl(rawUrl);
  if (urlError || !url) {
    return NextResponse.json(
      { ok: false, error: urlError || 'آدرس مقصد معتبر نیست.' },
      { status: 400 }
    );
  }

  const rawSlug = typeof body.slug === 'string' ? body.slug.trim() : '';
  if (rawSlug) {
    const slugError = validateSlug(rawSlug);
    if (slugError) {
      return NextResponse.json({ ok: false, error: slugError }, { status: 400 });
    }
  }

  return NextResponse.json(
    { ok: true, url },
    {
      headers: {
        'X-RateLimit-Remaining': String(limitResult.remaining),
      },
    }
  );
}
