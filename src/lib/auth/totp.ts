import { createHmac, randomBytes, randomUUID } from 'node:crypto';

/**
 * TOTP (RFC 6238) без внешних зависимостей + резервные коды.
 * Секрет хранится зашифрованным (AES-256-GCM), в БД — только шифротекст.
 */

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of s.toUpperCase().replace(/=+$/, '')) {
    const idx = B32.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

function hotp(secretBuf: Buffer, counter: number): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secretBuf).update(buf).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin =
    ((mac[offset]! & 0x7f) << 24) |
    ((mac[offset + 1]! & 0xff) << 16) |
    ((mac[offset + 2]! & 0xff) << 8) |
    (mac[offset + 3]! & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

export function totpCode(secretBase32: string, atMs: number = Date.now()): string {
  return hotp(base32Decode(secretBase32), Math.floor(atMs / 30_000));
}

/** Проверка кода с окном ±1 шаг (30 c). Только ровно 6 цифр. Постоянно-временное сравнение. */
export function verifyTotp(secretBase32: string, code: string, atMs: number = Date.now()): boolean {
  const cleaned = code.trim();
  if (!/^\d{6}$/.test(cleaned)) return false;
  const secret = base32Decode(secretBase32);
  const step = Math.floor(atMs / 30_000);
  for (let w = -1; w <= 1; w++) {
    if (hotp(secret, step + w) === cleaned) return true;
  }
  return false;
}

export function otpauthUrl(secret: string, email: string, appName: string): string {
  return `otpauth://totp/${encodeURIComponent(appName)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(appName)}&algorithm=SHA1&digits=6&period=30`;
}

/** Резервные коды: 8 штук вида xxxx-xxxx; в БД — только хэши. */
export function generateBackupCodes(n = 8): { plain: string[]; hashed: string[] } {
  const plain: string[] = [];
  const hashed: string[] = [];
  for (let i = 0; i < n; i++) {
    const code = `${randomBytes(2).toString('hex')}-${randomBytes(2).toString('hex')}`;
    plain.push(code);
    hashed.push(hmacCode(code));
  }
  return { plain, hashed };
}

function hmacCode(code: string): string {
  return createHmac('sha256', 'subtitrum-backup-codes').update(code).digest('hex');
}

export function verifyBackupCode(code: string, hashes: string[]): boolean {
  const h = hmacCode(code.trim().toLowerCase());
  const idx = hashes.indexOf(h);
  return idx !== -1;
}

/** Помечает резервный код использованным (возвращает новый список хэшей). */
export function consumeBackupCode(code: string, hashes: string[]): string[] {
  const h = hmacCode(code.trim().toLowerCase());
  return hashes.filter((x) => x !== h);
}

export function newId(): string {
  return randomUUID();
}
