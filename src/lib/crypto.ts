import { createCipheriv, createDecipheriv, createHmac, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { getEnv } from '@/config/env';

/**
 * Криптопримитивы: AES-256-GCM для секретов в БД, HMAC-хэши IP/UA,
 * случайные токены и сравнение с постоянным временем.
 */

function masterKey(): Buffer {
  const env = getEnv();
  const buf = Buffer.from(env.APP_ENCRYPTION_KEY, 'base64');
  if (buf.length !== 32) throw new Error('APP_ENCRYPTION_KEY некорректен: нужно 32 байта в Base64');
  return buf;
}

/** Шифрует секрет: v1.<iv>.<tag>.<ciphertext> (все части Base64). */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${ct.toString('base64')}`;
}

/** Расшифровывает секрет. Возвращает '' для пустого входа, бросает ошибку на битых данных. */
export function decryptSecret(enc: string | null | undefined): string {
  if (!enc) return '';
  const parts = enc.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Неизвестный формат зашифрованного секрета');
  const iv = Buffer.from(parts[1]!, 'base64');
  const tag = Buffer.from(parts[2]!, 'base64');
  const ct = Buffer.from(parts[3]!, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Псевдоним пользователя (публичный, из username) — не для секретов. */
export function hmacSecret(data: string): string {
  return createHmac('sha256', getEnv().SESSION_SECRET).update(data).digest('hex');
}

/** IP хэшируется ( privacy): HMAC-SHA256, обрезаем до 16 hex. */
export function hashIp(ip: string | null | undefined): string {
  if (!ip) return '';
  return hmacSecret(`ip:${ip}`).slice(0, 16);
}

export function hashUa(ua: string | null | undefined): string {
  if (!ua) return '';
  return hmacSecret(`ua:${ua}`).slice(0, 16);
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
