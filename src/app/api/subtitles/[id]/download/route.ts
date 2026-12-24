import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { buildDownloadUrl } from '@/lib/storage/onlysq';
import { outputFilename } from '@/lib/subtitles/formats';
import { jsonError, reqIp, requireApiUser } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { roleLevel } from '@/lib/auth/session';

/**
 * GET /api/subtitles/[id]/download?format=srt — скачивание субтитров с корректным
 * именем файла [slug]-[episode].[lang].[format] и UTF-8 без BOM.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const rl = limitIp(reqIp(req), 'subtitle-download', 30, 60_000);
  if (!rl.ok) return jsonError(429, 'rate_limited', 'Слишком много скачиваний, подождите минуту');

  const { id } = await ctx.params;
  const url = new URL(req.url);
  const format = (url.searchParams.get('format') ?? 'srt').toLowerCase();

  const db = getDb();
  const sub = db.prepare(`
    SELECT s.*, j.user_id, j.status AS job_status, j.title_name, j.season, j.episode_number, t.slug
    FROM subtitles s
    JOIN transcription_jobs j ON j.id = s.job_id
    LEFT JOIN titles t ON t.id = j.title_id
    WHERE s.id = ?
  `).get(id) as
    | { id: string; job_id: string; language: string; format: string; file_id: string; user_id: string; job_status: string;
        title_name: string | null; season: number | null; episode_number: number | null; slug: string | null }
    | undefined;
  if (!sub) return jsonError(404, 'not_found', 'Субтитры не найдены');

  // Права: до одобрения — только автор и модераторы; после — все.
  const asset = db.prepare('SELECT status FROM subtitle_assets WHERE job_id = ? LIMIT 1').get(sub.job_id) as
    | { status: string } | undefined;
  const approved = asset?.status === 'approved';
  if (!approved) {
    const token = req.cookies.get('st_session')?.value ?? '';
    const { getSessionByToken } = await import('@/lib/auth/session');
    const user = getSessionByToken(token);
    if (!user) return jsonError(403, 'forbidden', 'Субтитры ещё не опубликованы');
    if (user.id !== sub.user_id && roleLevel(user.role) < 30) {
      return jsonError(403, 'forbidden', 'Субтитры ещё не опубликованы');
    }
  }

  // Если просят другой формат той же задачи — найдём его ряд.
  let target = sub;
  if (format !== sub.format) {
    const alt = db.prepare('SELECT * FROM subtitles WHERE job_id = ? AND format = ?').get(sub.job_id, format) as typeof sub | undefined;
    if (alt) target = alt;
    else return jsonError(400, 'bad_format', `Формат ${format} для этих субтитров не собран`);
  }

  const file = db.prepare('SELECT storage_url_enc, mime FROM files WHERE id = ?').get(target.file_id) as
    | { storage_url_enc: string; mime: string } | undefined;
  if (!file) return jsonError(404, 'not_found', 'Файл субтитров недоступен');

  const upstream = buildDownloadUrl(decryptSecret(file.storage_url_enc));
  const res = await fetch(upstream, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok || !res.body) return jsonError(502, 'storage_error', 'Хранилище вернуло ошибку');

  if (approved && format === target.format) {
    db.prepare('UPDATE subtitle_assets SET download_count = download_count + 1 WHERE job_id = ?').run(sub.job_id);
  }

  const filename = outputFilename(
    sub.slug ?? 'subtitrum',
    sub.season,
    sub.episode_number,
    target.language,
    target.format,
  );
  const headers = new Headers();
  headers.set('Content-Type', target.format === 'json' ? 'application/json' : 'text/plain; charset=utf-8');
  headers.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  headers.set('Cache-Control', 'private, max-age=60');

  return new Response(res.body, { status: 200, headers });
}
