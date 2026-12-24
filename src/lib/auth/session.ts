import { cookies } from 'next/headers';
import { cache } from 'react';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { randomToken, hmacSecret, hashIp, hashUa } from '@/lib/crypto';
import { getEnv } from '@/config/env';

export const SESSION_COOKIE = 'st_session';
export const CSRF_COOKIE = 'st_csrf';

const TWELVE_HOURS = 12 * 3600 * 1000;
const THIRTY_DAYS = 30 * 24 * 3600 * 1000;

export interface SessionUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: string;
  status: string;
  mustChangePassword: boolean;
  emailVerifiedAt: number | null;
  totpEnabled: boolean;
  sessionId: string;
  createdAt: number;
}

function tokenHash(token: string): string {
  // Pepper секретом приложения: утечка БД не даёт возможности восстановить токен.
  return hmacSecret(token);
}

export function secureCookies(): boolean {
  try {
    return getEnv().APP_URL.startsWith('https://');
  } catch {
    return false;
  }
}

export async function createSession(
  userId: string,
  opts: { remember: boolean; ip?: string | null; ua?: string | null },
): Promise<{ token: string; expiresAt: number }> {
  const db = getDb();
  const token = randomToken(32);
  const expiresAt = Date.now() + (opts.remember ? THIRTY_DAYS : TWELVE_HOURS);
  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, user_agent_hash, ip_hash, remember, created_at, last_seen_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), userId, tokenHash(token), hashUa(opts.ua ?? null), hashIp(opts.ip ?? null), opts.remember ? 1 : 0, Date.now(), Date.now(), expiresAt);
  return { token, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: number): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    expires: new Date(expiresAt),
  });
  // CSRF-токен для double-submit (читается клиентом, поэтому не HttpOnly).
  jar.set(CSRF_COOKIE, randomToken(16), {
    httpOnly: false,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(CSRF_COOKIE);
}

export function getSessionByToken(token: string): SessionUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db.prepare(`
    SELECT s.id AS session_id, s.expires_at, s.revoked_at, s.last_seen_at,
           u.id, u.email, u.username, u.display_name, u.role, u.status,
           u.must_change_password, u.email_verified_at, u.totp_enabled, u.created_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
  `).get(tokenHash(token), Date.now()) as Record<string, unknown> | undefined;
  if (!row) return null;
  const status = String(row.status);
  if (status === 'deleted') return null;

  // Обновление last_seen не чаще раза в минуту (дешёвая запись).
  const sid = String(row.session_id);
  const lastSeen = Number(row.last_seen_at);
  if (Date.now() - lastSeen > 60_000) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(Date.now(), sid);
  }

  return {
    id: String(row.id),
    email: String(row.email),
    username: String(row.username),
    displayName: String(row.display_name),
    role: String(row.role),
    status,
    mustChangePassword: Number(row.must_change_password) === 1,
    emailVerifiedAt: (row.email_verified_at as number | null) ?? null,
    totpEnabled: Number(row.totp_enabled) === 1,
    sessionId: sid,
    createdAt: Number(row.created_at),
  };
}

/** Пользователь текущего запроса. cache() — один запрос к БД на рендер страницы. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getSessionByToken(token);
});

/** Ротация идентификатора сессии после логина (фиксация session fixation). */
export async function rotateSession(oldToken: string | null, userId: string, opts: { remember: boolean; ip?: string | null; ua?: string | null }): Promise<void> {
  if (oldToken) {
    const db = getDb();
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(Date.now(), tokenHash(oldToken));
  }
  const { token, expiresAt } = await createSession(userId, opts);
  await setSessionCookie(token, expiresAt);
}

export function revokeAllSessions(userId: string, exceptSessionId?: string): number {
  const db = getDb();
  if (exceptSessionId) {
    return db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL')
      .run(Date.now(), userId, exceptSessionId).changes;
  }
  return db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(Date.now(), userId).changes;
}

export function revokeCurrent(token: string | null): void {
  if (!token) return;
  getDb().prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(Date.now(), tokenHash(token));
}

export const ROLE_LEVELS: Record<string, number> = {
  guest: 0,
  user: 10,
  trusted: 20,
  moderator: 30,
  admin: 40,
  owner: 50,
};

export function roleLevel(role: string): number {
  return ROLE_LEVELS[role] ?? 0;
}
