import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { buildDownloadUrl } from '@/lib/storage/onlysq';
import { outputFilename } from '@/lib/subtitles/formats';
import { apiTokenAuth } from '@/lib/auth/apitoken';
import { limitUser } from '@/lib/auth/rate-limit';

/** GET /api/v1/subtitles/:id/download?format=srt — скачивание (scope: download). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { jsonError, rateLimited } = await import('@/lib/auth/guard');
  const user = apiTokenAuth(req, 'download');
  if (!user) return jsonError(401, 'unauthorized', 'Требуется Bearer-токен со scope download');
  const rl = limitUser(user.userId, 'v1-download', 30, 60_000);
  if (!rl.ok) return rateLimited(rl);

  const { id } = await ctx.params;
  const url = new URL(req.url);
  const wantedFormat = (url.searchParams.get('format') ?? 'srt').toLowerCase();

  const db = getDb();
  const base = db.prepare(`
    SELECT s.*, j.user_id FROM subtitles s JOIN transcription_jobs j ON j.id = s.job_id WHERE s.job_id = ?
    ORDER BY CASE s.format WHEN 'srt' THEN 0 ELSE 1 END LIMIT 1
  `).get(id) as { job_id: string; user_id: string } | undefined;
  // id может быть как id субтитра, так и id задачи — принимаем оба.
  const sub = getDb().prepare('SELECT * FROM subtitles WHERE id = ? OR job_id = ? ORDER BY id LIMIT 1')
    .get(id, (base?.job_id ?? id)) as
    | { id: string; job_id: string; language: string; format: string; file_id: string; is_original: number }
    | undefined;
  if (!sub) return jsonError(404, 'not_found', 'Субтитры не найдены');

  const job = getDb().prepare('SELECT user_id FROM transcription_jobs WHERE id = ?').get(sub.job_id) as { user_id: string } | undefined;
  if (!job || job.user_id !== user.userId) return jsonError(404, 'not_found', 'Субтитры не найдены');

  let target = sub;
  if (wantedFormat !== sub.format) {
    const alt = db.prepare('SELECT * FROM subtitles WHERE job_id = ? AND format = ?').get(sub.job_id, wantedFormat) as typeof sub | undefined;
    if (alt) target = alt;
    else return jsonError(400, 'bad_format', `Формат ${wantedFormat} не собран для этой задачи`);
  }
  const file = db.prepare('SELECT storage_url_enc FROM files WHERE id = ?').get(target.file_id) as { storage_url_enc: string } | undefined;
  if (!file) return jsonError(404, 'not_found', 'Файл недоступен');

  const title = db.prepare('SELECT t.slug, j.season, j.episode_number FROM transcription_jobs j LEFT JOIN titles t ON t.id = j.title_id WHERE j.id = ?')
    .get(sub.job_id) as { slug: string | null; season: number | null; episode_number: number | null } | undefined;

  const upstream = buildDownloadUrl(decryptSecret(file.storage_url_enc));
  const res = await fetch(upstream, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok || !res.body) return jsonError(502, 'storage_error', 'Хранилище вернуло ошибку');

  const filename = outputFilename(title?.slug ?? 'subtitrum', title?.season ?? null, title?.episode_number ?? null, target.language, target.format);
  return new Response(res.body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
