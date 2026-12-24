import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { apiTokenAuth } from '@/lib/auth/apitoken';

/** GET /api/v1/subtitles/:id — метаданные субтитра (scope: read). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { jsonError } = await import('@/lib/auth/guard');
  const user = apiTokenAuth(req, 'read');
  if (!user) return jsonError(401, 'unauthorized', 'Требуется Bearer-токен со scope read');

  const { id } = await ctx.params;
  const row = getDb().prepare(`
    SELECT s.id, s.format, s.language, s.cue_count, s.created_at, j.user_id, a.status AS publication
    FROM subtitles s JOIN transcription_jobs j ON j.id = s.job_id
    LEFT JOIN subtitle_assets a ON a.subtitle_id = s.id
    WHERE s.id = ?
  `).get(id) as { id: string; format: string; language: string; cue_count: number | null; created_at: number; user_id: string; publication: string | null } | undefined;
  if (!row || row.user_id !== user.userId) return jsonError(404, 'not_found', 'Субтитры не найдены');

  return Response.json({
    ok: true,
    subtitle: {
      id: row.id,
      format: row.format,
      language: row.language,
      cue_count: row.cue_count,
      published: row.publication === 'approved',
      created_at: row.created_at,
      download_url: `/api/v1/subtitles/${row.id}/download?format=${row.format}`,
    },
  });
}
