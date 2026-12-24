import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { buildDownloadUrl } from '@/lib/storage/onlysq';
import { jsonError, reqIp, requireApiUser } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { roleLevel } from '@/lib/auth/session';

/**
 * GET /api/files/[id] — прокси скачивания файлов из защищённого облака.
 * upstream URL с ?mode=dl формируется на сервере и НИКОГДА не показывается клиенту
 * (ТЗ §11 шаг 4): домен провайдера не появляется ни в HTML, ни в заголовках ответа.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const rl = limitIp(reqIp(req), 'file-proxy', 30, 60_000);
  if (!rl.ok) return jsonError(429, 'rate_limited', 'Слишком много скачиваний, подождите минуту');

  const { id } = await ctx.params;
  const db = getDb();
  const file = db.prepare('SELECT * FROM files WHERE id = ? AND deleted_at IS NULL').get(id) as
    | { id: string; kind: string; job_id: string | null; mime: string; storage_url_enc: string }
    | undefined;
  if (!file) return jsonError(404, 'not_found', 'Файл не найден');

  // Права: владелец задачи, модератор+, либо опубликованный субтитр для всех.
  const token = req.cookies.get('st_session')?.value ?? '';
  const { getSessionByToken } = await import('@/lib/auth/session');
  const user = getSessionByToken(token);
  let allowed = false;

  if (user) {
    if (roleLevel(user.role) >= 30) allowed = true;
    else if (file.job_id) {
      const job = db.prepare('SELECT user_id, status FROM transcription_jobs WHERE id = ?').get(file.job_id) as
        | { user_id: string; status: string } | undefined;
      if (job && job.user_id === user.id) allowed = true;
    }
  }
  if (!allowed && file.kind === 'subtitle' && file.job_id) {
    const asset = db.prepare('SELECT status FROM subtitle_assets WHERE job_id = ? LIMIT 1').get(file.job_id) as
      | { status: string } | undefined;
    if (asset && asset.status === 'approved') allowed = true;
  }
  if (!allowed) return jsonError(403, 'forbidden', 'Нет доступа к файлу');

  const upstream = buildDownloadUrl(decryptSecret(file.storage_url_enc));
  const res = await fetch(upstream, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) return jsonError(502, 'storage_error', 'Хранилище вернуло ошибку');

  // Прокси-стрим: переопределяем заголовки, чтобы не раскрывать upstream.
  const headers = new Headers();
  headers.set('Content-Type', file.mime || res.headers.get('content-type') || 'application/octet-stream');
  const len = res.headers.get('content-length');
  if (len) headers.set('Content-Length', len);
  if (file.kind === 'subtitle') {
    headers.set('Content-Disposition', 'attachment');
  } else {
    headers.set('Content-Disposition', 'inline');
  }
  headers.set('Cache-Control', 'private, max-age=0');

  return new Response(res.body, { status: 200, headers });
}
