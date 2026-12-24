import { NextRequest } from 'next/server';
import { cancelJob, getJobByPublicId } from '@/lib/jobs/queue';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';
import { cleanupTmp } from '@/lib/jobs/worker';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { bucket: 'cancel', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  const job = getJobByPublicId(id);
  if (!job) return jsonError(404, 'not_found', 'Задача не найдена');

  const isAdmin = ['moderator', 'admin', 'owner'].includes(auth.user.role);
  const ok = cancelJob(job.id, auth.user.id, isAdmin);
  if (!ok) return jsonError(409, 'not_cancellable', 'Задача не может быть отменена (завершена или уже отменена)');

  cleanupTmp(job.id);
  writeAudit(req, auth.user.id, 'job:cancel', 'transcription_jobs', job.id, {});
  return jsonOk({ message: 'Задача отменена' });
}
