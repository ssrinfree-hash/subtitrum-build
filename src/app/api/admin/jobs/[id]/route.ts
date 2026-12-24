import { NextRequest } from 'next/server';
import { z } from 'zod';
import { retryJobAdmin, cancelJob, getJobByPublicId } from '@/lib/jobs/queue';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';
import { cleanupTmp } from '@/lib/jobs/worker';

const schema = z.object({ action: z.enum(['retry', 'cancel']) });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-jobs', limit: 60, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  const job = getJobByPublicId(id);
  if (!job) return jsonError(404, 'not_found', 'Задача не найдена');

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  if (parsed.data.action === 'retry') {
    const ok = retryJobAdmin(job.id);
    if (!ok) return jsonError(409, 'not_retryable', 'Только failed/canceled задачи можно перезапустить');
    writeAudit(req, auth.user.id, 'job:retry', 'transcription_jobs', job.id, {});
    return jsonOk({ message: 'Задача поставлена в очередь повторно' });
  }
  const ok = cancelJob(job.id, auth.user.id, true);
  if (!ok) return jsonError(409, 'not_cancellable', 'Задача завершена');
  cleanupTmp(job.id);
  writeAudit(req, auth.user.id, 'job:cancel', 'transcription_jobs', job.id, {});
  return jsonOk({ message: 'Задача отменена' });
}
