import { spawn } from 'node:child_process';
import { getEnv } from '@/config/env';

/**
 * FFmpeg/FFprobe через child_process, потоково, с жёсткими лимитами:
 * threads=1 (env FFMPEG_THREADS), таймауты, без shell-интерполяции.
 * Никогда не больше WORKER_CONCURRENCY параллельных процессов (контролирует worker).
 */

export interface ProbeResult {
  container: string;
  durationSeconds: number;
  hasAudio: boolean;
  audioCodec: string | null;
  audioLanguage: string | null;
  bitrate: number;
}

export function ffprobeJson(path: string, timeoutMs = 60_000): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffprobe', [
      '-v', 'error',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      path,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    let out = '';
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error('ffprobe timeout'));
    }, timeoutMs);

    p.stdout.on('data', (d: Buffer) => { out += d.toString(); });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out) as {
          format?: { format_name?: string; duration?: string; bit_rate?: string };
          streams?: Array<{ codec_type?: string; codec_name?: string; tags?: Record<string, string> }>;
        };
        const streams = j.streams ?? [];
        const audio = streams.find((s) => s.codec_type === 'audio');
        resolve({
          container: j.format?.format_name ?? 'unknown',
          durationSeconds: parseFloat(j.format?.duration ?? '0') || 0,
          hasAudio: Boolean(audio),
          audioCodec: audio?.codec_name ?? null,
          audioLanguage: audio?.tags?.language ?? null,
          bitrate: parseInt(j.format?.bit_rate ?? '0', 10) || 0,
        });
      } catch (e) {
        reject(new Error(`Не удалось разобрать ответ ffprobe: ${(e as Error).message}`));
      }
    });
  });
}

/** Извлечение аудио: mono 16 kHz Opus 24k (ТЗ §11 шаг 3). Возвращает путь к файлу. */
export function extractAudio(src: string, dest: string, opts?: { durationLimitSeconds?: number }): Promise<void> {
  const env = getEnv();
  const args = [
    '-hide_banner', '-loglevel', 'warning', '-stats',
    '-i', src,
    ...(opts?.durationLimitSeconds ? ['-t', String(opts.durationLimitSeconds)] : []),
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-c:a', 'libopus',
    '-b:a', '24k',
    '-threads', String(env.FFMPEG_THREADS),
    '-y', dest,
  ];
  return runFfmpeg(args, (line) => parseProgress(line, opts?.durationLimitSeconds ?? 0));
}

/** Проверка, что аудио не пустое: средняя громкость выше -50 dB. */
export function audioHasSignal(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-i', path, '-af', 'volumedetect', '-f', 'null', '-'], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    p.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    p.on('error', () => resolve(false));
    p.on('close', () => {
      const m = err.match(/mean_volume:\s*(-?[\d.]+)\s*dB/);
      resolve(m ? parseFloat(m[1]!) > -50 : false);
    });
  });
}

function parseProgress(line: string, totalSeconds: number): number | null {
  const m = line.match(/time=(\d+):(\d+):(\d+\.\d+)/);
  if (!m || totalSeconds <= 0) return null;
  const seconds = parseInt(m[1]!, 10) * 3600 + parseInt(m[2]!, 10) * 60 + parseFloat(m[3]!);
  return Math.min(100, (seconds / totalSeconds) * 100);
}

function runFfmpeg(args: string[], onProgress?: (line: string) => number | null): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let tail = '';
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error('ffmpeg timeout'));
    }, 3 * 3600 * 1000); // 3 часа — больше максимальной длительности 4 ч обработка не обязана жить

    p.stderr.on('data', (d: Buffer) => {
      const line = d.toString();
      tail = (tail + line).slice(-4000);
      if (onProgress) {
        const pct = onProgress(line);
        if (pct != null) onProgressUpdate?.(pct);
      }
    });
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg завершился с кодом ${code}: ${tail.slice(-600)}`));
    });
  });
}

/** Канал прогресса извлечения (присваивается worker'ом перед запуском). */
let onProgressUpdate: ((pct: number) => void) | null = null;
export function setExtractProgressHandler(fn: ((pct: number) => void) | null): void {
  onProgressUpdate = fn;
}
