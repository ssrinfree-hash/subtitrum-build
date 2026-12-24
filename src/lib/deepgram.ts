import { appUrl } from '@/config/env';
import { getEnv } from '@/config/env';
import { getDeepgramCredential } from '@/lib/providers';
import { log } from '@/lib/logger';

/**
 * Клиент внутреннего движка распознавания (DeepGram). Вызывается ТОЛЬКО из сервера.
 * Параметры из ТЗ §11 (шаг 5): nova-3, smart_format, punctuate, utterances, paragraphs,
 * diarize=false, filler_words=false, callback — защищённый webhook с секретом.
 * Персональные данные пользователя не передаются: только URL аудио и keyterm'ы глоссария.
 */

export class DeepgramError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface DGWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  confidence: number;
}

export interface DGUtterance {
  start: number;
  end: number;
  confidence: number;
  transcript: string;
  words: DGWord[];
}

export interface DGResponse {
  requestId: string | null;
  duration: number;
  utterances: DGUtterance[];
  words: DGWord[];
  transcript: string;
  confidence: number;
  detectedLanguage: string | null;
  raw: unknown;
}

export interface SubmitOptions {
  audioUrl: string;
  language: string; // 'auto' | 'ja' | 'zh' | 'en' | ...
  model?: string;
  callbackUrl?: string; // без callback — синхронный ответ
  glossaryTerms?: string[];
  timeoutMs?: number;
}

function buildQuery(opts: SubmitOptions): string {
  const env = getEnv();
  const model = opts.model || env.DEEPGRAM_MODEL || 'nova-3';
  const params = new URLSearchParams({
    model,
    smart_format: 'true',
    punctuate: 'true',
    utterances: 'true',
    paragraphs: 'true',
    diarize: 'false',
    filler_words: 'false',
  });
  params.set('language', opts.language === 'auto' ? 'multi' : opts.language);
  if (opts.callbackUrl) params.set('callback', opts.callbackUrl);
  for (const term of (opts.glossaryTerms ?? []).slice(0, 50)) {
    params.append('keyterm', term.slice(0, 50));
  }
  return params.toString();
}

export function parseResponse(json: Record<string, unknown>): DGResponse {
  const results = (json.results ?? {}) as Record<string, unknown>;
  const metadata = (json.metadata ?? {}) as Record<string, unknown>;
  const channels = (results.channels ?? []) as Array<Record<string, unknown>>;
  const alt0 = ((channels[0]?.alternatives ?? []) as Array<Record<string, unknown>>)[0] ?? {};
  // ВАЖНО (замер 2026-12): utterances лежат на уровне results.utterances.
  const utterances = ((results.utterances ?? []) as Record<string, unknown>[]).map((u) => ({
    start: Number(u.start ?? 0),
    end: Number(u.end ?? 0),
    confidence: Number(u.confidence ?? 0),
    transcript: String(u.transcript ?? ''),
    words: ((u.words ?? []) as Record<string, unknown>[]).map((w) => ({
      word: String(w.word ?? ''),
      punctuated_word: w.punctuated_word ? String(w.punctuated_word) : undefined,
      start: Number(w.start ?? 0),
      end: Number(w.end ?? 0),
      confidence: Number(w.confidence ?? 0),
    })),
  }));
  const words = (alt0.words as Record<string, unknown>[] | undefined ?? []).map((w) => ({
    word: String(w.word ?? ''),
    punctuated_word: w.punctuated_word ? String(w.punctuated_word) : undefined,
    start: Number(w.start ?? 0),
    end: Number(w.end ?? 0),
    confidence: Number(w.confidence ?? 0),
  }));
  return {
    requestId: (metadata.request_id as string | null) ?? null,
    duration: Number(metadata.duration ?? 0),
    utterances,
    words,
    transcript: String(alt0.transcript ?? ''),
    confidence: Number(alt0.confidence ?? 0),
    detectedLanguage: (metadata.detected_language as string | null) ?? null,
    raw: json,
  };
}

async function dgFetch(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const cred = getDeepgramCredential();
  if (!cred.key) throw new DeepgramError(0, 'no_api_key', 'Движок распознавания не настроен: ключ отсутствует');
  const env = getEnv();
  const res = await fetch(`${env.DEEPGRAM_BASE_URL}${path}`, {
    ...init,
    headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Token ${cred.key}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = (await res.text().catch(() => '')) || '';
    const map: Record<number, string> = {
      400: 'Неверный запрос к движку распознавания',
      401: 'Ключ движка распознавания отклонён (401)',
      402: 'Недостаточно средств на балансе движка (402)',
      403: 'Доступ запрещён движком распознавания (403)',
      429: 'Слишком много одновременных запросов к движку (429)',
      500: 'Внутренняя ошибка движка распознавания (500)',
      502: 'Движок распознавания недоступен (502)',
      503: 'Движок перегружен (503)',
    };
    log('deepgram').error('request failed', { status: res.status, body: body.slice(0, 160) });
    throw new DeepgramError(res.status, `dg_${res.status}`, map[res.status] ?? `Ошибка движка (HTTP ${res.status})`);
  }
  return res;
}

/** Асинхронная отправка с callback. Возвращает request_id. */
export async function submitWithCallback(opts: SubmitOptions): Promise<string | null> {
  const query = buildQuery(opts);
  const res = await dgFetch(
    `/v1/listen?${query}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: opts.audioUrl }) },
    opts.timeoutMs ?? 30_000,
  );
  const json = (await res.json()) as Record<string, unknown>;
  const metadata = (json.metadata ?? {}) as Record<string, unknown>;
  return (metadata.request_id as string | null) ?? null;
}

/** Синхронный запрос (fallback, если callback не пришёл за 30 минут). */
export async function fetchSync(opts: SubmitOptions): Promise<DGResponse> {
  const query = buildQuery({ ...opts, callbackUrl: undefined });
  const res = await dgFetch(
    `/v1/listen?${query}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: opts.audioUrl }) },
    opts.timeoutMs ?? 30 * 60 * 1000,
  );
  const json = (await res.json()) as Record<string, unknown>;
  return parseResponse(json);
}

/** Прямой sync-запрос для probe-скрипта (по локальному файлу). */
export async function transcribeLocalFile(filePath: string, language: string, model?: string): Promise<DGResponse> {
  const { readFile } = await import('node:fs/promises');
  const body = await readFile(filePath);
  const query = buildQuery({ audioUrl: '', language, model });
  const res = await dgFetch(
    `/v1/listen?${query}`,
    { method: 'POST', headers: { 'Content-Type': 'audio/ogg' }, body: new Uint8Array(body) },
    10 * 60 * 1000,
  );
  const json = (await res.json()) as Record<string, unknown>;
  return parseResponse(json);
}

/** Тестовый запрос из админки («Проверить подключение»). */
export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const env = getEnv();
    const res = await dgFetch('/v1/projects', { method: 'GET' }, 15_000);
    const json = (await res.json()) as { projects?: Array<{ name?: string }> };
    const name = json.projects?.[0]?.name;
    const cred = getDeepgramCredential();
    return {
      ok: true,
      message: `Подключение успешно. Модель по умолчанию: ${env.DEEPGRAM_MODEL}. Ключ: ${cred.mask ?? '—'}`,
    };
  } catch (e) {
    const err = e as DeepgramError;
    return { ok: false, message: err.message };
  }
}

export function callbackUrl(): string {
  return `${appUrl()}/api/webhooks/deepgram`;
}

export function callbackSecret(): string {
  return getEnv().DEEPGRAM_CALLBACK_SECRET;
}
