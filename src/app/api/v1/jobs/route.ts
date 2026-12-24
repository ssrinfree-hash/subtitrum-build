import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { apiTokenAuth } from '@/lib/auth/apitoken';
import { createJob } from '@/lib/jobs/queue';
import { getSettingBool, getSettingInt } from '@/lib/settings';
import { validateExternalUrl } from '@/lib/ssrf';
import { limitUser } from '@/lib/auth/rate-limit';

const schema = z.object({
  url: z.string().max(2048),
  language: z.enum(['auto', 'ja', 'zh', 'en']).default('auto'),
  titleName: z.string().max(120).optional(),
  visibility: z.enum(['public', 'unlisted', 'link']).default('link'),
  glossary: z.array(z.object({ term: z.string().max(60), replacement: z.string().max(60) })).max(50).optional(),
});

/** POST /api/v1/jobs — создать задачу (scope: upload). Асинхронная модель + Idempotency-Key. */
export async function POST(req: NextRequest) {
  const { jsonError, rateLimited } = await import('@/lib/auth/guard');
  const user = apiTokenAuth(req, 'upload');
  if (!user) return jsonError(401, 'unauthorized', 'Требуется Bearer-токен со scope upload');

  if (!getSettingBool('public_api_enabled', false)) {
    return jsonError(503, 'api_disabled', 'Публичный API временно недоступен');
  }
  const rl = limitUser(user.userId, 'v1-jobs', 10, 3600_000);
  if (!rl.ok) return rateLimited(rl);
  const rlMin = limitUser(user.userId, 'v1-min', 60, 60_000);
  if (!rlMin.ok) return rateLimited(rlMin);

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы', parsed.error.issues);

  try {
    await validateExternalUrl(parsed.data.url);
  } catch (e) {
    const err = e as Error & { code?: string };
    return jsonError(400, err.code ?? 'bad_url', err.message);
  }

  const daily = getSettingInt('daily_job_limit', 10);
  if (user.userId) {
    const { userJobCountToday } = await import('@/lib/jobs/queue');
    if (userJobCountToday(user.userId) >= daily * 2) return jsonError(429, 'daily_limit', 'Дневной лимит API исчерпан');
  }

  const idemKey = req.headers.get('idempotency-key')?.slice(0, 100) || undefined;
  const { job, duplicate } = createJob({
    userId: user.userId,
    sourceType: 'url',
    sourceUrl: parsed.data.url,
    languageRequested: parsed.data.language,
    titleName: parsed.data.titleName ?? '',
    visibility: parsed.data.visibility,
    glossary: parsed.data.glossary ?? [],
    rightsConfirmed: true,
    idempotencyKey: idemKey,
  });

  return Response.json(
    {
      ok: true,
      job: { id: job.public_id, status: job.status, created_at: job.created_at },
      duplicate,
      poll_url: `/api/v1/jobs/${job.public_id}`,
    },
    { status: duplicate ? 200 : 202 },
  );
}

/** GET /api/v1/jobs — список своих задач (scope: read). */
export async function GET(req: NextRequest) {
  const { jsonError } = await import('@/lib/auth/guard');
  const user = apiTokenAuth(req, 'read');
  if (!user) return jsonError(401, 'unauthorized', 'Требуется Bearer-токен со scope read');
  const rows = getDb().prepare(`SELECT public_id, title_name, language_detected, status, progress, created_at, finished_at
    FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`).all(user.userId) as Array<Record<string, unknown>>;
  return Response.json({ ok: true, jobs: rows.map((r) => ({ id: r.public_id, ...r })) });
}
