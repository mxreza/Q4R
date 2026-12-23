import type { NextRequest } from 'next/server';
import { SHORT_DOMAIN } from './link-utils';

const RESEND_API_URL = 'https://api.resend.com/emails';
const DEFAULT_FROM = `${SHORT_DOMAIN} <no-reply@${SHORT_DOMAIN}>`;

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isAllowedHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === 'q4r.ir' || lower === 'www.q4r.ir') return true;
  if (lower.endsWith('.vercel.app') || lower.endsWith('.run.app')) return true;
  if (lower.startsWith('localhost:') || lower === 'localhost') return true;
  if (lower.startsWith('127.0.0.1:') || lower === '127.0.0.1') return true;
  return false;
}

/**
 * Resolves a safe public base URL for links sent in emails,
 * mitigating Host-header poisoning while supporting custom domains and previews.
 */
export function resolveAppBaseUrl(req: NextRequest): string {
  const explicitAppUrl = process.env.APP_URL?.trim();
  if (explicitAppUrl && explicitAppUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(explicitAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return explicitAppUrl.replace(/\/+$/, '');
      }
    } catch {
      // fall through
    }
  }

  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.headers.get('host') || req.nextUrl.host;
  if (host && isAllowedHost(host)) {
    const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto = forwardedProto === 'http' && isLocal ? 'http' : 'https';
    return `${proto}://${host}`;
  }

  return `https://${SHORT_DOMAIN}`;
}

export async function sendPasswordResetEmail(params: {
  to: string;
  displayName?: string;
  resetUrl: string;
  expiresMinutes: number;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: 'RESEND_API_KEY is not configured.' };
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM;
  const safeName = params.displayName?.trim() ? escapeHtml(params.displayName.trim()) : 'کاربر گرامی';
  const safeUrl = escapeHtml(params.resetUrl);
  const expiresMinutes = Math.max(1, Math.floor(params.expiresMinutes));

  const subject = `بازیابی رمز عبور — ${SHORT_DOMAIN}`;
  const text = [
    `${params.displayName?.trim() ? params.displayName.trim() : 'کاربر گرامی'} سلام،`,
    '',
    `درخواست بازیابی رمز عبور برای حساب شما در ${SHORT_DOMAIN} ثبت شده است.`,
    `برای تنظیم رمز عبور جدید، از لینک زیر استفاده کنید (این لینک یک‌بارمصرف است و تا ${expiresMinutes} دقیقه اعتبار دارد):`,
    params.resetUrl,
    '',
    'اگر شما این درخواست را ثبت نکرده‌اید، این ایمیل را نادیده بگیرید.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:Tahoma,Arial,sans-serif;color:#0f172a;direction:rtl;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:24px 24px 12px;border-bottom:1px solid #f1f5f9;">
          <div style="font-size:16px;font-weight:bold;color:#0f172a;">بازیابی رمز عبور</div>
          <div style="font-size:12px;color:#64748b;margin-top:4px;font-family:monospace;direction:ltr;text-align:right;">${escapeHtml(SHORT_DOMAIN)}</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;font-size:14px;line-height:1.8;color:#334155;">
          <p style="margin:0 0 12px;">${safeName} سلام،</p>
          <p style="margin:0 0 18px;">
            درخواست بازیابی رمز عبور برای حساب شما ثبت شده است. برای تنظیم رمز جدید روی دکمه زیر کلیک کنید:
          </p>
          <div style="text-align:center;margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:bold;">
              تنظیم رمز عبور جدید
            </a>
          </div>
          <p style="margin:0 0 8px;font-size:12px;color:#64748b;">
            این لینک یک‌بارمصرف است و تا <strong>${expiresMinutes} دقیقه</strong> اعتبار دارد.
          </p>
          <p style="margin:0 0 12px;font-size:11px;color:#64748b;word-break:break-all;direction:ltr;text-align:left;">
            ${safeUrl}
          </p>
          <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;border-top:1px solid #f1f5f9;padding-top:12px;">
            اگر شما این درخواست را ثبت نکرده‌اید، این ایمیل را نادیده بگیرید؛ رمز فعلی شما تغییری نخواهد کرد.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return { ok: false, error: `Resend HTTP ${res.status}: ${errBody.slice(0, 300)}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to reach Resend API',
    };
  }
}
