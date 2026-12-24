import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { verifyPassword } from '@/lib/password';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { revokeAllSessions } from '@/lib/auth/session';
import { writeAudit } from '@/lib/audit';

const schema = z.object({
  password: z.string().min(1).max(128),
  confirmWord: z.literal('DELETE'),
});

/**
 * Удаление аккаунта с подтверждением пароля и задержкой 7 дней (ТЗ §7).
 * Отменить можно до истечения срока (см. POST с action=cancel).
 * Фактическая анонимизация выполняется maintenance при истечении срока.
 */
export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'delete-account', limit: 3, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = z.object({ action: z.enum(['request', 'cancel']), password: z.string().max(128).optional(), confirmWord: z.string().max(10).optional() }).safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  const row = db.prepare('SELECT password_hash, role, deletion_scheduled_at FROM users WHERE id = ?').get(auth.user.id) as
    | { password_hash: string; role: string; deletion_scheduled_at: number | null };

  if (parsed.data.action === 'cancel') {
    db.prepare('UPDATE users SET deletion_scheduled_at = NULL, updated_at = ? WHERE id = ?').run(Date.now(), auth.user.id);
    return jsonOk({ message: 'Удаление аккаунта отменено' });
  }

  // Последнего admin/owner удалять нельзя (ТЗ §6).
  if (row.role === 'admin' || row.role === 'owner') {
    const admins = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role IN ('admin','owner') AND status = 'active'").get() as { c: number };
    if (admins.c <= 1) return jsonError(403, 'last_admin', 'Нельзя удалить последнего администратора');
  }
  if (!parsed.data.password || !(await verifyPassword(row.password_hash, parsed.data.password))) {
    return jsonError(401, 'bad_password', 'Введите текущий пароль');
  }
  if (parsed.data.confirmWord !== 'DELETE') {
    return jsonError(400, 'confirm_word', 'Введите слово DELETE для подтверждения');
  }

  const scheduledAt = Date.now() + 7 * 24 * 3600 * 1000;
  db.prepare('UPDATE users SET deletion_scheduled_at = ?, updated_at = ? WHERE id = ?').run(scheduledAt, Date.now(), auth.user.id);
  revokeAllSessions(auth.user.id, auth.user.sessionId);
  writeAudit(req, auth.user.id, 'account:delete-requested', 'user', auth.user.id, { scheduled_at: scheduledAt });
  return jsonOk({ scheduled_at: scheduledAt, message: 'Аккаунт будет удалён через 7 дней. Войдите и отмените удаление, если передумаете.' });
}
