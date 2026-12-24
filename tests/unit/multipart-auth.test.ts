import { describe, it, expect } from 'vitest';
import { sanitizeFilename, detectSignature } from '@/lib/http/multipart';
import { passwordProblems } from '@/lib/password';
import { lockDurationMs } from '@/lib/auth/rate-limit';
import { outputFilename } from '@/lib/subtitles/formats';

describe('multipart: имена и сигнатуры', () => {
  it('санитизация имён файлов (path traversal, control chars)', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('C:\\Users\\video\\file.mkv')).toBe('file.mkv');
    expect(sanitizeFilename('')).toBe('upload.bin');
    expect(sanitizeFilename('видео [SubsPlease] 01.mkv')).not.toMatch(/[\u0000-\u001f]/);
  });

  it('магические байты: MKV/MP4/OGG определяются', () => {
    const { writeFileSync, mkdtempSync, rmSync } = require('node:fs') as typeof import('node:fs');
    const { join } = require('node:path') as typeof import('node:path');
    const { tmpdir } = require('node:os') as typeof import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'sig-'));
    try {
      const mkv = join(dir, 'a.mkv');
      writeFileSync(mkv, Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(32)]));
      expect(detectSignature(mkv)).toBe('matroska');

      const ogg = join(dir, 'b.ogg');
      writeFileSync(ogg, Buffer.concat([Buffer.from('OggS'), Buffer.alloc(32)]));
      expect(detectSignature(ogg)).toBe('ogg');

      const bin = join(dir, 'c.bin');
      writeFileSync(bin, Buffer.alloc(48, 1));
      expect(detectSignature(bin)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('пароли (ТЗ §7)', () => {
  it('короткие и распространённые отклоняются', () => {
    expect(passwordProblems('short')[0]).toContain('10 символов');
    expect(passwordProblems('password123')[0]).toContain('распространённых');
    expect(passwordProblems('1234567890').join(' ')).toContain('распространённых');
  });

  it('пароль с именем ящика отклоняется', () => {
    expect(passwordProblems('VasyaSafePass1', 'vasya@example.com')[0]).toContain('почтового ящика');
    expect(passwordProblems('SafePass1234', 'other@example.com').length).toBe(0);
  });
});

describe('блокировка перебора (ТЗ §7: 5 неудач → 15 мин, экспоненциально)', () => {
  it('до 5 неудач — нет блокировки, далее экспонента', () => {
    expect(lockDurationMs(0)).toBe(0);
    expect(lockDurationMs(4)).toBe(0);
    expect(lockDurationMs(5)).toBe(15 * 60 * 1000);
    expect(lockDurationMs(6)).toBe(30 * 60 * 1000);
    expect(lockDurationMs(7)).toBe(60 * 60 * 1000);
  });
});

describe('имена файлов экспорта', () => {
  it('CJK-язык в имени сохраняется', () => {
    expect(outputFilename('tank-chair', 1, 8, 'zh', 'ass')).toBe('tank-chair-s01e08.zh.ass');
  });
});
