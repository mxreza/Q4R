import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('DATABASE_URL is not configured.');
    this.name = 'DatabaseNotConfiguredError';
  }
}

function resolveDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim() ||
    ''
  );
}

export function isDbConfigured(): boolean {
  return resolveDatabaseUrl().length > 0;
}

let cachedClient: NeonQueryFunction<false, false> | null = null;
let cachedUrl: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new DatabaseNotConfiguredError();
  }
  if (!cachedClient || cachedUrl !== url) {
    cachedClient = neon(url);
    cachedUrl = url;
    schemaReadyPromise = null;
  }
  return cachedClient;
}

/**
 * Ensures PostgreSQL tables and indexes exist once per serverless instance
 * so connecting a fresh empty Neon database works automatically.
 */
export async function ensureSchema(): Promise<NeonQueryFunction<false, false>> {
  const sql = getSql();
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          display_name TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'user',
          is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at)`;
      await sql`
        CREATE TABLE IF NOT EXISTS password_resets (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_password_resets_user_id ON password_resets (user_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_password_resets_expires_at ON password_resets (expires_at)`;
      await sql`
        CREATE TABLE IF NOT EXISTS links (
          slug TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL DEFAULT '',
          original_url TEXT NOT NULL,
          final_url TEXT NOT NULL,
          utm_source TEXT NOT NULL DEFAULT '',
          utm_medium TEXT NOT NULL DEFAULT '',
          utm_campaign TEXT NOT NULL DEFAULT '',
          utm_term TEXT NOT NULL DEFAULT '',
          utm_content TEXT NOT NULL DEFAULT '',
          utm_count INT NOT NULL DEFAULT 0,
          is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
          is_password_protected BOOLEAN NOT NULL DEFAULT FALSE,
          password_hash TEXT,
          password_hint TEXT NOT NULL DEFAULT '',
          expires_at TIMESTAMPTZ,
          batch_id TEXT,
          batch_label TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE links ADD COLUMN IF NOT EXISTS batch_id TEXT`;
      await sql`ALTER TABLE links ADD COLUMN IF NOT EXISTS batch_label TEXT NOT NULL DEFAULT ''`;
      await sql`CREATE INDEX IF NOT EXISTS idx_links_owner_created ON links (owner_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_links_created ON links (created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_links_batch_id ON links (batch_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_links_expires_at ON links (expires_at) WHERE expires_at IS NOT NULL`;
      await sql`
        CREATE TABLE IF NOT EXISTS link_utms (
          id TEXT NOT NULL,
          slug TEXT NOT NULL REFERENCES links(slug) ON DELETE CASCADE,
          label TEXT NOT NULL DEFAULT '',
          utm_source TEXT NOT NULL DEFAULT '',
          utm_medium TEXT NOT NULL DEFAULT '',
          utm_campaign TEXT NOT NULL DEFAULT '',
          utm_term TEXT NOT NULL DEFAULT '',
          utm_content TEXT NOT NULL DEFAULT '',
          target_url TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (slug, id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS clicks (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL REFERENCES links(slug) ON DELETE CASCADE,
          device TEXT NOT NULL DEFAULT 'desktop',
          browser TEXT NOT NULL DEFAULT 'Other',
          os TEXT NOT NULL DEFAULT 'Other',
          referrer TEXT NOT NULL DEFAULT 'direct',
          utm_source TEXT NOT NULL DEFAULT '',
          utm_medium TEXT NOT NULL DEFAULT '',
          utm_campaign TEXT NOT NULL DEFAULT '',
          day_key TEXT NOT NULL,
          is_test BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_clicks_slug_created ON clicks (slug, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_clicks_day_key ON clicks (day_key)`;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
  return sql;
}

export function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  return code === '23505';
}
