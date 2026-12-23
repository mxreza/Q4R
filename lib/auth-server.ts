import crypto from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, isDbConfigured } from './db';
import { isAdminEmail } from './link-utils';

export const SESSION_COOKIE_NAME = 'q4r_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SCRYPT_KEYLEN = 64;

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isBlocked: boolean;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const sql = await ensureSchema();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${userId}, ${expiresAt.toISOString()})
  `;

  return { token, expiresAt };
}

export async function deleteSessionByToken(rawToken: string): Promise<void> {
  if (!rawToken || !isDbConfigured()) return;
  const sql = await ensureSchema();
  const tokenHash = hashSessionToken(rawToken);
  await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
}

export function extractSessionToken(req: NextRequest): string | null {
  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (cookieVal && cookieVal.trim().length > 0) return cookieVal.trim();

  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  return null;
}

export function isHttpsRequest(req: NextRequest): boolean {
  const forwardedProto = req.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim() === 'https';
  }
  return req.nextUrl.protocol === 'https:';
}

export function attachSessionCookie(
  res: NextResponse,
  req: NextRequest,
  token: string,
  expiresAt: Date
): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Expires=${expiresAt.toUTCString()}`,
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Max-Age=0',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

/**
 * Verifies Origin header against forwarded/request host on mutating cookie-authenticated routes
 * to prevent cross-site request forgery.
 */
export function isSameOriginRequest(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // non-browser or same-origin navigation without Origin
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      req.headers.get('host') ||
      req.nextUrl.host
    ).toLowerCase();
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

export function isAdminRole(user: { role?: string | null; email?: string | null }): boolean {
  return user.role === 'admin' || isAdminEmail(user.email);
}

export async function getSessionUser(req: NextRequest): Promise<SessionUser | null> {
  if (!isDbConfigured()) return null;
  const rawToken = extractSessionToken(req);
  if (!rawToken) return null;

  const sql = await ensureSchema();
  const tokenHash = hashSessionToken(rawToken);
  const rows = await sql`
    SELECT u.id, u.email, u.display_name, u.role, u.is_blocked
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash}
      AND s.expires_at > NOW()
    LIMIT 1
  `;

  if (rows.length === 0) return null;
  const row = rows[0] as {
    id: string;
    email: string;
    display_name: string;
    role: string;
    is_blocked: boolean;
  };

  if (row.is_blocked) return null;

  return {
    uid: row.id,
    email: row.email,
    displayName: row.display_name || '',
    role: isAdminRole(row) ? 'admin' : 'user',
    isBlocked: Boolean(row.is_blocked),
  };
}

export function getAdminEmailAllowlist(): Set<string> {
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const set = new Set<string>(['ixmreza@gmail.com']);
  if (envEmail) set.add(envEmail);
  return set;
}
