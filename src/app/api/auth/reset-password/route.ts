import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { sha256Hex } from '@/lib/crypto';
import { hashPassword, passwordProblems } from '@/lib/password';
import { jsonOk, jsonError, rateLimited, reqIp } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { revokeAllSessions } from '@/lib/auth/session';

const schema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(10).max(128),
  passwordConfirm: z.string(),
});

export async function POST(req: NextRequest) {
  const rl = limitIp(reqIp(req), 'reset-password', 10, 3600_000);
  if (!rl.ok) return rateLimited(rl);

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы');
  if (parsed.data.password !== parsed.data.passwordConfirm) {
    return jsonError(400, 'password_mismatch', 'Пароли не совпадают');
  }
  const problems = passwordProblems(parsed.data.password);
  if (problems.length) return jsonError(400, 'weak_password', problems[0]!, problems);

  const db = getDb();
  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
    .get(sha256Hex(parsed.data.token), Date.now()) as { id: string; user_id: string } | undefined;
  if (!row) return jsonError(400, 'invalid_token', 'Ссылка недействительна или истекла');

  const now = Date.now();
  const passwordHash = await hashPassword(parsed.data.password);
  const run = db.transaction(() => {
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now, row.id);
    db.prepare('UPDATE users SET password_hash = ?, failed_login_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?')
      .run(passwordHash, now, row.user_id);
  });
  run();
  revokeAllSessions(row.user_id);
  return jsonOk({ message: 'Пароль изменён. Войдите заново.' });
}
