import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { encryptSecret } from '@/lib/crypto';
import { log } from '@/lib/logger';

/**
 * Очередь задач в SQLite (ТЗ §4): атомарный захват задач, идемпотентность,
 * ретраи с экспоненциальной паузой (30 с / 2 мин / 10 мин, максимум 3 попытки).
 * Никаких Redis: один процесс, короткие транзакции.
 */

export type JobStatus =
  | 'queued'
  | 'downloading'
  | 'extracting'
  | 'uploading'
  | 'recognizing'
  | 'assembling'
  | 'pending_review'
  | 'published'
  | 'failed'
  | 'canceled';

export interface JobRow {
  id: string;
  public_id: string;
  user_id: string;
  title_id: string | null;
  episode_id: string | null;
  title_name: string | null;
  season: number | null;
  episode_number: number | null;
  source_type: 'file' | 'url';
  source_url_enc: string | null;
  original_filename: string | null;
  file_size: number | null;
  checksum_sha256: string | null;
  duration_seconds: number | null;
  container: string | null;
  language_requested: string;
  language_detected: string | null;
  language_confidence: number | null;
  status: JobStatus;
  stage_text: string;
  progress: number;
  provider_job_id: string | null;
  provider_request_id: string | null;
  audio_file_id: string | null;
  error_code: string | null;
  error_message: string | null;
  attempts: number;
  next_retry_at: number | null;
  idempotency_key: string | null;
  glossary_json: string | null;
  visibility: string;
  rights_confirmed: number;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  updated_at: number;
}

const RETRY_DELAYS_MS = [30_000, 120_000, 600_000];
const MAX_ATTEMPTS = 3;

export function newPublicId(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export interface CreateJobInput {
  userId: string;
  sourceType: 'file' | 'url';
  sourceUrl?: string;
  localTempPath?: string;
  originalFilename?: string;
  fileSize?: number;
  checksum?: string;
  languageRequested: string;
  titleName: string;
  season?: number | null;
  episode?: number | null;
  titleId?: string | null;
  episodeId?: string | null;
  visibility: 'public' | 'unlisted' | 'link';
  glossary?: Array<{ term: string; replacement: string }>;
  rightsConfirmed: boolean;
  idempotencyKey?: string;
}

export interface CreateJobResult {
  job: JobRow;
  duplicate: boolean;
}

export function createJob(input: CreateJobInput): CreateJobResult {
  const db = getDb();
  const now = Date.now();

  if (input.idempotencyKey) {
    const existing = db.prepare(
      'SELECT j.* FROM idempotency_keys k JOIN transcription_jobs j ON j.id = k.job_id WHERE k.key = ?',
    ).get(input.idempotencyKey) as JobRow | undefined;
    if (existing) return { job: existing, duplicate: true };
  }

  const id = randomUUID();
  const publicId = newPublicId();
  const sourceEnc = input.sourceType === 'url'
    ? encryptSecret(input.sourceUrl ?? '')
    : input.localTempPath
      ? encryptSecret(input.localTempPath)
      : null;

  const run = db.transaction(() => {
    db.prepare(`
      INSERT INTO transcription_jobs (
        id, public_id, user_id, title_id, episode_id, source_type, source_url_enc,
        original_filename, file_size, checksum_sha256, language_requested, status, stage_text,
        glossary_json, visibility, rights_confirmed, idempotency_key, title_name, season, episode_number,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'Ожидание в очереди', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, publicId, input.userId, input.titleId ?? null, input.episodeId ?? null, input.sourceType,
      sourceEnc, input.originalFilename ?? null, input.fileSize ?? null, input.checksum ?? null,
      input.languageRequested,
      JSON.stringify(input.glossary ?? []),
      input.visibility,
      input.rightsConfirmed ? 1 : 0,
      input.idempotencyKey ?? null,
      input.titleName || null,
      input.season ?? null,
      input.episode ?? null,
      now, now,
    );
    if (input.idempotencyKey) {
      db.prepare('INSERT INTO idempotency_keys (key, user_id, job_id, created_at) VALUES (?, ?, ?, ?)')
        .run(input.idempotencyKey, input.userId, id, now);
    }
    db.prepare('INSERT INTO job_events (job_id, stage, status, message, progress, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, 'queued', 'created', 'Задача создана и поставлена в очередь', 0, now);
  });
  run();

  const job = db.prepare('SELECT * FROM transcription_jobs WHERE id = ?').get(id) as JobRow;
  return { job, duplicate: false };
}

/** Атомарный захват задачи: только один вызов получает конкретный id. */
export function claimNext(statuses: JobStatus[] = ['queued'], workerTag = 'app'): JobRow | null {
  const db = getDb();
  const run = db.transaction((): JobRow | null => {
    const placeholders = statuses.map(() => '?').join(',');
    const row = db.prepare(`
      SELECT id FROM transcription_jobs
      WHERE status IN (${placeholders}) AND (next_retry_at IS NULL OR next_retry_at <= ?)
      ORDER BY created_at LIMIT 1
    `).get(...statuses, Date.now()) as { id: string } | undefined;
    if (!row) return null;
    db.prepare("UPDATE transcription_jobs SET status = 'downloading', stage_text = 'Получение файла', updated_at = ? WHERE id = ?")
      .run(Date.now(), row.id);
    const job = db.prepare('SELECT * FROM transcription_jobs WHERE id = ?').get(row.id) as JobRow;
    return job;
  });
  return run();
}

export function getJobById(id: string): JobRow | null {
  return (getDb().prepare('SELECT * FROM transcription_jobs WHERE id = ?').get(id) as JobRow | undefined) ?? null;
}

export function getJobByPublicId(publicId: string): JobRow | null {
  return (getDb().prepare('SELECT * FROM transcription_jobs WHERE public_id = ?').get(publicId) as JobRow | undefined) ?? null;
}

export function setJobStatus(jobId: string, status: JobStatus, stageText: string, progress: number): void {
  getDb().prepare('UPDATE transcription_jobs SET status = ?, stage_text = ?, progress = ?, updated_at = ? WHERE id = ?')
    .run(status, stageText, Math.round(progress), Date.now(), jobId);
  appendEvent(jobId, stageText, status, undefined, progress);
}

export function appendEvent(jobId: string, stage: string, status: string, message?: string, progress?: number): void {
  getDb().prepare('INSERT INTO job_events (job_id, stage, status, message, progress, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(jobId, stage, status, message ?? null, progress != null ? Math.round(progress) : null, Date.now());
}

export function setJobFields(jobId: string, fields: Partial<Record<string, unknown>>): void {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const setSql = keys.map((k) => `${k} = ?`).join(', ');
  getDb().prepare(`UPDATE transcription_jobs SET ${setSql}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => fields[k]), Date.now(), jobId);
}

/** Ошибка задачи: ретрай с экспоненциальной паузой или окончательный провал. */
export function failJob(job: JobRow, code: string, message: string, retryable = true): void {
  const db = getDb();
  const attempts = job.attempts + 1;
  if (retryable && attempts < MAX_ATTEMPTS) {
    const delay = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)]!;
    db.prepare(`
      UPDATE transcription_jobs
      SET status = 'queued', attempts = ?, next_retry_at = ?, error_code = ?, error_message = ?,
          stage_text = 'Повторная попытка', progress = 0, updated_at = ?
      WHERE id = ?
    `).run(attempts, Date.now() + delay, code, message.slice(0, 500), Date.now(), job.id);
    appendEvent(job.id, 'error', 'retry', `${code}: ${message} (попытка ${attempts} из ${MAX_ATTEMPTS}, повтор через ${Math.round(delay / 1000)} с)`);
    log('queue').warn('job retry scheduled', { job_id: job.public_id, code, attempts });
  } else {
    db.prepare(`
      UPDATE transcription_jobs
      SET status = 'failed', attempts = ?, error_code = ?, error_message = ?, finished_at = ?, updated_at = ?
      WHERE id = ?
    `).run(attempts, code, message.slice(0, 500), Date.now(), Date.now(), job.id);
    appendEvent(job.id, 'error', 'failed', `${code}: ${message}`);
    log('queue').error('job failed', { job_id: job.public_id, code });
  }
}

export function cancelJob(jobId: string, byUserId: string | null, isAdmin: boolean): boolean {
  const db = getDb();
  const job = getJobById(jobId);
  if (!job) return false;
  const cancellable: JobStatus[] = ['queued', 'downloading', 'extracting', 'uploading', 'recognizing', 'assembling'];
  if (!cancellable.includes(job.status)) return false;
  if (!isAdmin && job.user_id !== byUserId) return false;
  db.prepare("UPDATE transcription_jobs SET status = 'canceled', stage_text = 'Отменено', finished_at = ?, updated_at = ? WHERE id = ?")
    .run(Date.now(), Date.now(), jobId);
  appendEvent(jobId, 'cancel', 'canceled', 'Задача отменена пользователем или администратором');
  return true;
}

export function retryJobAdmin(jobId: string): boolean {
  const db = getDb();
  const job = getJobById(jobId);
  if (!job || !['failed', 'canceled'].includes(job.status)) return false;
  db.prepare("UPDATE transcription_jobs SET status = 'queued', attempts = 0, next_retry_at = NULL, error_code = NULL, error_message = NULL, stage_text = 'Повторный запуск администратором', updated_at = ? WHERE id = ?")
    .run(Date.now(), jobId);
  appendEvent(jobId, 'retry', 'queued', 'Повторный запуск администратором');
  return true;
}

export function activeJobCount(): number {
  const row = getDb().prepare(`
    SELECT COUNT(*) AS c FROM transcription_jobs
    WHERE status IN ('downloading','extracting','uploading','recognizing','assembling')
  `).get() as { c: number };
  return row.c;
}

export function queuedJobCount(): number {
  const row = getDb().prepare("SELECT COUNT(*) AS c FROM transcription_jobs WHERE status = 'queued'").get() as { c: number };
  return row.c;
}

export function jobEvents(jobId: string, limit = 100) {
  return getDb().prepare('SELECT * FROM job_events WHERE job_id = ? ORDER BY id DESC LIMIT ?').all(jobId, limit) as Array<{
    id: number; stage: string; status: string; message: string | null; progress: number | null; created_at: number;
  }>;
}

export function userJobCountToday(userId: string): number {
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const row = getDb().prepare('SELECT COUNT(*) AS c FROM transcription_jobs WHERE user_id = ? AND created_at >= ?')
    .get(userId, dayStart.getTime()) as { c: number };
  return row.c;
}

export function userActiveJobs(userId: string): number {
  const row = getDb().prepare(`
    SELECT COUNT(*) AS c FROM transcription_jobs
    WHERE user_id = ? AND status IN ('queued','downloading','extracting','uploading','recognizing','assembling')
  `).get(userId) as { c: number };
  return row.c;
}
