import { NextRequest } from 'next/server';
import { mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { getDb } from '@/db';
import { getEnv } from '@/config/env';
import { jsonOk, jsonError, rateLimited, reqIp, requireApiUser } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { parseMultipart, MultipartError, detectSignature } from '@/lib/http/multipart';
import { createJob, userJobCountToday, userActiveJobs } from '@/lib/jobs/queue';
import { getSetting, getSettingInt } from '@/lib/settings';
import { log } from '@/lib/logger';
import { writeAudit } from '@/lib/audit';

/**
 * POST /api/uploads — загрузка видеофайла (multipart, потоково на диск).
 * Проверки из ТЗ §10: расширение+MIME, реальная сигнатура, размер, лимиты пользователя,
 * права на контент, идемпотентность (10 мин), SHA-256 дубликаты.
 */

const ALLOWED_EXT = new Set(['mkv', 'mp4', 'avi', 'mov', 'webm', 'm4v', 'ts', 'wmv', 'flv', 'mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'aac']);

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'upload', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;
  const user = auth.user;

  const ip = reqIp(req);
  const rlIp = limitIp(ip, 'upload-ip', 15, 60_000);
  if (!rlIp.ok) return rateLimited(rlIp);

  // Лимиты пользователя из настроек
  const dailyLimit = getSettingInt('daily_job_limit', 10);
  const concurrentLimit = getSettingInt('concurrent_job_limit', 2);
  const intervalSec = getSettingInt('upload_interval_seconds', 60);
  if (user.role === 'user') {
    if (userJobCountToday(user.id) >= dailyLimit) {
      return jsonError(429, 'daily_limit', `Достигнут дневной лимит задач (${dailyLimit}). Повышение лимита — через модератора.`);
    }
    if (userActiveJobs(user.id) >= concurrentLimit) {
      return jsonError(429, 'concurrent_limit', `Одновременно можно обрабатывать не более ${concurrentLimit} задач`);
    }
    const last = getDb().prepare('SELECT created_at FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(user.id) as { created_at: number } | undefined;
    if (last && Date.now() - last.created_at < intervalSec * 1000) {
      const wait = Math.ceil((intervalSec * 1000 - (Date.now() - last.created_at)) / 1000);
      return jsonError(429, 'interval', `Слишком часто: следующая загрузка через ${wait} с`);
    }
  }

  const env = getEnv();
  const maxBytes = parseInt(getSetting('max_file_bytes') || String(env.UPLOAD_MAX_BYTES), 10);
  const srcDir = '/tmp/subtitrum/sources';
  if (!existsSync(srcDir)) await mkdir(srcDir, { recursive: true });

  // Идемпотентность: заголовок Idempotency-Key живёт 10 минут
  const idemKey = req.headers.get('idempotency-key')?.slice(0, 100) || undefined;

  let fields: Record<string, string>;
  let files: Awaited<ReturnType<typeof parseMultipart>>['files'];
  try {
    const result = await parseMultipart(req, { destDir: srcDir, maxFileBytes: maxBytes });
    fields = result.fields;
    files = result.files;
  } catch (e) {
    if (e instanceof MultipartError) return jsonError(400, e.code, e.message);
    return jsonError(400, 'multipart_failed', 'Не удалось разобрать multipart-тело');
  }

  const file = files.find((f) => f.fieldname === 'file');
  if (!file) return jsonError(400, 'no_file', 'Файл не найден в запросе');

  const ext = file.filename.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXT.has(ext)) {
    await unlink(file.path).catch(() => {});
    return jsonError(400, 'bad_extension', `Расширение .${ext} не поддерживается. Разрешены: ${[...ALLOWED_EXT].join(', ')}`);
  }
  const sig = detectSignature(file.path);
  if (!sig) {
    await unlink(file.path).catch(() => {});
    return jsonError(400, 'bad_signature', 'Сигнатура файла не распознана как медиаконтейнер (проверка магических байтов)');
  }

  // Права на контент — обязательный чекбокс
  if (fields.rightsConfirmed !== '1' && fields.rightsConfirmed !== 'true') {
    await unlink(file.path).catch(() => {});
    return jsonError(403, 'rights_required', 'Подтвердите, что у вас есть права на загружаемый контент');
  }

  // SHA-256 считаем потоково по сохранённому файлу.
  const { createHash: ch } = await import('node:crypto');
  const { createReadStream } = await import('node:fs');
  const hash = ch('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(file.path);
    stream.on('data', (chunk: string | Buffer) => hash.update(chunk));
    stream.on('end', () => resolve());
    stream.on('error', reject);
  });
  const sha256 = hash.digest('hex');

  // Дубликат по checksum — предупредить, но не блокировать (пользователь может сознательно перезалить)
  const dupe = getDb().prepare(
    'SELECT public_id FROM transcription_jobs WHERE user_id = ? AND checksum_sha256 = ? ORDER BY created_at DESC LIMIT 1'
  ).get(user.id, sha256) as { public_id: string } | undefined;

  const glossary = parseGlossaryField(fields.glossary);
  const { job, duplicate } = createJob({
    userId: user.id,
    sourceType: 'file',
    localTempPath: file.path,
    originalFilename: file.filename,
    fileSize: file.size,
    checksum: sha256,
    languageRequested: ['auto', 'ja', 'zh', 'en'].includes(fields.language) ? fields.language : 'auto',
    titleName: fields.titleName?.slice(0, 120) ?? '',
    season: intOrNull(fields.season),
    episode: intOrNull(fields.episode),
    visibility: ['public', 'unlisted', 'link'].includes(fields.visibility ?? '') ? (fields.visibility as 'public' | 'unlisted' | 'link') : 'link',
    glossary,
    rightsConfirmed: true,
    idempotencyKey: idemKey,
  });

  writeAudit(req, user.id, 'job:create', 'transcription_jobs', job.id, { source: 'file', duplicate });
  log('jobs').info('file job created', { job_id: job.public_id, size: file.size, sig });

  return jsonOk({
    job: { id: job.public_id, status: job.status, stage: job.stage_text },
    duplicate,
    duplicate_of: dupe?.public_id ?? null,
    signature: sig,
  }, { status: duplicate ? 200 : 201 });
}

function intOrNull(v: string | undefined): number | null {
  if (!v) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= 9999 ? n : null;
}

function parseGlossaryField(raw: string | undefined): Array<{ term: string; replacement: string }> {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as Array<Record<string, unknown>>;
    return arr
      .filter((g) => typeof g?.term === 'string' && g.term.trim())
      .slice(0, 50)
      .map((g) => ({ term: String(g.term).slice(0, 60), replacement: String(g.replacement ?? g.term).slice(0, 60) }));
  } catch {
    return [];
  }
}
