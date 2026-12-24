import { NextRequest } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { newApiToken, hashTokenForStorage } from '@/lib/auth/apitoken';

/**
 * Управление API-токенами (область /api/tokens, не v1): создание (токен показывается один раз),
 * список, отзыв. Скоупы: read, upload, download.
 */
const createSchema = z.object({ name: z.string().max(60).default('token'), scopes: z.string().regex(/^[a-z,]+$/).default('read') });

export async function GET(req: NextRequest) {
  const { requireApiUser } = await import('@/lib/auth/guard');
  const auth = requireApiUser(req, { csrf: false });
  if (!auth.ok) return auth.res;
  const rows = getDb().prepare('SELECT id, name, scopes, created_at, last_used_at, revoked_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC')
    .all(auth.user.id) as Array<Record<string, unknown>>;
  return Response.json({ ok: true, tokens: rows });
}

export async function POST(req: NextRequest) {
  const { requireApiUser } = await import('@/lib/auth/guard');
  const auth = requireApiUser(req, { bucket: 'api-tokens', limit: 10, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;
  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ ok: false, error: { code: 'bad_json', message: 'Некорректный JSON', details: null, request_id: crypto.randomUUID() } }, { status: 400 }); }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return Response.json({ ok: false, error: { code: 'validation', message: 'Проверьте параметры', details: null, request_id: crypto.randomUUID() } }, { status: 400 });

  const scopes = parsed.data.scopes.split(',').filter((s) => ['read', 'upload', 'download'].includes(s)).join(',');
  const token = newApiToken();
  getDb().prepare('INSERT INTO api_tokens (id, user_id, name, token_hash, scopes, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), auth.user.id, parsed.data.name, hashTokenForStorage(token), scopes || 'read', Date.now());
  return Response.json({ ok: true, token, scopes, warning: 'Токен показывается один раз. Сохраните его.' }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { requireApiUser } = await import('@/lib/auth/guard');
  const auth = requireApiUser(req, { bucket: 'api-tokens', limit: 10, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;
  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ ok: false }, { status: 400 }); }
  const id = (body as { id?: string }).id;
  if (!id) return Response.json({ ok: false, error: { code: 'validation', message: 'Укажите id', details: null, request_id: crypto.randomUUID() } }, { status: 400 });
  const res = getDb().prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ?').run(Date.now(), id, auth.user.id);
  if (!res.changes) return Response.json({ ok: false, error: { code: 'not_found', message: 'Токен не найден', details: null, request_id: crypto.randomUUID() } }, { status: 404 });
  return Response.json({ ok: true });
}
