import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * SSRF-защита для скачивания по ссылке (ТЗ §10):
 *  - только http/https;
 *  - запрет localhost, приватных IP, link-local, metadata endpoints (169.254.169.254 и т.п.);
 *  - защита от DNS rebinding: адрес резолвится один раз через проверенный lookup,
 *    который и используется соединением (Agent с кастомным connect.lookup);
 *  - ограничение редиректов (каждый hop проходит ту же проверку);
 *  - проверка Content-Type (медиа, а не HTML);
 *  - лимит размера и таймаут; тело стримится на диск.
 */

export class SafeUrlError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((x) => parseInt(x, 10));
  if (parts.length !== 4 || parts.some((p) => !Number.isFinite(p))) return true;
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local, включая 169.254.169.254 (metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast/reserved
  return false;
}

export function isPrivateIpv6(ip: string): boolean {
  const addr = ip.toLowerCase();
  if (addr === '::1' || addr === '::') return true;
  if (addr.startsWith('fe80') || addr.startsWith('fc') || addr.startsWith('fd')) return true;
  if (addr.startsWith('::ffff:')) return isPrivateIpv4(addr.slice(7));
  return false;
}

function isPrivateIp(ip: string): boolean {
  return net.isIPv4(ip) ? isPrivateIpv4(ip) : isPrivateIpv6(ip);
}

export interface ValidatedUrl {
  url: URL;
  lookup: (hostname: string, options: unknown, callback: (err: Error | null, address: string, family: number) => void) => void;
}

/** Валидирует URL и возвращает lookup-функцию, «запинающую» соединение на проверенный IP. */
export async function validateExternalUrl(raw: string): Promise<ValidatedUrl> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeUrlError('bad_url', 'Некорректная ссылка');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SafeUrlError('bad_protocol', 'Разрешены только http и https ссылки');
  }
  const host = url.hostname;
  if (!host) throw new SafeUrlError('bad_host', 'Не указан хост');
  const lower = host.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
    throw new SafeUrlError('private_host', 'Локальные адреса запрещены');
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new SafeUrlError('dns_fail', 'Не удалось определить адрес хоста');
  }
  if (!addresses.length) throw new SafeUrlError('dns_fail', 'Хост не разрешился ни в один адрес');
  for (const a of addresses) {
    if (isPrivateIp(a.address)) {
      throw new SafeUrlError('private_ip', 'Приватные и внутренние адреса запрещены');
    }
  }

  const pinned = addresses[0]!;
  const lookupFn = (_hostname: string, _options: unknown, callback: (err: Error | null, address: string, family: number) => void) => {
    callback(null, pinned.address, pinned.family);
  };
  return { url, lookup: lookupFn as unknown as ValidatedUrl['lookup'] };
}

const MEDIA_TYPES = /^(audio|video|application\/(octet-stream|ogg|x-matroska|matroska|x-)|multipart)/i;

export interface DownloadOptions {
  destPath: string;
  maxBytes: number;
  timeoutMs?: number;
  maxRedirects?: number;
}

/** Скачивает файл с проверкой всех редиректов; возвращает {contentType, bytes}. */
export async function downloadToFile(rawUrl: string, opts: DownloadOptions): Promise<{ contentType: string; bytes: number }> {
  let current = rawUrl;
  let redirects = 0;
  const maxRedirects = opts.maxRedirects ?? 3;
  const timeoutMs = opts.timeoutMs ?? 10 * 60 * 1000;

  for (;;) {
    const validated = await validateExternalUrl(current);
    const agent = new Agent({
      connect: { lookup: validated.lookup },
      headersTimeout: 30_000,
      bodyTimeout: timeoutMs,
    } as unknown as ConstructorParameters<typeof Agent>[0]);
    try {
      const res = await undiciFetch(validated.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        dispatcher: agent,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new SafeUrlError('bad_redirect', 'Редирект без Location');
        if (++redirects > maxRedirects) throw new SafeUrlError('too_many_redirects', 'Слишком много редиректов');
        current = new URL(loc, validated.url).toString();
        continue;
      }
      if (res.status !== 200) {
        throw new SafeUrlError('http_error', `Источник вернул HTTP ${res.status}`);
      }
      const contentType = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
      if (contentType && !MEDIA_TYPES.test(contentType)) {
        throw new SafeUrlError('not_media', 'Ссылка ведёт не на медиафайл');
      }

      let bytes = 0;
      const max = opts.maxBytes;
      const out = createWriteStream(opts.destPath, { flags: 'wx' });
      const nodeStream = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > max) nodeStream.destroy(new SafeUrlError('file_too_large', 'Файл больше допустимого размера'));
      });
      try {
        await pipeline(nodeStream, out);
      } catch (e) {
        throw e instanceof SafeUrlError ? e : new SafeUrlError('download_failed', 'Не удалось скачать файл');
      }
      return { contentType, bytes };
    } finally {
      agent.close().catch(() => {});
    }
  }
}
