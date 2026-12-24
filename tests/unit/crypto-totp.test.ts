import { describe, it, expect } from 'vitest';
import {
  base32Decode, base32Encode, generateTotpSecret, totpCode, verifyTotp,
  generateBackupCodes, verifyBackupCode, consumeBackupCode,
} from '@/lib/auth/totp';
import { encryptSecret, decryptSecret, sha256Hex, safeEqual } from '@/lib/crypto';
import { maskOf } from '@/lib/providers';

describe('TOTP (RFC 6238, без зависимостей)', () => {
  it('base32 roundtrip', () => {
    const buf = Buffer.from('hello totp world');
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
  });

  it('код стабилен внутри окна 30 с и верифицируется', () => {
    const secret = generateTotpSecret();
    const t1 = Date.UTC(2026, 0, 1, 12, 0, 15);
    const t2 = Date.UTC(2026, 0, 1, 12, 0, 29);
    const code = totpCode(secret, t1);
    expect(verifyTotp(secret, code, t2)).toBe(true);
    expect(verifyTotp(secret, '000000', t1)).toBe(false);
    expect(verifyTotp(secret, `${code}x`, t1)).toBe(false);
  });

  it('окно ±1 шаг принимается', () => {
    const secret = generateTotpSecret();
    const t = Date.UTC(2026, 0, 1, 12, 0, 0);
    const nextWindow = totpCode(secret, t + 30_000);
    expect(verifyTotp(secret, nextWindow, t + 31_000)).toBe(true);
  });

  it('резервные коды: генерация, проверка, расход', () => {
    const { plain, hashed } = generateBackupCodes(4);
    expect(plain.length).toBe(4);
    expect(verifyBackupCode(plain[0]!, hashed)).toBe(true);
    const remaining = consumeBackupCode(plain[0]!, hashed);
    expect(remaining.length).toBe(3);
    expect(verifyBackupCode(plain[0]!, remaining)).toBe(false);
  });
});

describe('AES-256-GCM для секретов в БД', () => {
  it('шифрует и расшифровывает', () => {
    const plain = 'dg_live_supersecretkey1234567890';
    const enc1 = encryptSecret(plain);
    expect(enc1.startsWith('v1.')).toBe(true);
    expect(enc1).not.toContain(plain);
    expect(decryptSecret(enc1)).toBe(plain);
  });

  it('разные вызовы дают разный шифротекст (random IV)', () => {
    expect(encryptSecret('same')).not.toBe(encryptSecret('same'));
  });

  it('битый шифротекст бросает ошибку, пустой возвращает пусто', () => {
    expect(() => decryptSecret('v1.bad.bad.bad')).toThrow();
    expect(decryptSecret('')).toBe('');
  });
});

describe('утилиты', () => {
  it('sha256Hex стабилен', () => {
    expect(sha256Hex('subtitrum')).toBe(sha256Hex('subtitrum'));
    expect(sha256Hex('subtitrum')).not.toBe(sha256Hex('subtitrum2'));
  });

  it('safeEqual сравнивает безопасно', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });

  it('маска ключа: голова + точки + хвост', () => {
    expect(maskOf('dg_live_abcdefgh12345678')).toMatch(/^dg_live_•+5678$/);
    expect(maskOf('shortkey')).toBe('••••••••');
  });

  it('base32 decode работает с padding', () => {
    expect(base32Decode('MFRGG===')).toEqual(Buffer.from('abc'));
  });
});
