import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { notify, notifyModerators } from '@/lib/notifications';
import { writeAudit } from '@/lib/audit';
import type { NextRequest } from 'next/server';

/**
 * Модерация (ТЗ §13): автоматические проверки реализованы в worker/assembleJob
 * (пустая транскрипция, низкая уверенность, предмодерация). Здесь — действия
 * модераторов, жалобы и наказания. Все действия пишутся в audit_log.
 */

export interface ModerationItem {
  id: string;
  job_id: string | null;
  subtitle_id: string | null;
  reason: string;
  reason_code: string | null;
  status: string;
  priority: number;
  assigned_to: string | null;
  notes: string | null;
  created_at: number;
  reviewed_at: number | null;
  job_public_id: string | null;
  user_id: string | null;
  language: string | null;
  cue_count: number | null;
  title_name: string | null;
  episode: string | null;
}

export function moderationQueue(status?: string, limit = 50, offset = 0): ModerationItem[] {
  const db = getDb();
  const where = status && status !== 'all' ? 'WHERE mq.status = ?' : '';
  const args = status && status !== 'all' ? [status] : [];
  return db.prepare(`
    SELECT mq.*, j.public_id AS job_public_id, j.user_id, j.language_detected AS language, j.id AS _job,
           s.cue_count, j.title_name,
           CASE WHEN j.season IS NOT NULL AND j.episode_number IS NOT NULL
                THEN 's' || printf('%02d', j.season) || 'e' || printf('%02d', j.episode_number) ELSE NULL END AS episode
    FROM moderation_queue mq
    LEFT JOIN transcription_jobs j ON j.id = mq.job_id
    LEFT JOIN subtitles s ON s.id = mq.subtitle_id
    ${where}
    ORDER BY mq.priority ASC, mq.created_at ASC LIMIT ? OFFSET ?
  `).all(...args, limit, offset) as unknown as ModerationItem[];
}

export interface ReportRow {
  id: string;
  reporter_id: string | null;
  target_type: string;
  target_id: string;
  reason: string;
  comment: string;
  status: string;
  resolution: string | null;
  created_at: number;
  resolved_at: number | null;
  resolved_by: string | null;
}

export function createReport(input: {
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  comment: string;
}): string {
  const db = getDb();
  const id = randomUUID();
  db.prepare(`
    INSERT INTO reports (id, reporter_id, target_type, target_id, reason, comment, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(id, input.reporterId, input.targetType, input.targetId, input.reason, input.comment.slice(0, 2000), Date.now());
  notifyModerators({ type: 'report', title: 'Новая жалоба', body: `Жалоба на ${input.targetType} (${input.reason})`, link: '/moderation/reports' });
  return id;
}

export function listReports(status?: string, limit = 50, offset = 0): ReportRow[] {
  const db = getDb();
  const where = status && status !== 'all' ? 'WHERE status = ?' : '';
  const args = status && status !== 'all' ? [status] : [];
  return db.prepare(`SELECT * FROM reports ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as ReportRow[];
}

export type ModerationAction = 'approve' | 'reject' | 'hide' | 'request_changes' | 'ban_author' | 'note';

/** Действие модератора по элементу очереди. Возвращает человекочитаемую ошибку или null. */
export function applyModerationAction(
  req: NextRequest | null,
  actorId: string,
  actorRole: string,
  queueId: string,
  action: ModerationAction,
  reason: string,
  notes: string,
): { error?: string } {
  const db = getDb();
  const item = db.prepare('SELECT * FROM moderation_queue WHERE id = ?').get(queueId) as
    | { id: string; job_id: string | null; subtitle_id: string | null; status: string; reason: string; reason_code: string | null }
    | undefined;
  if (!item) return { error: 'Элемент очереди не найден' };
  if (item.status === 'approved' || item.status === 'rejected') return { error: 'Элемент уже решён' };

  const now = Date.now();
  const job = item.job_id
    ? (db.prepare('SELECT user_id, public_id FROM transcription_jobs WHERE id = ?').get(item.job_id) as { user_id: string; public_id: string } | undefined)
    : undefined;

  const dbRun = db.transaction(() => {
    db.prepare('INSERT INTO moderation_actions (queue_id, actor_id, action, reason, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(queueId, actorId, action, reason || null, notes || null, now);

    switch (action) {
      case 'approve': {
        db.prepare('UPDATE moderation_queue SET status = ?, reviewed_at = ?, decided_by = ?, assigned_to = COALESCE(assigned_to, ?), notes = COALESCE(?, notes) WHERE id = ?')
          .run('approved', now, actorId, actorId, notes || null, queueId);
        if (item.job_id) {
          db.prepare("UPDATE transcription_jobs SET status = 'published', stage_text = 'Опубликовано', progress = 100, finished_at = COALESCE(finished_at, ?), updated_at = ? WHERE id = ?")
            .run(now, now, item.job_id);
        }
        if (item.subtitle_id) {
          db.prepare("UPDATE subtitle_assets SET status = 'approved', published_at = ?, updated_at = ? WHERE subtitle_id = ?")
            .run(now, now, item.subtitle_id);
        }
        break;
      }
      case 'reject': {
        if (!reason) throw new Error('Причина отклонения обязательна');
        db.prepare('UPDATE moderation_queue SET status = ?, reviewed_at = ?, decided_by = ?, assigned_to = COALESCE(assigned_to, ?), notes = COALESCE(?, notes) WHERE id = ?')
          .run('rejected', now, actorId, actorId, reason, queueId);
        if (item.job_id) {
          db.prepare("UPDATE transcription_jobs SET status = 'failed', error_code = 'rejected', error_message = ?, stage_text = 'Отклонено модератором', finished_at = ?, updated_at = ? WHERE id = ?")
            .run(reason, now, now, item.job_id);
        }
        if (item.subtitle_id) {
          db.prepare("UPDATE subtitle_assets SET status = 'rejected', updated_at = ? WHERE subtitle_id = ?").run(now, item.subtitle_id);
        }
        break;
      }
      case 'hide': {
        if (item.subtitle_id) {
          db.prepare("UPDATE subtitle_assets SET status = 'hidden', updated_at = ? WHERE subtitle_id = ?").run(now, item.subtitle_id);
        }
        db.prepare('UPDATE moderation_queue SET status = ?, reviewed_at = ?, decided_by = ?, notes = COALESCE(?, notes) WHERE id = ?')
          .run('approved', now, actorId, notes || null, queueId);
        break;
      }
      case 'request_changes': {
        db.prepare('UPDATE moderation_queue SET status = ?, reviewed_at = ?, decided_by = ?, notes = COALESCE(?, notes) WHERE id = ?')
          .run('in_review', now, actorId, (notes || '') || null, queueId);
        break;
      }
      case 'ban_author': {
        if (roleLevel(actorRole) < 30) throw new Error('Недостаточно прав для бана');
        if (job) {
          db.prepare("UPDATE users SET status = 'banned', ban_reason = ?, updated_at = ? WHERE id = ? AND role IN ('user','trusted')")
            .run(reason || 'Бан модератором', now, job.user_id);
        }
        break;
      }
      case 'note': {
        db.prepare('UPDATE moderation_queue SET notes = COALESCE(?, notes), assigned_to = COALESCE(assigned_to, ?) WHERE id = ?')
          .run(notes || null, actorId, queueId);
        break;
      }
    }
  });
  try {
    dbRun();
  } catch (e) {
    return { error: (e as Error).message };
  }

  writeAudit(req, actorId, `moderation:${action}`, 'moderation_queue', queueId, { reason: reason || null });

  if (job && (action === 'approve' || action === 'reject' || action === 'hide')) {
    const titles: Record<string, string> = {
      approve: 'Субтитры одобрены',
      reject: 'Субтитры отклонены',
      hide: 'Субтитры скрыты',
    };
    notify(job.user_id, 'moderation', titles[action]!, reason || 'Без причины', `/dashboard/uploads/${job.public_id}`);
  }
  return {};
}

function roleLevel(role: string): number {
  const levels: Record<string, number> = { guest: 0, user: 10, trusted: 20, moderator: 30, admin: 40, owner: 50 };
  return levels[role] ?? 0;
}

/** Наказания для админа/модератора (ТЗ §13). Модератор не может банить admin+. */
export function setBan(
  req: NextRequest | null,
  actorId: string,
  actorRole: string,
  targetUserId: string,
  banned: boolean,
  reason: string,
  untilMs: number | null,
): { error?: string } {
  const db = getDb();
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetUserId) as { id: string; role: string } | undefined;
  if (!target) return { error: 'Пользователь не найден' };
  if (roleLevel(target.role) >= 40 && roleLevel(actorRole) < 50) return { error: 'Модератор не может банить администратора' };
  if (target.id === actorId) return { error: 'Нельзя применять действие к себе' };
  db.prepare('UPDATE users SET status = ?, ban_reason = ?, ban_until = ?, updated_at = ? WHERE id = ?')
    .run(banned ? 'banned' : 'active', banned ? reason || null : null, banned ? untilMs : null, Date.now(), targetUserId);
  writeAudit(req, actorId, banned ? 'user:ban' : 'user:unban', 'user', targetUserId, { reason: reason || null });
  return {};
}
