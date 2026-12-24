import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { hmacSecret, sha256Hex } from '@/lib/crypto';

/**
 * Аутентификация публичного API (ТЗ §16): Bearer-токены из профиля,
 * скоупы read/upload/download, rate limit 60 req/min, 10 задач/час.
 */
export interface ApiTokenUser {
  userId: string;
  tokenId: string;
  scopes: string[];
}

export function apiTokenAuth(req: NextRequest, neededScope: string): ApiTokenUser | null {
  const auth = req.headers.get('authorization') ?? '';
  const m = auth.match(/^Bearer\s+(st_[A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const token = m[1]!;
  const db = getDb();
  const row = db.prepare('SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL')
    .get(sha256Hex(token)) as { id: string; user_id: string; scopes: string } | undefined;
  if (!row) return null;
  const scopes = row.scopes.split(',').map((s) => s.trim()).filter(Boolean);
  if (!scopes.includes(neededScope)) return null;
  db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').run(Date.now(), row.id);
  return { userId: row.user_id, tokenId: row.id, scopes };
}

export function hashTokenForStorage(token: string): string {
  return sha256Hex(token);
}

export function newApiToken(): string {
  return `st_${hmacSecret(sha256Hex(String(Math.random()) + Date.now())).slice(0, 43)}`;
}
