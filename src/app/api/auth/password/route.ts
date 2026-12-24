import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { verifyPassword, hashPassword, passwordProblems } from '@/lib/password';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { revokeAllSessions } from '@/lib/auth/session';

const schema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(10).max(128),
  passwordConfirm: z.string(),
});

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'password-change', limit: 5, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;
  const user = auth.user;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы');
  if (parsed.data.newPassword !== parsed.data.passwordConfirm) {
    return jsonError(400, 'password_mismatch', 'Пароли не совпадают');
  }
  const problems = passwordProblems(parsed.data.newPassword, user.email);
  if (problems.length) return jsonError(400, 'weak_password', problems[0]!, problems);

  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
  if (!(await verifyPassword(row.password_hash, parsed.data.currentPassword))) {
    return jsonError(401, 'bad_password', 'Текущий пароль неверен');
  }
  const now = Date.now();
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?')
    .run(await hashPassword(parsed.data.newPassword), now, user.id);
  // Все сессии, кроме текущей, инвалидируются (ТЗ §7).
  const revoked = revokeAllSessions(user.id, user.sessionId);
  return jsonOk({ message: 'Пароль изменён', revoked_sessions: revoked });
}
