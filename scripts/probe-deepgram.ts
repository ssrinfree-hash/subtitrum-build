/**
 * probe-deepgram.ts — ручной пробинг лимитов движка распознавания (ТЗ §19).
 * В production автоматически НЕ запускается. Ключ берётся из DEEPGRAM_API_KEY (env/админка).
 *
 *   DEEPGRAM_API_KEY=... npm run probe:deepgram -- --audio /path/ja120.opus --models nova-3,nova-2
 *
 * Ограничения (жёстко): ≤5 параллельных запросов, ≤120 с аудио на тест,
 * логируются только метаданные (коды, латентность, счётчики), ключ не коммитится и не печатается.
 */
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

interface Args {
  audio?: string;
  models: string[];
  concurrencyProbe: boolean;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const get = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    audio: get('--audio'),
    models: (get('--models') ?? 'nova-3,nova-2').split(','),
    concurrencyProbe: argv.includes('--concurrency'),
  };
}

function apiKey(): string {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) {
    console.error('Нужен DEEPGRAM_API_KEY в окружении (ключ не читается из файлов и не печатается).');
    process.exit(1);
  }
  return key;
}

const BASE = process.env.DEEPGRAM_BASE_URL || 'https://api.deepgram.com';

async function timedFetch(path: string, init?: RequestInit): Promise<{ status: number; json: unknown; ms: number }> {
  const t0 = Date.now();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Token ${apiKey()}`, ...(init?.headers as Record<string, string> | undefined) },
    signal: AbortSignal.timeout(600_000),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, ms: Date.now() - t0 };
}

async function probeAuth(): Promise<void> {
  const { status, ms } = await timedFetch('/v1/projects');
  console.log(JSON.stringify({ probe: 'auth', status, ms }));
}

async function probeModels(): Promise<void> {
  const { status, json, ms } = await timedFetch('/v1/models');
  if (status !== 200) {
    console.log(JSON.stringify({ probe: 'models', status, ms }));
    return;
  }
  const j = json as { stt?: Array<Record<string, unknown>> };
  const families = new Map<string, Set<string>>();
  for (const m of j.stt ?? []) {
    const fam = String(m.canonical_name ?? m.name);
    const set = families.get(fam) ?? new Set<string>();
    for (const l of (m.languages as string[] | undefined) ?? []) set.add(l);
    families.set(fam, set);
  }
  for (const [fam, langs] of families) {
    const interesting = [...langs].filter((l) => ['ja', 'zh', 'zh-CN', 'zh-Hans', 'zh-Hant', 'en', 'multi'].includes(l));
    console.log(JSON.stringify({ probe: 'models', family: fam, lang_count: langs.size, key_langs: interesting }));
  }
}

async function probeTranscribe(audioPath: string, model: string, language: string): Promise<void> {
  const body = await readFile(audioPath);
  const params = new URLSearchParams({
    model,
    language: language === 'auto' ? 'multi' : language,
    smart_format: 'true',
    punctuate: 'true',
    utterances: 'true',
    paragraphs: 'true',
    filler_words: 'false',
  });
  const { status, json, ms } = await timedFetch(`/v1/listen?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/ogg' },
    body: new Uint8Array(body),
  });
  const j = json as {
    metadata?: { request_id?: string; duration?: number };
    results?: { utterances?: Array<{ transcript: string; confidence: number }>; channels?: Array<{ alternatives?: Array<{ confidence: number; transcript: string }> }> };
  };
  const alt = j.results?.channels?.[0]?.alternatives?.[0];
  console.log(JSON.stringify({
    probe: 'transcribe',
    audio: basename(audioPath),
    model,
    language,
    status,
    ms,
    audio_seconds: j.metadata?.duration,
    request_id: j.metadata?.request_id,
    utterance_count: j.results?.utterances?.length,
    confidence: alt?.confidence,
    transcript_chars: alt?.transcript?.length ?? 0,
    sample_first_utterance: j.results?.utterances?.[0]?.transcript?.slice(0, 60),
  }));
}

async function probeConcurrency(audioPath: string, model: string, language: string, parallel = 5): Promise<void> {
  const body = await readFile(audioPath);
  const params = new URLSearchParams({ model, language, smart_format: 'true' });
  const t0 = Date.now();
  const results = await Promise.all(
    Array.from({ length: parallel }, () =>
      timedFetch(`/v1/listen?${params}`, { method: 'POST', headers: { 'Content-Type': 'audio/ogg' }, body: new Uint8Array(body) }),
    ),
  );
  const wall = Date.now() - t0;
  const sum = results.reduce((acc, r) => acc + r.ms, 0);
  console.log(JSON.stringify({
    probe: 'concurrency',
    parallel,
    statuses: results.map((r) => r.status),
    wall_ms: wall,
    sum_ms: sum,
    speedup: Number((sum / wall).toFixed(2)),
  }));
}

async function probe401(): Promise<void> {
  const res = await fetch(`${BASE}/v1/projects`, { headers: { Authorization: 'Token definitely-invalid-key' } });
  console.log(JSON.stringify({ probe: 'auth_bad_key', status: res.status }));
}

async function main(): Promise<void> {
  const args = parseArgs();
  await probe401();
  await probeAuth();
  await probeModels();
  if (args.audio) {
    for (const model of args.models) {
      for (const language of ['ja', 'multi']) {
        try {
          await probeTranscribe(args.audio, model, language);
        } catch (e) {
          console.log(JSON.stringify({ probe: 'transcribe', model, language, error: (e as Error).message }));
        }
      }
    }
    if (args.concurrencyProbe) {
      await probeConcurrency(args.audio, args.models[0] ?? 'nova-2', 'ja');
    }
  } else {
    console.log('Аудио не передано (--audio path) — языковые замеры пропущены.');
  }
  console.log('ПРОБИНГ ЗАВЕРШЁН. Результаты — в docs/DEEPGRAM_LIMITS.md.');
}

main().catch((e) => {
  console.error('probe failed:', (e as Error).message);
  process.exit(1);
});
