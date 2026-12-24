import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';

const schema = z.object({ key: z.string().max(60), enabled: z.boolean(), note: z.string().max(200).optional() });

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-flags', limit: 30, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  db.prepare(`
    INSERT INTO feature_flags (key, enabled, note, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET enabled = excluded.enabled, note = COALESCE(excluded.note, note), updated_at = excluded.updated_at
  `).run(parsed.data.key, parsed.data.enabled ? 1 : 0, parsed.data.note ?? null, Date.now());
  writeAudit(req, auth.user.id, 'feature_flag:set', 'feature_flags', parsed.data.key, { enabled: parsed.data.enabled });
  return jsonOk({ message: `Флаг ${parsed.data.key}: ${parsed.data.enabled ? 'включён' : 'выключен'}` });
}
