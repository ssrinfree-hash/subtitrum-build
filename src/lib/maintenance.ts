import { existsSync, mkdirSync, statSync, copyFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { getDb } from '@/db';
import { log } from '@/lib/logger';
import { pruneRateLimits } from '@/lib/auth/rate-limit';

/**
 * Суточное обслуживание (ТЗ §4, §18):
 *  - checkpoint WAL и лёгкий backup БД (последние 7 копий);
 *  - чистка просроченных сессий/токенов сброса/верификации/idempotency/rate limits;
 *  - удаление временных файлов /tmp/subtitrum старше суток.
 */
export function runMaintenanceOnce(): void {
  const db = getDb();
  const logger = log('maintenance');
  const now = Date.now();

  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    logger.info('wal checkpoint done');
  } catch (e) {
    logger.warn('checkpoint failed', { error: (e as Error).message });
  }

  // Backup: копия файла БД (лёгкая, без дампа) в data/backups
  try {
    const dbPath = String(db.prepare("PRAGMA database_list").all()[0] && ((db.prepare("PRAGMA database_list").all()[0] as Record<string, unknown>).file || ''));
    if (dbPath && existsSync(dbPath)) {
      const backupDir = path.join(path.dirname(dbPath), 'backups');
      mkdirSync(backupDir, { recursive: true });
      const name = `subtitrum-${new Date().toISOString().slice(0, 10)}.db`;
      copyFileSync(dbPath, path.join(backupDir, name));
      const files = readdirSync(backupDir).filter((f) => f.endsWith('.db')).sort();
      while (files.length > 7) {
        const oldest = files.shift()!;
        rmSync(path.join(backupDir, oldest), { force: true });
      }
      logger.info('backup done', { name });
    }
  } catch (e) {
    logger.warn('backup failed', { error: (e as Error).message });
  }

  try {
    const expiredSessions = db.prepare('DELETE FROM sessions WHERE expires_at < ? OR revoked_at < ?').run(now - 7 * 24 * 3600 * 1000, now - 7 * 24 * 3600 * 1000).changes;
    const oldIdem = db.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').run(now - 600_000).changes;
    const oldResets = db.prepare('DELETE FROM password_resets WHERE expires_at < ? OR used_at IS NOT NULL').run(now).changes;
    const oldVerif = db.prepare('DELETE FROM email_verifications WHERE expires_at < ? OR used_at IS NOT NULL').run(now).changes;
    const oldEvents = db.prepare('DELETE FROM job_events WHERE created_at < ?').run(now - 30 * 24 * 3600 * 1000).changes;
    const limits = pruneRateLimits();
    logger.info('pruned', { expired_sessions: expiredSessions, idempotency: oldIdem, resets: oldResets, verifications: oldVerif, old_events: oldEvents, rate_limits: limits });
  } catch (e) {
    logger.warn('prune failed', { error: (e as Error).message });
  }

  // /tmp/subtitrum: удалить каталоги задач старше 24 ч
  try {
    const root = '/tmp/subtitrum';
    if (existsSync(root)) {
      for (const entry of readdirSync(root)) {
        const p = path.join(root, entry);
        try {
          if (statSync(p).mtimeMs < now - 24 * 3600 * 1000) rmSync(p, { recursive: true, force: true });
        } catch { /* гонка с воркером — не страшно */ }
      }
    }
  } catch (e) {
    logger.warn('tmp cleanup failed', { error: (e as Error).message });
  }
}

export function startMaintenance(): void {
  const g = globalThis as unknown as { __subtitrum_maintenance?: boolean };
  if (g.__subtitrum_maintenance) return;
  g.__subtitrum_maintenance = true;
  // Раз в сутки; первый прогон через 5 минут после старта.
  setTimeout(() => {
    try { runMaintenanceOnce(); } catch { /* залогировано внутри */ }
  }, 5 * 60 * 1000);
  setInterval(() => {
    try { runMaintenanceOnce(); } catch { /* залогировано внутри */ }
  }, 24 * 3600 * 1000);
}
