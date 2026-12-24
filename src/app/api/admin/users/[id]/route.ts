import { NextRequest } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { setBan } from '@/lib/moderation';
import { writeAudit } from '@/lib/audit';
import { revokeAllSessions, roleLevel } from '@/lib/auth/session';

import { notify } from '@/lib/notifications';

/**
 * POST /api/admin/users/[id] — действия администратора над пользователем.
 * Роли: admin+. Понижение последнего admin и само-понижение запрещены (ТЗ §6).
 */
const schema = z.object({
  action: z.enum(['set_role', 'ban', 'unban', 'revoke_sessions', 'reset_password', 'delete', 'restore', 'note']),
  role: z.enum(['user', 'trusted', 'moderator', 'admin', 'owner']).optional(),
  reason: z.string().max(500).optional(),
  until: z.string().optional(),
  note: z.string().max(2000).optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-users', limit: 60, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  const target = db.prepare('SELECT id, email, username, role, status FROM users WHERE id = ?').get(id) as
    | { id: string; email: string; username: string; role: string; status: string } | undefined;
  if (!target) return jsonError(404, 'not_found', 'Пользователь не найден');

  const d = parsed.data;
  const now = Date.now();

  if (d.action === 'set_role') {
    if (!d.role) return jsonError(400, 'validation', 'Укажите роль');
    if (target.id === auth.user.id && roleLevel(d.role) < roleLevel(target.role)) {
      return jsonError(403, 'self_demote', 'Нельзя понизить свою роль');
    }
    if (target.role === 'admin' && roleLevel(d.role) < 40) {
      const admins = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role IN ('admin','owner') AND status = 'active'").get() as { c: number };
      if (admins.c <= 1) return jsonError(403, 'last_admin', 'Нельзя понизить последнего администратора');
    }
    db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(d.role, now, target.id);
    db.prepare('INSERT OR REPLACE INTO user_roles (user_id, role, assigned_by, created_at) VALUES (?, ?, ?, ?)')
      .run(target.id, d.role, auth.user.id, now);
    notify(target.id, 'system', 'Изменена роль', `Ваша роль изменена на «${d.role}»`);
    writeAudit(req, auth.user.id, 'user:set_role', 'user', target.id, { role: d.role });
    return jsonOk({ message: `Роль изменена на ${d.role}` });
  }

  if (d.action === 'ban' || d.action === 'unban') {
    let untilMs: number | null = null;
    if (d.until && d.action === 'ban') {
      const hours = parseInt(d.until, 10);
      untilMs = Number.isFinite(hours) && hours > 0 ? now + hours * 3600 * 1000 : null;
    }
    const res = setBan(req, auth.user.id, auth.user.role, target.id, d.action === 'ban', d.reason ?? '', untilMs);
    if (res.error) return jsonError(403, 'ban_failed', res.error);
    if (d.action === 'ban') revokeAllSessions(target.id);
    notify(target.id, 'system', d.action === 'ban' ? 'Аккаунт заблокирован' : 'Блокировка снята',
      d.reason || 'Решение администрации');
    return jsonOk({ message: d.action === 'ban' ? 'Пользователь заблокирован' : 'Блокировка снята' });
  }

  if (d.action === 'revoke_sessions') {
    const n = revokeAllSessions(target.id);
    writeAudit(req, auth.user.id, 'user:revoke_sessions', 'user', target.id, { revoked: n });
    return jsonOk({ message: `Завершено сессий: ${n}` });
  }

  if (d.action === 'reset_password') {
    // Пароль не показывается админу: генерируем одноразовый токен и отправляем ссылку в уведомление.
    const token = randomUUID().replace(/-/g, '');
    db.prepare('INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(randomUUID(), target.id, (await import('@/lib/crypto')).sha256Hex(token), now + 24 * 3600 * 1000, now);
    notify(target.id, 'system', 'Сброс пароля администратором',
      'Администратор инициировал сброс вашего пароля. Токен сброса выдан через панель администратора — обратитесь к администрации для получения ссылки.', '/dashboard/settings');
    writeAudit(req, auth.user.id, 'user:reset_password', 'user', target.id, {});
    return jsonOk({ message: 'Токен сброса создан (24 ч). Пользователю отправлено уведомление.', token_hint: token.slice(0, 4) });
  }

  if (d.action === 'delete') {
    if (target.role === 'admin' || target.role === 'owner') {
      const admins = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role IN ('admin','owner') AND status = 'active'").get() as { c: number };
      if (admins.c <= 1) return jsonError(403, 'last_admin', 'Нельзя удалить последнего администратора');
    }
    db.prepare("UPDATE users SET status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ?").run(now, now, target.id);
    revokeAllSessions(target.id);
    writeAudit(req, auth.user.id, 'user:delete', 'user', target.id, { reason: d.reason ?? null });
    return jsonOk({ message: 'Пользователь удалён (мягкое удаление)' });
  }

  if (d.action === 'restore') {
    db.prepare("UPDATE users SET status = 'active', deleted_at = NULL, updated_at = ? WHERE id = ?").run(now, target.id);
    writeAudit(req, auth.user.id, 'user:restore', 'user', target.id, {});
    return jsonOk({ message: 'Пользователь восстановлен' });
  }

  if (d.action === 'note') {
    db.prepare('UPDATE users SET admin_note = ?, updated_at = ? WHERE id = ?').run(d.note ?? '', now, target.id);
    writeAudit(req, auth.user.id, 'user:note', 'user', target.id, {});
    return jsonOk({ message: 'Примечание сохранено' });
  }

  return jsonError(400, 'unknown_action', 'Неизвестное действие');
}
