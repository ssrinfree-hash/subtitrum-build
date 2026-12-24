import { NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonOk, jsonError, rateLimited, reqIp, requireApiUser } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { createJob, userJobCountToday, userActiveJobs } from '@/lib/jobs/queue';
import { getSettingInt } from '@/lib/settings';
import { validateExternalUrl } from '@/lib/ssrf';
import { writeAudit } from '@/lib/audit';

const schema = z.object({
  url: z.string().max(2048),
  language: z.enum(['auto', 'ja', 'zh', 'en']).default('auto'),
  titleName: z.string().max(120).optional(),
  season: z.number().int().min(0).max(999).optional(),
  episode: z.number().int().min(0).max(999).optional(),
  visibility: z.enum(['public', 'unlisted', 'link']).default('link'),
  glossary: z.array(z.object({ term: z.string().max(60), replacement: z.string().max(60) })).max(50).optional(),
  rightsConfirmed: z.literal(true),
});

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'upload', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;
  const user = auth.user;

  const rl = limitIp(reqIp(req), 'upload-url-ip', 15, 60_000);
  if (!rl.ok) return rateLimited(rl);

  const dailyLimit = getSettingInt('daily_job_limit', 10);
  const concurrentLimit = getSettingInt('concurrent_job_limit', 2);
  const intervalSec = getSettingInt('upload_interval_seconds', 60);
  if (user.role === 'user') {
    if (userJobCountToday(user.id) >= dailyLimit) return jsonError(429, 'daily_limit', `Достигнут дневной лимит задач (${dailyLimit})`);
    if (userActiveJobs(user.id) >= concurrentLimit) return jsonError(429, 'concurrent_limit', `Одновременно не более ${concurrentLimit} задач`);
    const { getDb } = await import('@/db');
    const last = getDb().prepare('SELECT created_at FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(user.id) as { created_at: number } | undefined;
    if (last && Date.now() - last.created_at < intervalSec * 1000) {
      const wait = Math.ceil((intervalSec * 1000 - (Date.now() - last.created_at)) / 1000);
      return jsonError(429, 'interval', `Слишком часто: следующая загрузка через ${wait} с`);
    }
  }

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы', parsed.error.issues);

  // SSRF-проверка ссылки до постановки в очередь (полная проверка при скачивании).
  try {
    await validateExternalUrl(parsed.data.url);
  } catch (e) {
    const err = e as Error & { code?: string };
    return jsonError(400, err.code ?? 'bad_url', err.message);
  }

  const idemKey = req.headers.get('idempotency-key')?.slice(0, 100) || undefined;
  const { job, duplicate } = createJob({
    userId: user.id,
    sourceType: 'url',
    sourceUrl: parsed.data.url,
    languageRequested: parsed.data.language,
    titleName: parsed.data.titleName ?? '',
    season: parsed.data.season ?? null,
    episode: parsed.data.episode ?? null,
    visibility: parsed.data.visibility,
    glossary: parsed.data.glossary ?? [],
    rightsConfirmed: true,
    idempotencyKey: idemKey,
  });

  writeAudit(req, user.id, 'job:create', 'transcription_jobs', job.id, { source: 'url', duplicate });
  return jsonOk({ job: { id: job.public_id, status: job.status, stage: job.stage_text }, duplicate }, { status: duplicate ? 200 : 201 });
}
