import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';
import { notify } from '@/lib/notifications';

const schema = z.object({
  status: z.enum(['open', 'in_review', 'resolved', 'rejected']),
  resolution: z.string().max(1000).optional(),
});

/** PATCH /api/moderation/reports/[id] — обработка жалобы. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { role: 'moderator', bucket: 'reports-moderate', limit: 60, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  const res = db.prepare('UPDATE reports SET status = ?, resolution = COALESCE(?, resolution), resolved_at = ?, resolved_by = ? WHERE id = ?')
    .run(parsed.data.status, parsed.data.resolution ?? null, parsed.data.status === 'resolved' || parsed.data.status === 'rejected' ? Date.now() : null, auth.user.id, id);
  if (!res.changes) return jsonError(404, 'not_found', 'Жалоба не найдена');

  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as { reporter_id: string | null; resolution: string | null };
  if (report.reporter_id && report.resolution) {
    notify(report.reporter_id, 'report', 'Жалоба обработана', report.resolution, '/dashboard/notifications');
  }
  writeAudit(req, auth.user.id, 'report:update', 'reports', id, { status: parsed.data.status });
  return jsonOk({ message: 'Жалоба обновлена' });
}
