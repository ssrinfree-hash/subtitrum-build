import { getDb } from '@/db';

/**
 * Rate limit в SQLite (без Redis). Одно окно на ключ: при первом запросе окна
 * счётчик сбрасывается атомарным upsert'ом. Достаточно для 100k пользователей:
 * таблица чистится фоновой задачей (maintenance).
 */
export interface RateResult {
  ok: boolean;
  count: number;
  limit: number;
  retryAfterSec: number;
}

export function consume(key: string, limit: number, windowMs: number): RateResult {
  const db = getDb();
  const now = Date.now();
  const row = db.prepare(`
    INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN window_start <= ? THEN 1 ELSE count + 1 END,
      window_start = CASE WHEN window_start <= ? THEN ? ELSE window_start END
    RETURNING count, window_start
  `).get(key, now, now - windowMs, now - windowMs, now) as { count: number; window_start: number };

  const count = Number(row.count);
  const windowStart = Number(row.window_start);
  const retryAfterSec = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
  return { ok: count <= limit, count, limit, retryAfterSec };
}

/** Лимит по IP: ключ bucket:ip:<ip>. */
export function limitIp(ip: string, bucket: string, limit: number, windowMs: number): RateResult {
  return consume(`${bucket}:ip:${ip}`, limit, windowMs);
}

/** Лимит по пользователю. */
export function limitUser(userId: string, bucket: string, limit: number, windowMs: number): RateResult {
  return consume(`${bucket}:user:${userId}`, limit, windowMs);
}

/** Экспоненциальная блокировка входа: 5 неудач → 15 мин, далее ×2 (максимум 24 ч). */
export function lockDurationMs(failedCount: number): number {
  if (failedCount < 5) return 0;
  const minutes = Math.min(15 * 2 ** (failedCount - 5), 24 * 60);
  return minutes * 60 * 1000;
}

/** Чистка устаревших окон (вызывается из maintenance). */
export function pruneRateLimits(): number {
  return getDb().prepare('DELETE FROM rate_limits WHERE window_start < ?').run(Date.now() - 24 * 3600 * 1000).changes;
}
