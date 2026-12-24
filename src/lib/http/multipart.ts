import { openSync, readSync, closeSync } from 'node:fs';

/**
 * Потоковый multipart/form-data парсер без зависимостей (ТЗ §3: «нативный multipart parser»).
 * Файлы пишутся на диск чанками — тело запроса никогда не буферизуется в памяти целиком
 * (обязательное условие лимита 512 MB при загрузке до 2 GB).
 */

export interface MultipartFile {
  fieldname: string;
  filename: string;
  contentType: string;
  path: string;
  size: number;
}

export interface MultipartResult {
  fields: Record<string, string>;
  files: MultipartFile[];
}

interface PartHeaders {
  name: string;
  filename?: string;
  contentType: string;
}

function parsePartHeaders(raw: string): PartHeaders | null {
  const nameMatch = raw.match(/name="([^"]*)"/i);
  if (!nameMatch) return null;
  let filename: string | undefined;
  const fnStar = raw.match(/filename\*=UTF-8''([^;\r\n]+)/i);
  if (fnStar) {
    try {
      filename = decodeURIComponent(fnStar[1]!);
    } catch {
      filename = fnStar[1];
    }
  }
  if (!filename) {
    const fn = raw.match(/filename="([^"]*)"/i);
    if (fn) filename = fn[1];
  }
  const ct = raw.match(/content-type:\s*([^\r\n]+)/i);
  return {
    name: nameMatch[1]!,
    filename: filename || undefined,
    contentType: ct ? ct[1]!.trim() : 'application/octet-stream',
  };
}

/** Санитизация имени файла: только имя, без путей, ограниченный алфавит. */
export function sanitizeFilename(name: string): string {
  const base = name.replace(/.*[\\/]/g, '').replace(/[\u0000-\u001f]/g, '');
  const safe = base.replace(/[^A-Za-z0-9._\-\u0400-\u04FF\u3040-\u30ff\u4e00-\u9fff()+\[\] ]/g, '_');
  return (safe.length ? safe : 'upload.bin').slice(0, 180);
}

export interface ParseOptions {
  /** Абсолютный каталог для файлов (уже создан). Файлы получают имя tmp-<rand>. */
  destDir: string;
  maxFileBytes: number;
  maxFieldBytes?: number;
  /** Проверка сигнатуры файла (магических байтов) после сохранения. */
  allowedExtensions?: string[];
}

export class MultipartError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Разбирает multipart-тело запроса. Не хранит файл в RAM: чанки сразу пишутся на диск.
 * Бросает MultipartError при превышении лимитов или повреждённом теле.
 */
export async function parseMultipart(
  req: Request,
  opts: ParseOptions,
): Promise<MultipartResult> {
  const contentType = req.headers.get('content-type') ?? '';
  const m = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!m) throw new MultipartError('no_boundary', 'Не найден boundary в multipart-теле');
  const boundary = `--${(m[1] ?? m[2])!.trim()}`;

  if (!req.body) throw new MultipartError('empty_body', 'Пустое тело запроса');

  const fields: Record<string, string> = {};
  const files: MultipartFile[] = [];
  const maxField = opts.maxFieldBytes ?? 64 * 1024;

  // Поиск boundary требует «хвоста»: он может разрезаться между чанками.
  const tailNeed = boundary.length + 6;
  let buf = Buffer.alloc(0);
  let state: 'preamble' | 'headers' | 'body' | 'done' = 'preamble';
  let headers: PartHeaders | null = null;
  let writeStream: import('node:fs').WriteStream | null = null;
  let fileSize = 0;
  const { createWriteStream } = await import('node:fs');
  const { randomBytes } = await import('node:crypto');

  const reader = req.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf = Buffer.concat([buf, Buffer.from(value)]);

      for (;;) {
        if (state === 'preamble') {
          const idx = buf.indexOf(boundary);
          if (idx === -1) {
            buf = buf.length > tailNeed ? buf.subarray(buf.length - tailNeed) : buf;
            break;
          }
          buf = buf.subarray(idx + boundary.length);
          state = 'headers';
        } else if (state === 'headers') {
          if (buf.subarray(0, 2).toString() === '--') {
            state = 'done';
            break;
          }
          if (buf.subarray(0, 2).toString() === '\r\n') buf = buf.subarray(2);
          const end = buf.indexOf('\r\n\r\n');
          if (end === -1) {
            if (buf.length > maxField) throw new MultipartError('bad_headers', 'Слишком большие заголовки части');
            break;
          }
          headers = parsePartHeaders(buf.subarray(0, end).toString('utf8'));
          buf = buf.subarray(end + 4);
          fileSize = 0;
          if (headers?.filename != null) {
            const path = `${opts.destDir}/tmp-${randomBytes(8).toString('hex')}`;
            writeStream = createWriteStream(path, { flags: 'wx' });
            files.push({
              fieldname: headers.name,
              filename: sanitizeFilename(headers.filename),
              contentType: headers.contentType,
              path,
              size: 0, // финализируется ниже
            });
          }
          state = 'body';
        } else if (state === 'body') {
          const marker = `\r\n${boundary}`;
          const idx = buf.indexOf(marker);
          if (idx === -1) {
            const keep = tailNeed;
            const writable = buf.length > keep ? buf.subarray(0, buf.length - keep) : Buffer.alloc(0);
            if (writeStream) {
              if (fileSize + writable.length > opts.maxFileBytes) {
                throw new MultipartError('file_too_large', 'Файл превышает допустимый размер');
              }
              writeStream.write(writable);
              fileSize += writable.length;
            } else if (headers) {
              const total = (fields[headers.name] ?? '') + writable.toString('utf8');
              if (total.length > maxField) throw new MultipartError('field_too_large', 'Слишком большое значение поля');
              fields[headers.name] = total;
            }
            buf = buf.length > keep ? buf.subarray(buf.length - keep) : buf;
            break;
          }
          const chunk = buf.subarray(0, idx);
          if (writeStream) {
            if (fileSize + chunk.length > opts.maxFileBytes) {
              throw new MultipartError('file_too_large', 'Файл превышает допустимый размер');
            }
            writeStream.write(chunk);
            writeStream.end();
            const f = files[files.length - 1]!;
            f.size = fileSize + chunk.length;
            writeStream = null;
          } else if (headers) {
            const total = (fields[headers.name] ?? '') + chunk.toString('utf8');
            if (total.length > maxField) throw new MultipartError('field_too_large', 'Слишком большое значение поля');
            fields[headers.name] = total;
          }
          buf = buf.subarray(idx + marker.length);
          state = 'headers';
        } else {
          break;
        }
      }
      if (state === 'done') break;
    }
  } finally {
    if (writeStream) writeStream.end();
    try {
      await reader.cancel();
    } catch {
      /* тело уже закрыто */
    }
  }

  if (state !== 'done') throw new MultipartError('truncated', 'Тело запроса оборвано до завершения multipart');
  return { fields, files };
}

/** Проверка магических байтов популярных медиа-контейнеров (не только расширение). */
export function detectSignature(path: string): string | null {
  const fd = openSync(path, 'r');
  try {
    const b = Buffer.alloc(16);
    const n = readSync(fd, b, 0, 16, 0);
    const sig = b.subarray(0, n);
    const hex = sig.toString('hex');
    if (hex.startsWith('1a45dfa3')) return 'matroska';
    if (sig.subarray(0, 4).toString() === 'RIFF' && sig.subarray(8, 12).toString() === 'AVI ') return 'avi';
    if (sig.subarray(0, 4).toString() === 'OggS') return 'ogg';
    if (sig.subarray(0, 3).toString() === 'ID3' || (sig[0] === 0xff && (sig[1]! & 0xe0) === 0xe0)) return 'mp3';
    if (sig.subarray(4, 8).toString() === 'ftyp') return 'mp4';
    if (sig.subarray(0, 4).toString() === 'RIFF' && sig.subarray(8, 12).toString() === 'WAVE') return 'wav';
    if (sig.subarray(0, 4).toString() === 'fLaC') return 'flac';
    return null;
  } finally {
    closeSync(fd);
  }
}
