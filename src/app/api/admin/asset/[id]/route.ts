import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';
import { notify } from '@/lib/notifications';

const schema = z.object({ action: z.enum(['hide', 'approve', 'reject']) });

/** POST /api/admin/asset/[id] — управление статусом публикации из админки. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-content', limit: 60, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  const asset = db.prepare('SELECT a.*, j.user_id, j.public_id FROM subtitle_assets a JOIN transcription_jobs j ON j.id = a.job_id WHERE a.id = ?')
    .get(id) as { id: string; job_id: string; user_id: string; public_id: string } | undefined;
  if (!asset) return jsonError(404, 'not_found', 'Субтитры не найдены');

  const now = Date.now();
  const statusMap = { hide: 'hidden', approve: 'approved', reject: 'rejected' } as const;
  const nextStatus = statusMap[parsed.data.action];
  const run = db.transaction(() => {
    db.prepare('UPDATE subtitle_assets SET status = ?, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?')
      .run(nextStatus, parsed.data.action === 'approve' ? now : null, now, id);
    if (parsed.data.action === 'approve') {
      db.prepare("UPDATE transcription_jobs SET status = 'published', stage_text = 'Опубликовано', progress = 100, updated_at = ? WHERE id = ?")
        .run(now, asset.job_id);
    }
    if (parsed.data.action === 'hide') {
      db.prepare("UPDATE transcription_jobs SET stage_text = 'Скрыто администратором', updated_at = ? WHERE id = ?").run(now, asset.job_id);
    }
    // moderation_actions.id — INTEGER AUTOINCREMENT, свой id не передаём.
    db.prepare('INSERT INTO moderation_actions (queue_id, actor_id, action, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(asset.job_id, auth.user.id, `admin:${parsed.data.action}`, 'Действие из админки', now);
  });
  run();

  writeAudit(req, auth.user.id, `content:${parsed.data.action}`, 'subtitle_assets', id, {});
  if (parsed.data.action === 'reject') {
    notify(asset.user_id, 'moderation', 'Субтитры удалены модерацией', 'Контент удалён администратором.', `/dashboard/uploads/${asset.public_id}`);
  }
  return jsonOk({ message: `Статус изменён: ${nextStatus}` });
}
