import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { revokeAllSessions } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  const auth = requireApiUser(req, { csrf: false });
  if (!auth.ok) return auth.res;
  const rows = getDb().prepare(`
    SELECT id, remember, created_at, last_seen_at, expires_at, ip_hash, user_agent_hash, revoked_at
    FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
    ORDER BY last_seen_at DESC
  `).all(auth.user.id, Date.now()) as Array<Record<string, unknown>>;
  return jsonOk({ sessions: rows.map((r) => ({
    id: r.id,
    current: r.id === auth.user.sessionId,
    remember: r.remember === 1,
    created_at: r.created_at,
    last_seen_at: r.last_seen_at,
    expires_at: r.expires_at,
    ip_hash: r.ip_hash,
    user_agent_hash: r.user_agent_hash,
  })) });
}

const deleteSchema = z.object({ id: z.string().uuid().optional(), all: z.boolean().optional() });

export async function DELETE(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'sessions', limit: 30, windowMs: 60_000 });
  if (!auth.ok) return auth.res;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  if (parsed.data.all) {
    const n = revokeAllSessions(auth.user.id, auth.user.sessionId);
    return jsonOk({ revoked: n });
  }
  const sid = parsed.data.id;
  if (!sid) return jsonError(400, 'validation', 'Укажите id сессии или all=true');
  const res = db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?')
    .run(Date.now(), sid, auth.user.id);
  if (!res.changes) return jsonError(404, 'not_found', 'Сессия не найдена');
  return jsonOk({ revoked: res.changes });
}
