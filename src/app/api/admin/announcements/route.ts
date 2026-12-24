import { NextRequest } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';

const schema = z.object({
  id: z.string().optional(),
  action: z.enum(['create', 'toggle', 'delete']),
  title: z.string().max(120).optional(),
  body: z.string().max(2000).optional(),
  level: z.enum(['info', 'warn', 'danger']).optional(),
});

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-announcements', limit: 30, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  const d = parsed.data;
  if (d.action === 'create') {
    if (!d.title) return jsonError(400, 'validation', 'Укажите заголовок');
    const id = randomUUID();
    db.prepare('INSERT INTO announcements (id, title, body, level, active, created_by, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
      .run(id, d.title, d.body ?? '', d.level ?? 'info', auth.user.id, Date.now());
    writeAudit(req, auth.user.id, 'announcement:create', 'announcements', id, {});
    return jsonOk({ message: 'Объявление создано' }, { status: 201 });
  }
  if (d.action === 'toggle') {
    if (!d.id) return jsonError(400, 'validation', 'Укажите id');
    db.prepare('UPDATE announcements SET active = 1 - active WHERE id = ?').run(d.id);
    writeAudit(req, auth.user.id, 'announcement:toggle', 'announcements', d.id, {});
    return jsonOk({ message: 'Статус переключён' });
  }
  if (!d.id) return jsonError(400, 'validation', 'Укажите id');
  db.prepare('DELETE FROM announcements WHERE id = ?').run(d.id);
  writeAudit(req, auth.user.id, 'announcement:delete', 'announcements', d.id, {});
  return jsonOk({ message: 'Объявление удалено' });
}
