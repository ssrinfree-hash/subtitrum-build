import { getDb } from '@/db';

export function notify(userId: string, type: string, title: string, body: string, link?: string): void {
  getDb().prepare('INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(userId, type, title, body, link ?? null, Date.now());
}

export function notifyModerators(payload: { type: string; title: string; body: string; link?: string }): void {
  getDb().prepare("INSERT INTO notifications (user_id, type, title, body, link, created_at) SELECT id, ?, ?, ?, ?, ? FROM users WHERE role IN ('moderator','admin','owner') AND status = 'active'")
    .run(payload.type, payload.title, payload.body, payload.link ?? null, Date.now());
}

export function listNotifications(userId: string, limit = 50, offset = 0) {
  return getDb().prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(userId, limit, offset) as Array<{
      id: number; type: string; title: string; body: string; link: string | null; read_at: number | null; created_at: number;
    }>;
}

export function unreadCount(userId: string): number {
  return (getDb().prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(userId) as { c: number }).c;
}

export function markRead(userId: string, ids?: number[]): void {
  const db = getDb();
  if (ids && ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${placeholders})`)
      .run(Date.now(), userId, ...ids);
  } else {
    db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(Date.now(), userId);
  }
}
