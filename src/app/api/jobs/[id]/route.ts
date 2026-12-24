import { NextRequest } from 'next/server';
import { jsonOk, jsonError, reqIp, requireApiUser } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { getJobByPublicId, jobEvents } from '@/lib/jobs/queue';
import { roleLevel } from '@/lib/auth/session';
import { writeAudit } from '@/lib/audit';
import { cleanupTmp } from '@/lib/jobs/worker';
import { getDb } from '@/db';

/** GET /api/jobs/[id] — статус задачи (владелец, модератор+ или админ). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const rl = limitIp(reqIp(req), 'job-status', 120, 60_000);
  if (!rl.ok) return jsonError(429, 'rate_limited', 'Слишком часто. Опрашивайте не чаще 2 раз в секунду.');

  const { id } = await ctx.params;
  const job = getJobByPublicId(id);
  if (!job) return jsonError(404, 'not_found', 'Задача не найдена');

  const token = req.cookies.get('st_session')?.value ?? '';
  const { getSessionByToken } = await import('@/lib/auth/session');
  const user = getSessionByToken(token);
  const isOwner = user && user.id === job.user_id;
  const isStaff = user && roleLevel(user.role) >= 30;
  if (!isOwner && !isStaff) {
    // Гость может видеть только факт публикации (для ссылки «по ссылке»).
    return jsonOk({ job: { id: job.public_id, status: job.status, stage: job.stage_text, progress: job.progress } });
  }

  return jsonOk({
    job: {
      id: job.public_id,
      status: job.status,
      stage: job.stage_text,
      progress: job.progress,
      language_detected: job.language_detected,
      language_confidence: job.language_confidence,
      duration_seconds: job.duration_seconds,
      error_code: job.error_code,
      error_message: job.error_message,
      attempts: job.attempts,
      created_at: job.created_at,
      finished_at: job.finished_at,
    },
    events: jobEvents(job.id, 30),
  });
}

/** DELETE /api/jobs/[id] — удаление субтитров задачи владельцем (soft: файлы помечаются, публикация снимается). */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { bucket: 'job-delete', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  const job = getJobByPublicId(id);
  if (!job) return jsonError(404, 'not_found', 'Задача не найдена');
  if (job.user_id !== auth.user.id && roleLevel(auth.user.role) < 40) {
    return jsonError(403, 'forbidden', 'Удалять может автор или администратор');
  }
  if (['queued', 'downloading', 'extracting', 'uploading', 'recognizing', 'assembling'].includes(job.status)) {
    return jsonError(409, 'in_progress', 'Сначала отмените задачу, затем удаляйте');
  }

  const db = getDb();
  const now = Date.now();
  const run = db.transaction(() => {
    db.prepare('UPDATE files SET deleted_at = ? WHERE job_id = ?').run(now, job.id);
    db.prepare('UPDATE subtitle_assets SET status = ?, updated_at = ? WHERE job_id = ?').run('hidden', now, job.id);
    db.prepare("UPDATE transcription_jobs SET status = 'canceled', stage_text = 'Удалено автором', updated_at = ? WHERE id = ?").run(now, job.id);
  });
  run();

  cleanupTmp(job.id);
  writeAudit(req, auth.user.id, 'job:delete', 'transcription_jobs', job.id, { by: auth.user.id === job.user_id ? 'owner' : 'staff' });
  return jsonOk({ message: 'Субтитры удалены: публикация снята, файлы помечены удалёнными' });
}
