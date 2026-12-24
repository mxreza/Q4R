import type { NeonQueryFunction } from '@neondatabase/serverless';
import { ensureSchema } from './db';
import { EXPIRED_LINK_RETENTION_DAYS } from './link-utils';

const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours per instance
let lastCleanupAttemptAt = 0;

/**
 * Deletes links whose expiration date passed more than 30 days ago.
 * Associated clicks and UTM profiles are removed automatically via ON DELETE CASCADE.
 */
export async function purgeExpiredLinks(
  existingSql?: NeonQueryFunction<false, false>
): Promise<{ deletedLinksCount: number; retentionDays: number }> {
  const sql = existingSql ?? (await ensureSchema());
  const deleted = await sql`
    DELETE FROM links
    WHERE expires_at IS NOT NULL
      AND expires_at < NOW() - make_interval(days => ${EXPIRED_LINK_RETENTION_DAYS})
    RETURNING slug
  `;
  lastCleanupAttemptAt = Date.now();
  return {
    deletedLinksCount: deleted.length,
    retentionDays: EXPIRED_LINK_RETENTION_DAYS,
  };
}

/**
 * Best-effort opportunistic cleanup throttled per serverless instance
 * so expired links are removed automatically even without an active cron trigger.
 */
export async function purgeExpiredLinksMaybe(
  existingSql?: NeonQueryFunction<false, false>
): Promise<void> {
  const now = Date.now();
  if (now - lastCleanupAttemptAt < CLEANUP_INTERVAL_MS) return;
  lastCleanupAttemptAt = now;
  try {
    await purgeExpiredLinks(existingSql);
  } catch {
    // Allow retry on the next request if transient DB error occurred
    lastCleanupAttemptAt = 0;
  }
}
