import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { mapLinkRow, mapUserRow } from '@/lib/pg-repo';
import { handleApiError } from '@/lib/api-response';
import { purgeExpiredLinksMaybe } from '@/lib/cleanup';

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'لطفاً وارد حساب شوید.' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return NextResponse.json({ error: 'دسترسی مدیریت ندارید.' }, { status: 403 });
    }

    const sql = await ensureSchema();
    await purgeExpiredLinksMaybe(sql);
    const [userRows, linkRows, countRows] = await Promise.all([
      sql`
        SELECT id, email, display_name, role, is_blocked, created_at, last_seen_at, updated_at
        FROM users
        ORDER BY last_seen_at DESC
        LIMIT 500
      `,
      sql`
        SELECT slug, owner_id, title, original_url, final_url,
               utm_source, utm_medium, utm_campaign, utm_term, utm_content,
               utm_count, is_pinned, is_password_protected, password_hint,
               expires_at, created_at, updated_at
        FROM links
        ORDER BY created_at DESC
        LIMIT 500
      `,
      sql`
        SELECT slug, COUNT(*)::int AS cnt
        FROM clicks
        GROUP BY slug
      `,
    ]);

    const clickCounts: Record<string, number> = {};
    for (const r of countRows) {
      const row = r as { slug: string; cnt: number };
      clickCounts[row.slug] = Number(row.cnt ?? 0);
    }

    return NextResponse.json({
      users: userRows.map((r) => mapUserRow(r as Record<string, unknown>)),
      links: linkRows.map((r) => mapLinkRow(r as Record<string, unknown>)),
      clickCounts,
    });
  } catch (error) {
    return handleApiError(error, 'دریافت اطلاعات پنل ادمین انجام نشد.');
  }
}
