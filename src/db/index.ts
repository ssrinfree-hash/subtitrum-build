import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { getEnv } from '@/config/env';
import { SCHEMA_SQL } from './schema';

/**
 * Единственное соединение SQLite (better-sqlite3, синхронный API).
 * Прагмы из ТЗ: WAL, synchronous=NORMAL, busy_timeout=5000, cache_size=-16000, mmap_size=0.
 * Никаких пулов: одно соединение, короткие транзакции, все списки — с LIMIT.
 */
let instance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (instance) return instance;
  const env = getEnv();
  let file = env.DATABASE_URL;
  if (!path.isAbsolute(file)) file = path.join(process.cwd(), file);
  fs.mkdirSync(path.dirname(file), { recursive: true });

  instance = new Database(file);
  instance.pragma('journal_mode = WAL');
  instance.pragma('synchronous = NORMAL');
  instance.pragma('busy_timeout = 5000');
  instance.pragma('cache_size = -16000');
  instance.pragma('mmap_size = 0');
  instance.pragma('foreign_keys = ON');

  migrate(instance);
  return instance;
}

function migrate(db: Database.Database): void {
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const applied = new Set(
    (db.prepare('SELECT name FROM _migrations').all() as Array<{ name: string }>).map((r) => r.name),
  );
  if (!applied.has('001_init')) {
    db.exec('BEGIN');
    try {
      db.exec(SCHEMA_SQL);
      db.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(
        '001_init',
        Date.now(),
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

/** Проверка целостности при старте (ТЗ §12). */
export function checkIntegrity(): boolean {
  const db = getDb();
  const row = db.pragma('integrity_check', { simple: true }) as unknown;
  return row === 'ok' || row === 'ok' || String(row) === 'ok';
}

export type DB = Database.Database;
