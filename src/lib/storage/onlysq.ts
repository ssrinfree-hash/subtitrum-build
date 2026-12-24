import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { getEnv } from '@/config/env';
import { getOnlysqCredential } from '@/lib/providers';
import { log } from '@/lib/logger';

/**
 * Клиент защищённого облачного хранилища (OnlySQ Cloud).
 * Правила ТЗ §11 (шаг 4):
 *  - в БД хранятся только зашифрованный URL и внутренний file id;
 *  - URL облака никогда не отдаётся клиенту — скачивание идёт через наш прокси
 *    /api/files/[id], который добавляет ?mode=dl на upstream;
 *  - в публичном HTML нет строк onlysq / cloud.onlysq.me.
 */

export class StorageError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface StoredFile {
  /** Зашифрованный upstream URL — хранится в files.storage_url_enc. */
  url: string;
  /** Внутренний идентификатор файла провайдера (если API его вернул). */
  fileId: string;
  size: number;
}

function baseUrl(): string {
  return getEnv().ONLYSQ_CLOUD_BASE_URL.replace(/\/+$/, '');
}

/** Загружает локальный файл в облако. multipart/form-data, Authorization: owner key. */
export async function uploadFile(localPath: string, mime: string): Promise<StoredFile> {
  const cred = getOnlysqCredential();
  if (!cred.key) throw new StorageError('no_owner_key', 'Хранилище не настроено: ключ владельца отсутствует');

  const env = getEnv();
  const data = await readFile(localPath);
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(data)], { type: mime }), basename(localPath));

  const res = await fetch(`${baseUrl()}${env.ONLYSQ_UPLOAD_PATH}`, {
    method: 'POST',
    headers: { Authorization: cred.key },
    body: form,
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    log('storage').error('upload failed', { status: res.status, body: text.slice(0, 200) });
    throw new StorageError('upload_failed', `Не удалось загрузить файл в хранилище (HTTP ${res.status})`);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const url =
    (typeof json.url === 'string' && json.url) ||
    ((json.data as Record<string, unknown> | undefined)?.url as string | undefined) ||
    ((json.file as Record<string, unknown> | undefined)?.url as string | undefined) ||
    '';
  if (!url) throw new StorageError('upload_no_url', 'Хранилище не вернуло ссылку на файл');
  const fileId =
    ((json.file as Record<string, unknown> | undefined)?.id as string | undefined) ||
    ((json.data as Record<string, unknown> | undefined)?.id as string | undefined) ||
    basename(url.split('?')[0]!);
  return { url, fileId, size: data.length };
}

/** Готовит upstream-ссылку для прокси: добавляет ?mode=dl (из env, по умолчанию dl). */
export function buildDownloadUrl(plainUrl: string): string {
  const env = getEnv();
  try {
    const u = new URL(plainUrl);
    u.searchParams.set('mode', env.ONLYSQ_DOWNLOAD_MODE || 'dl');
    return u.toString();
  } catch {
    return plainUrl;
  }
}

/** Тестовое соединение из админки: лёгкий запрос без утечки ключа в ответ. */
export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  const cred = getOnlysqCredential();
  if (!cred.key) return { ok: false, message: 'Ключ владельца не задан' };
  try {
    const res = await fetch(baseUrl(), { method: 'GET', signal: AbortSignal.timeout(15_000) });
    return {
      ok: res.status < 500,
      message: `Хранилище отвечает (HTTP ${res.status}). Ключ: ${cred.mask ?? '—'}`,
    };
  } catch (e) {
    return { ok: false, message: `Хранилище недоступно: ${(e as Error).message}` };
  }
}
