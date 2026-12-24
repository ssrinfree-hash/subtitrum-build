import { getDb } from '@/db';
import { hashIp } from '@/lib/crypto';
import { reqIp } from '@/lib/auth/guard';
import type { NextRequest } from 'next/server';

/**
 * Неизменяемый журнал действий модераторов и админов (ТЗ §6, §14).
 * Пишем метаданные (небольшие JSON), не секреты и не тексты субтитров.
 */
export function writeAudit(
  req: NextRequest | null,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>,
): void {
  const db = getDb();
  // id INTEGER AUTOINCREMENT — свой id не передаём (TEXT в INTEGER = datatype mismatch).
  db.prepare(`
    INSERT INTO audit_log (actor_id, action, entity_type, entity_id, ip_hash, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    actorId,
    action,
    entityType,
    entityId ?? null,
    hashIp(req ? reqIp(req) : ''),
    metadata ? JSON.stringify(metadata) : null,
    Date.now(),
  );
}

export function auditQuery(filters: {
  actorId?: string;
  action?: string;
  entityType?: string;
  limit?: number;
  offset?: number;
}) {
  const db = getDb();
  const where: string[] = [];
  const args: unknown[] = [];
  if (filters.actorId) { where.push('actor_id = ?'); args.push(filters.actorId); }
  if (filters.action) { where.push('action = ?'); args.push(filters.action); }
  if (filters.entityType) { where.push('entity_type = ?'); args.push(filters.entityType); }
  const sql = `SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  args.push(filters.limit ?? 50, filters.offset ?? 0);
  return db.prepare(sql).all(...args) as Array<Record<string, unknown>>;
}
