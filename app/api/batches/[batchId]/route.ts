import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, isSameOriginRequest } from '@/lib/auth-server';
import { ensureSchema } from '@/lib/db';
import { getDayKey } from '@/lib/link-utils';
import { mapLinkRow } from '@/lib/pg-repo';
import { handleApiError } from '@/lib/api-response';

const BATCH_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

interface BreakdownRow {
  label: string;
  count: number;
}

function toBreakdown(rows: Record<string, unknown>[]): BreakdownRow[] {
  return rows.map((r) => ({
    label: String(r.label ?? 'Other') || 'Other',
    count: Number(r.cnt ?? 0),
  }));
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ batchId: string }> }
) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'برای مشاهده گزارش وارد حساب شوید.' }, { status: 401 });
    }

    const { batchId } = await context.params;
    if (!BATCH_ID_REGEX.test(batchId)) {
      return NextResponse.json({ error: 'شناسه گروه نامعتبر است.' }, { status: 400 });
    }

    const sql = await ensureSchema();
    const linkRows = await sql`
      SELECT *
      FROM links
      WHERE batch_id = ${batchId}
      ORDER BY created_at ASC, slug ASC
    `;

    if (linkRows.length === 0) {
      return NextResponse.json({ error: 'این گروه لینک پیدا نشد.' }, { status: 404 });
    }

    const firstRow = linkRows[0] as Record<string, unknown>;
    const ownerId = String(firstRow.owner_id ?? '');
    if (ownerId !== user.uid && user.role !== 'admin') {
      return NextResponse.json({ error: 'شما به گزارش این گروه دسترسی ندارید.' }, { status: 403 });
    }

    const links = linkRows.map((r) => mapLinkRow(r as Record<string, unknown>));
    const slugs = links.map((l) => l.slug);

    const [perSlugRows, dayRows, deviceRows, browserRows, osRows, referrerRows] = await Promise.all([
      sql`
        SELECT slug, COUNT(*)::int AS cnt
        FROM clicks
        WHERE slug = ANY(${slugs}::text[])
        GROUP BY slug
      `,
      sql`
        SELECT day_key AS label, COUNT(*)::int AS cnt
        FROM clicks
        WHERE slug = ANY(${slugs}::text[])
        GROUP BY day_key
        ORDER BY day_key ASC
      `,
      sql`
        SELECT device AS label, COUNT(*)::int AS cnt
        FROM clicks
        WHERE slug = ANY(${slugs}::text[])
        GROUP BY device
        ORDER BY cnt DESC
        LIMIT 10
      `,
      sql`
        SELECT browser AS label, COUNT(*)::int AS cnt
        FROM clicks
        WHERE slug = ANY(${slugs}::text[])
        GROUP BY browser
        ORDER BY cnt DESC
        LIMIT 8
      `,
      sql`
        SELECT os AS label, COUNT(*)::int AS cnt
        FROM clicks
        WHERE slug = ANY(${slugs}::text[])
        GROUP BY os
        ORDER BY cnt DESC
        LIMIT 8
      `,
      sql`
        SELECT referrer AS label, COUNT(*)::int AS cnt
        FROM clicks
        WHERE slug = ANY(${slugs}::text[])
        GROUP BY referrer
        ORDER BY cnt DESC
        LIMIT 8
      `,
    ]);

    const clickCounts: Record<string, number> = {};
    let totalClicks = 0;
    let clickedLinksCount = 0;
    for (const r of perSlugRows) {
      const row = r as Record<string, unknown>;
      const count = Number(row.cnt ?? 0);
      clickCounts[String(row.slug)] = count;
      totalClicks += count;
      if (count > 0) clickedLinksCount++;
    }

    const dayMap = new Map<string, number>();
    for (const r of dayRows) {
      const row = r as Record<string, unknown>;
      dayMap.set(String(row.label ?? ''), Number(row.cnt ?? 0));
    }

    const timeline: { dayKey: string; count: number }[] = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getDayKey(d);
      timeline.push({ dayKey: key, count: dayMap.get(key) ?? 0 });
    }

    const sample = links[0];
    return NextResponse.json({
      batch: {
        batchId,
        batchLabel: sample.batchLabel || '',
        originalUrl: sample.originalUrl,
        linkCount: links.length,
        totalClicks,
        clickedLinksCount,
        isPasswordProtected: sample.isPasswordProtected,
        expiresAt: sample.expiresAt ?? null,
        createdAt: sample.createdAt ?? null,
        utmSource: sample.utmSource,
        utmMedium: sample.utmMedium,
        utmCampaign: sample.utmCampaign,
      },
      links,
      clickCounts,
      timeline,
      devices: toBreakdown(deviceRows as Record<string, unknown>[]),
      browsers: toBreakdown(browserRows as Record<string, unknown>[]),
      os: toBreakdown(osRows as Record<string, unknown>[]),
      referrers: toBreakdown(referrerRows as Record<string, unknown>[]),
    });
  } catch (error) {
    return handleApiError(error, 'دریافت گزارش گروه انجام نشد.');
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ batchId: string }> }
) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 403 });
  }

  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'برای حذف گروه وارد حساب شوید.' }, { status: 401 });
    }

    const { batchId } = await context.params;
    if (!BATCH_ID_REGEX.test(batchId)) {
      return NextResponse.json({ error: 'شناسه گروه نامعتبر است.' }, { status: 400 });
    }

    const sql = await ensureSchema();
    const existing = await sql`
      SELECT owner_id
      FROM links
      WHERE batch_id = ${batchId}
      LIMIT 1
    `;
    if (existing.length === 0) {
      return NextResponse.json({ error: 'این گروه لینک پیدا نشد.' }, { status: 404 });
    }

    const ownerId = String((existing[0] as Record<string, unknown>).owner_id ?? '');
    if (ownerId !== user.uid && user.role !== 'admin') {
      return NextResponse.json({ error: 'شما اجازه حذف این گروه را ندارید.' }, { status: 403 });
    }

    const deleted = await sql`
      DELETE FROM links
      WHERE batch_id = ${batchId}
        AND (${user.role === 'admin'} OR owner_id = ${user.uid})
      RETURNING slug
    `;

    return NextResponse.json({
      ok: true,
      deletedCount: deleted.length,
    });
  } catch (error) {
    return handleApiError(error, 'حذف گروه لینک‌ها انجام نشد.');
  }
}
