import { NextRequest } from 'next/server';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { getDb } from '@/db';
import { safeEqual } from '@/lib/crypto';
import { getJobByPublicId, getJobById, setJobFields, setJobStatus, appendEvent } from '@/lib/jobs/queue';
import { assembleJob, cleanupTmp } from '@/lib/jobs/worker';
import { parseResponse, type DGResponse } from '@/lib/deepgram';
import { getEnv } from '@/config/env';
import { log } from '@/lib/logger';

/**
 * POST /api/webhooks/deepgram — защищённый callback движка распознавания (ТЗ §11 шаг 6):
 *  - секрет в query (?secret=...);
 *  - задача должна существовать и быть в статусе recognizing;
 *  - идемпотентность: повторный callback для завершённой задачи игнорируется;
 *  - результат сохраняется во временный файл (не в SQLite) и передаётся в сборку.
 */
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const env = getEnv();
  const url = new URL(req.url);
  const secret = url.searchParams.get('secret') ?? '';
  if (!env.DEEPGRAM_CALLBACK_SECRET || !safeEqual(secret, env.DEEPGRAM_CALLBACK_SECRET)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const jobPublicId = url.searchParams.get('job') ?? '';
  const job = getJobByPublicId(jobPublicId);
  if (!job) return new Response('Unknown job', { status: 404 });

  // Идемпотентность: обрабатываем только задачи в распознавании.
  if (job.status !== 'recognizing') {
    log('webhook').info('duplicate/late callback ignored', { job_id: job.public_id, status: job.status });
    return Response.json({ ok: true, ignored: true });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  const result = parseResponse(raw as Record<string, unknown>);
  if (!result.requestId || !getJobById(job.id)) {
    return new Response('Bad payload', { status: 400 });
  }

  try {
    if (!existsSync('/tmp/subtitrum/results')) await mkdir('/tmp/subtitrum/results', { recursive: true });
    const path = `/tmp/subtitrum/results/${job.id}.json`;
    await writeFile(path, JSON.stringify(raw), 'utf8');

    setJobFields(job.id, {
      provider_request_id: result.requestId,
      next_retry_at: null,
      status: 'assembling',
      stage_text: 'Сборка субтитров',
      progress: 85,
    });
    appendEvent(job.id, 'webhook', 'received', `Результат получен (${Math.round(result.duration)} с аудио)`, 85);
    log('webhook').info('callback accepted', { job_id: job.public_id, request_id: result.requestId });

    await assembleJob(job, result);
    unlink(path).catch(() => {});
    return Response.json({ ok: true });
  } catch (e) {
    log('webhook').error('callback processing failed', { job_id: job.public_id, error: (e as Error).message });
    setJobStatus(job.id, 'failed', 'Ошибка сборки', 0);
    cleanupTmp(job.id);
    return new Response('Processing error', { status: 500 });
  }
}
