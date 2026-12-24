import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { getJobByPublicId } from '@/lib/jobs/queue';
import { apiTokenAuth } from '@/lib/auth/apitoken';

/** GET /api/v1/jobs/:id — статус задачи (scope: read, только владелец). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { jsonError } = await import('@/lib/auth/guard');
  const user = apiTokenAuth(req, 'read');
  if (!user) return jsonError(401, 'unauthorized', 'Требуется Bearer-токен со scope read');

  const { id } = await ctx.params;
  const job = getJobByPublicId(id);
  if (!job || job.user_id !== user.userId) return jsonError(404, 'not_found', 'Задача не найдена');

  const db = getDb();
  const subtitles = db.prepare(`
    SELECT s.id, s.format, s.language, s.cue_count, a.status AS publication
    FROM subtitles s LEFT JOIN subtitle_assets a ON a.subtitle_id = s.id
    WHERE s.job_id = ?
  `).all(job.id) as Array<{ id: string; format: string; language: string; cue_count: number | null; publication: string | null }>;

  return Response.json({
    ok: true,
    job: {
      id: job.public_id,
      status: job.status,
      stage: job.stage_text,
      progress: job.progress,
      language_detected: job.language_detected,
      language_confidence: job.language_confidence,
      duration_seconds: job.duration_seconds,
      error: job.error_code ? { code: job.error_code, message: job.error_message } : null,
      created_at: job.created_at,
      finished_at: job.finished_at,
      subtitles: subtitles.map((s) => ({
        id: s.id,
        format: s.format,
        language: s.language,
        cue_count: s.cue_count,
        published: s.publication === 'approved',
        download_url: `/api/v1/subtitles/${s.id}/download?format=${s.format}`,
      })),
    },
  });
}
