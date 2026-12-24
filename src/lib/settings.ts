import { getDb } from '@/db';

/**
 * app_settings: ключ-значение с коротким кэшем в памяти (5 с),
 * чтобы не ходить в SQLite на каждый запрос публичных страниц.
 */
let cache: { data: Map<string, string>; at: number } | null = null;
const TTL = 5000;

function loadAll(): Map<string, string> {
  const now = Date.now();
  if (cache && now - cache.at < TTL) return cache.data;
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  cache = { data: map, at: now };
  return map;
}

export function getSetting(key: string): string {
  return loadAll().get(key) ?? '';
}

export function getSettingBool(key: string, def = false): boolean {
  const v = loadAll().get(key);
  if (v == null || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export function getSettingInt(key: string, def = 0): number {
  const v = parseInt(loadAll().get(key) ?? '', 10);
  return Number.isFinite(v) ? v : def;
}

export function setSetting(key: string, value: string, updatedBy?: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by
  `).run(key, value, Date.now(), updatedBy ?? null);
  cache = null;
}

export function allSettings(): Record<string, string> {
  return Object.fromEntries(loadAll().entries());
}
