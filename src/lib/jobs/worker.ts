import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { getEnv, appUrl } from '@/config/env';
import { decryptSecret, encryptSecret, sha256Hex } from '@/lib/crypto';
import { log } from '@/lib/logger';
import { ffprobeJson, extractAudio, audioHasSignal, setExtractProgressHandler } from '@/lib/ffmpeg';
import { downloadToFile } from '@/lib/ssrf';
import { uploadFile } from '@/lib/storage/onlysq';
import { getDeepgramCredential } from '@/lib/providers';
import { submitWithCallback, fetchSync, callbackUrl, callbackSecret, type DGResponse } from '@/lib/deepgram';
import { buildCues, applyGlossary, guessLanguage, type DGUtterance, type Cue } from '@/lib/subtitles/cue-builder';
import { serialize, outputFilename, mimeFor, SUBTITLE_FORMATS, type SubtitleFormat } from '@/lib/subtitles/formats';
import { getSetting, getSettingBool } from '@/lib/settings';
import { notify, notifyModerators } from '@/lib/notifications';
import { roleLevel } from '@/lib/auth/session';
import {
  claimNext, failJob, getJobById, setJobFields, setJobStatus, appendEvent,
  type JobRow,
} from './queue';

/**
 * Воркер транскрипции. Работает внутри процесса приложения (ТЗ §4), захватывает
 * задачи атомарно, держит не более WORKER_CONCURRENCY активных задач.
 * При memory > 420 MB перестаёт брать новые задачи и пишет предупреждение (ТЗ §18).
 * Все временные файлы — /tmp/subtitrum/<jobId>/…, удаляются после завершения/ошибки.
 */

const TMP_ROOT = '/tmp/subtitrum';
const RESULT_ROOT = '/tmp/subtitrum/results';
const MEMORY_GUARD_BYTES = 420 * 1024 * 1024;
const CALLBACK_TIMEOUT_MS = 30 * 60 * 1000;

let started = false;

export function startWorker(): void {
  const g = globalThis as unknown as { __subtitrum_worker?: boolean };
  if (g.__subtitrum_worker) return;
  g.__subtitrum_worker = true;

  const env = getEnv();
  const maxConcurrent = Math.max(1, env.WORKER_CONCURRENCY);
  let inFlight = 0;

  const logger = log('worker');
  logger.info('worker started', { max_concurrent: maxConcurrent });

  setInterval(() => {
    try {
      fallbackForStalledCallbacks();
      const rss = process.memoryUsage().rss;
      if (rss > MEMORY_GUARD_BYTES) {
        logger.warn('memory guard: пропуск новых задач', { rss_mb: Math.round(rss / 1048576) });
        return;
      }
      // Сборка результатов callback'ов происходит в webhook-обработчике;
      // воркер забирает только новые задачи.
      if (inFlight >= maxConcurrent) return;
      if (queuedCount() === 0) return;
      if (!deepgramKeyPresent()) return; // ключ не настроен — задачи ждут в очереди
      const job = claimNext(['queued']);
      if (!job) return;
      inFlight++;
      void runPipeline(job)
        .catch((e) => {
          logger.error('pipeline error', { job_id: job.public_id, error: (e as Error).message });
          try {
            failJob(job, 'pipeline_error', (e as Error).message);
          } catch { /* уже финализирована */ }
        })
        .finally(() => { inFlight--; });
    } catch (e) {
      logger.error('tick error', { error: (e as Error).message });
    }
  }, 2000);

  started = true;
}

export function workerStarted(): boolean {
  // Флаг глобальный: route handlers и instrumentation живут в разных модульных графах.
  const g = globalThis as unknown as { __subtitrum_worker?: boolean };
  return g.__subtitrum_worker === true;
}

function queuedCount(): number {
  return (getDb().prepare("SELECT COUNT(*) AS c FROM transcription_jobs WHERE status = 'queued' AND (next_retry_at IS NULL OR next_retry_at <= ?)").get(Date.now()) as { c: number }).c;
}

function deepgramKeyPresent(): boolean {
  try {
    return Boolean(getDeepgramCredential().key);
  } catch {
    return false;
  }
}

function tmpDirFor(jobId: string): string {
  const dir = `${TMP_ROOT}/${jobId}`;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function extOf(filename: string): string {
  const m = filename.match(/\.([A-Za-z0-9]{1,5})$/);
  return m ? m[1]!.toLowerCase() : 'bin';
}

/** Полный pipeline: download → probe → extract → upload → recognize (callback/sync). */
async function runPipeline(job: JobRow): Promise<void> {
  const env = getEnv();
  const dir = tmpDirFor(job.id);
  setJobFields(job.id, { started_at: job.started_at ?? Date.now(), attempts: job.attempts + 1 });

  // Шаг 1. Получение файла
  setJobStatus(job.id, 'downloading', 'Получение файла', 5);
  let srcPath: string;
  if (job.source_type === 'file') {
    srcPath = job.source_url_enc ? decryptSecret(job.source_url_enc) : '';
    if (!srcPath || !existsSync(srcPath)) {
      failJob(job, 'source_missing', 'Исходный файл не найден во временном хранилище (вероятно, перезапуск процесса). Загрузите файл заново.', false);
      return;
    }
  } else {
    srcPath = `${dir}/source.${extOf(job.original_filename ?? 'video.mkv')}`;
    const maxBytes = parseInt(getSetting('max_file_bytes') || String(env.UPLOAD_MAX_BYTES), 10);
    try {
      await downloadToFile(decryptSecret(job.source_url_enc ?? ''), { destPath: srcPath, maxBytes });
    } catch (e) {
      const err = e as Error & { code?: string };
      const retryable = ['http_error', 'download_failed', 'dns_fail'].includes(err.code ?? '');
      failJob(job, err.code ?? 'download_failed', err.message, retryable);
      return;
    }
    setJobFields(job.id, { file_size: (await import('node:fs')).statSync(srcPath).size });
  }

  // Шаг 2. Анализ (ffprobe)
  setJobStatus(job.id, 'downloading', 'Анализ файла', 12);
  let probe;
  try {
    probe = await ffprobeJson(srcPath);
  } catch {
    failJob(job, 'probe_failed', 'Не удалось прочитать контейнер файла — файл повреждён или это не медиа', false);
    return;
  }
  const maxDuration = parseInt(getSetting('max_duration_seconds') || String(env.MAX_VIDEO_DURATION_SECONDS), 10);
  if (!probe.hasAudio) {
    failJob(job, 'no_audio_stream', 'В файле не найдена аудиодорожка', false);
    return;
  }
  if (probe.durationSeconds > maxDuration) {
    failJob(job, 'too_long', `Длительность файла (${Math.round(probe.durationSeconds / 60)} мин) превышает лимит ${Math.round(maxDuration / 60)} мин`, false);
    return;
  }
  setJobFields(job.id, {
    duration_seconds: probe.durationSeconds,
    container: probe.container,
    has_audio: 1,
    audio_language_track: probe.audioLanguage,
  });

  // Шаг 3. Извлечение аудио
  setJobStatus(job.id, 'extracting', 'Извлечение аудио', 15);
  const audioPath = `${dir}/audio.opus`;
  setExtractProgressHandler((pct) => {
    setJobFields(job.id, { progress: Math.round(15 + pct * 0.45) });
  });
  try {
    await extractAudio(srcPath, audioPath);
  } catch (e) {
    failJob(job, 'extract_failed', `Ошибка извлечения аудио: ${(e as Error).message.slice(0, 200)}`);
    return;
  } finally {
    setExtractProgressHandler(null);
  }
  // Исходник больше не нужен (он был временным)
  unlink(srcPath).catch(() => {});

  if (!(await audioHasSignal(audioPath))) {
    failJob(job, 'silent_audio', 'Аудиодорожка не содержит звука (тишина)', false);
    return;
  }

  // Шаг 4. Загрузка аудио в защищённое облако
  setJobStatus(job.id, 'uploading', 'Загрузка во внутреннее облако', 62);
  let stored;
  try {
    stored = await uploadFile(audioPath, 'audio/ogg');
  } catch (e) {
    failJob(job, 'upload_failed', (e as Error).message);
    return;
  }
  const audioFileId = randomUUID();
  getDb().prepare(`
    INSERT INTO files (id, kind, job_id, mime, size, duration_seconds, checksum_sha256, storage_url_enc, storage_key, created_at)
    VALUES (?, 'audio', ?, 'audio/ogg', ?, ?, ?, ?, ?, ?)
  `).run(audioFileId, job.id, stored.size, probe.durationSeconds, sha256Hex(await readFile(audioPath)), encryptSecret(stored.url), stored.fileId, Date.now());
  setJobFields(job.id, { audio_file_id: audioFileId });
  unlink(audioPath).catch(() => {});

  // Шаг 5. Запрос в движок распознавания
  setJobStatus(job.id, 'recognizing', 'Распознавание речи', 80);
  const glossary = safeParseGlossary(job.glossary_json);
  const terms = glossary.map((g) => g.term).filter(Boolean).slice(0, 50);
  const isPublicAppUrl = !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(appUrl());
  const plainAudioUrl = stored.url; // ссылка не отдаётся клиенту — только движку

  if (isPublicAppUrl && callbackSecret()) {
    const cb = `${callbackUrl()}?secret=${encodeURIComponent(callbackSecret())}&job=${encodeURIComponent(job.public_id)}`;
    try {
      const requestId = await submitWithCallback({
        audioUrl: plainAudioUrl,
        language: job.language_requested,
        callbackUrl: cb,
        glossaryTerms: terms,
      });
      setJobFields(job.id, { provider_request_id: requestId, provider_job_id: requestId, next_retry_at: Date.now() + CALLBACK_TIMEOUT_MS });
      appendEvent(job.id, 'recognizing', 'submitted', 'Отправлено в движок, ожидание callback', 80);
      // Завершение придёт в /api/webhooks/deepgram; если через 30 мин тишина — fallback sync.
      return;
    } catch (e) {
      const err = e as Error & { code?: string };
      const retryable = ['dg_429', 'dg_500', 'dg_502', 'dg_503', 'dg_0'].includes(err.code ?? '');
      failJob(job, err.code ?? 'submit_failed', err.message, retryable);
      return;
    }
  }

  // Локальный режим без публичного URL: синхронное распознавание.
  try {
    const result = await fetchSync({ audioUrl: plainAudioUrl, language: job.language_requested, glossaryTerms: terms, timeoutMs: 30 * 60 * 1000 });
    setJobFields(job.id, { provider_request_id: result.requestId });
    setJobStatus(job.id, 'assembling', 'Сборка субтитров', 85);
    await assembleJob(job, result);
  } catch (e) {
    const err = e as Error & { code?: string };
    const retryable = ['dg_429', 'dg_500', 'dg_502', 'dg_503', 'dg_0'].includes(err.code ?? '');
    failJob(job, err.code ?? 'recognize_failed', err.message, retryable);
  }
}

/** Fallback: callback не пришёл за 30 минут → синхронный запрос по request id-фоллбеку. */
function fallbackForStalledCallbacks(): void {
  const db = getDb();
  const stalled = db.prepare(`
    SELECT * FROM transcription_jobs
    WHERE status = 'recognizing' AND next_retry_at IS NOT NULL AND next_retry_at <= ?
    LIMIT 2
  `).all(Date.now()) as JobRow[];
  for (const job of stalled) {
    log('worker').warn('callback timeout, sync fallback', { job_id: job.public_id });
    // Поставим паузу заранее, чтобы не зациклиться на повторных sync-запросах.
    setJobFields(job.id, { next_retry_at: Date.now() + 30 * 60 * 1000 });
    void (async () => {
      try {
        // sync fallback: аудио уже в облаке, повторно распознаём по URL.
        const audioFile = db.prepare('SELECT storage_url_enc FROM files WHERE id = ?').get(job.audio_file_id) as { storage_url_enc: string } | undefined;
        if (!audioFile) { failJob(job, 'audio_missing', 'Аудиофайл недоступен для повторного распознавания', false); return; }
        const glossary = safeParseGlossary(job.glossary_json);
        const result2 = await fetchSync({ audioUrl: decryptSecret(audioFile.storage_url_enc), language: job.language_requested, glossaryTerms: glossary.map((g) => g.term), timeoutMs: 30 * 60 * 1000 });
        setJobStatus(job.id, 'assembling', 'Сборка субтитров', 85);
        await assembleJob(job, result2);
      } catch (e) {
        failJob(job, 'fallback_failed', (e as Error).message);
      }
    })();
  }
}

export function safeParseGlossary(json: string | null): Array<{ term: string; replacement: string }> {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as Array<{ term?: string; replacement?: string }>;
    return arr.filter((g) => g && g.term).map((g) => ({ term: String(g.term ?? ''), replacement: String(g.replacement ?? g.term ?? '') }));
  } catch {
    return [];
  }
}

/** Сборка субтитров из результата движка (шаг 7) + публикация/модерация (шаг 8). */
export async function assembleJob(job: JobRow, result: DGResponse): Promise<void> {
  const db = getDb();
  const env = getEnv();
  const dir = tmpDirFor(job.id);

  const autoChecks: string[] = [];
  const utterances = result.utterances;
  if (!utterances.length && !result.transcript.trim()) {
    failJob(job, 'empty_transcript', 'Транскрипция пуста — в аудио не обнаружена речь. Проверьте дорожку и язык.', false);
    return;
  }

  // Язык: приоритет у распознанного движком, иначе эвристика.
  let language = job.language_requested;
  let langConfidence = result.confidence ?? 0;
  if (job.language_requested === 'auto') {
    const detected = result.detectedLanguage ?? guessLanguage(result.transcript).language;
    language = detected.startsWith('zh') ? 'zh' : detected === 'multi' ? guessLanguage(result.transcript).language : detected;
    langConfidence = Math.max(langConfidence, guessLanguage(result.transcript).confidence);
  }
  if (langConfidence < 0.6 && language !== 'unknown') autoChecks.push('low_confidence');

  setJobStatus(job.id, 'assembling', 'Сборка субтитров', 85);
  const glossary = safeParseGlossary(job.glossary_json);
  const cues: Cue[] = applyGlossary(buildCues(utterances as DGUtterance[], { language }), glossary);

  // Заголовок/эпизод: создать тайтл при необходимости
  const titleId = job.title_id ?? (await ensureTitleForJob(job));
  const episodeId = job.episode_id ?? (titleId ? await ensureEpisodeForJob(job, titleId, Math.round(probeDuration(result))) : null);

  const slug = titleId ? (db.prepare('SELECT slug FROM titles WHERE id = ?').get(titleId) as { slug: string } | undefined)?.slug ?? 'untitled' : 'untitled';
  void slug;

  // Сборка файлов форматов
  const subtitleIds: string[] = [];
  let canonicalSubtitleId = '';
  for (const fmt of SUBTITLE_FORMATS) {
    const content = serialize(fmt as SubtitleFormat, cues, utterances as DGUtterance[], `${env.APP_NAME} — ${slug}`);
    const tmpPath = `${dir}/${fmt}.out`;
    await writeFile(tmpPath, content, 'utf8');
    let stored;
    try {
      stored = await uploadFile(tmpPath, mimeFor(fmt));
    } catch (e) {
      failJob(job, 'subtitle_upload_failed', (e as Error).message);
      return;
    }
    unlink(tmpPath).catch(() => {});
    const fileId = randomUUID();
    db.prepare(`
      INSERT INTO files (id, kind, job_id, mime, size, checksum_sha256, storage_url_enc, storage_key, created_at)
      VALUES (?, 'subtitle', ?, ?, ?, ?, ?, ?, ?)
    `).run(fileId, job.id, mimeFor(fmt), Buffer.byteLength(content, 'utf8'), sha256Hex(content), encryptSecret(stored.url), stored.fileId, Date.now());
    const subId = randomUUID();
    db.prepare(`
      INSERT INTO subtitles (id, job_id, language, format, file_id, cue_count, is_original, checksum_sha256, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(subId, job.id, language, fmt, fileId, cues.length, sha256Hex(content), Date.now());
    subtitleIds.push(subId);
    if (fmt === 'srt') canonicalSubtitleId = subId;
  }

  // Публикация: trusted без предмодерации, остальные — на проверку
  const premoderation = getSettingBool('premoderation', true);
  const user = db.prepare('SELECT role, status FROM users WHERE id = ?').get(job.user_id) as { role: string; status: string } | undefined;
  const canSkipModeration = Boolean(user && roleLevel(user.role) >= 20 && !premoderation);
  const assetStatus = canSkipModeration ? 'approved' : 'pending_review';
  if (!canSkipModeration) autoChecks.push('premoderation');

  const assetId = randomUUID();
  const now = Date.now();
  db.prepare(`
    INSERT INTO subtitle_assets (id, job_id, subtitle_id, title_id, episode_id, language, cue_count, status, published_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(assetId, job.id, canonicalSubtitleId, titleId, episodeId, language, cues.length, assetStatus, canSkipModeration ? now : null, now, now);

  if (!canSkipModeration) {
    db.prepare(`
      INSERT INTO moderation_queue (id, job_id, subtitle_id, reason, reason_code, status, priority, created_at)
      VALUES (?, ?, ?, 'auto', ?, 'pending', ?, ?)
    `).run(randomUUID(), job.id, canonicalSubtitleId, autoChecks.includes('low_confidence') ? 'low_confidence' : 'premoderation', autoChecks.includes('low_confidence') ? 3 : 5, now);
    notifyModerators({
      type: 'moderation',
      title: 'Новая задача на модерации',
      body: `Задача ${job.public_id} ожидает проверки`,
      link: '/moderation',
    });
  }

  setJobFields(job.id, {
    language_detected: language,
    language_confidence: langConfidence,
    status: assetStatus === 'approved' ? 'published' : 'pending_review',
    stage_text: assetStatus === 'approved' ? 'Опубликовано' : 'Ожидает модерации',
    progress: 100,
    finished_at: now,
  });
  appendEvent(job.id, 'assembling', 'done', `Собрано ${cues.length} cue, форматов: ${SUBTITLE_FORMATS.length}, язык: ${language}`, 100);

  notify(job.user_id, 'job', assetStatus === 'approved' ? 'Субтитры опубликованы' : 'Субтитры готовы, ожидание модерации',
    assetStatus === 'approved'
      ? 'Субтитры по вашей задаче готовы и доступны для скачивания.'
      : 'Субтитры по вашей задаче готовы и отправлены на модерацию. Мы уведомим вас о решении.',
    `/dashboard/uploads/${job.public_id}`);

  cleanupTmp(job.id);
}

function probeDuration(result: DGResponse): number {
  return result.duration || 0;
}

function slugify(s: string): string {
  return s.toLowerCase()
    .replace(/[^a-z0-9а-яё\u0400-\u04ff\u3040-\u30ff\u4e00-\u9fff]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'title';
}

async function ensureTitleForJob(job: JobRow): Promise<string | null> {
  const db = getDb();
  if (job.title_id) return job.title_id;
  const name = job.title_name || `Тайтл ${job.public_id}`;
  const slug = slugify(name);
  const existing = db.prepare('SELECT id FROM titles WHERE slug = ?').get(slug) as { id: string } | undefined;
  if (existing) return existing.id;
  const id = randomUUID();
  const now = Date.now();
  db.prepare(`
    INSERT INTO titles (id, slug, name_ru, name_original, type, created_by, status, created_at, updated_at)
    VALUES (?, ?, ?, NULL, 'tv', ?, 'active', ?, ?)
  `).run(id, slug, name, job.user_id, now, now);
  return id;
}

async function ensureEpisodeForJob(job: JobRow, titleId: string, durationSeconds: number): Promise<string | null> {
  const db = getDb();
  if (job.episode_id) return job.episode_id;
  const season = job.season ?? 1;
  const episodeNumber = job.episode_number ?? 1;
  const existing = db.prepare('SELECT id FROM episodes WHERE title_id = ? AND season = ? AND episode_number = ?')
    .get(titleId, season, episodeNumber) as { id: string } | undefined;
  if (existing) return existing.id;
  const id = randomUUID();
  db.prepare(`
    INSERT INTO episodes (id, title_id, season, episode_number, name, duration_seconds, status, created_at)
    VALUES (?, ?, ?, ?, NULL, ?, 'active', ?)
  `).run(id, titleId, season, episodeNumber, durationSeconds || null, Date.now());
  return id;
}

export function cleanupTmp(jobId: string): void {
  const dir = `${TMP_ROOT}/${jobId}`;
  if (existsSync(dir)) {
    import('node:fs').then((fs) => fs.rmSync(dir, { recursive: true, force: true }));
  }
  const resultFile = `${RESULT_ROOT}/${jobId}.json`;
  unlink(resultFile).catch(() => {});
}
