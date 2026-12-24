import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { verifyPassword } from '@/lib/password';
import { jsonOk, jsonError, rateLimited, reqIp } from '@/lib/auth/guard';
import { limitIp, lockDurationMs } from '@/lib/auth/rate-limit';
import { rotateSession, revokeAllSessions } from '@/lib/auth/session';
import { verifyTotp, consumeBackupCode } from '@/lib/auth/totp';
import { decryptSecret } from '@/lib/crypto';
import { log } from '@/lib/logger';
import { writeAudit } from '@/lib/audit';
const bodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
  remember: z.boolean().default(false),
  code: z.string().max(20).optional(),
});

export async function POST(req: NextRequest) {
  const ip = reqIp(req);
  const rl = limitIp(ip, 'login', 20, 15 * 60 * 1000);
  if (!rl.ok) return rateLimited(rl);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'bad_json', 'Некорректный JSON');
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы');

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL')
    .get(parsed.data.email.toLowerCase()) as
    | { id: string; email: string; username: string; password_hash: string; display_name: string; role: string; status: string;
        failed_login_count: number; locked_until: number | null; totp_enabled: number; totp_secret_enc: string | null;
        totp_confirmed: number; backup_codes_json: string | null; must_change_password: number }
    | undefined;

  const GENERIC = 'Неверный email или пароль';
  if (!user) {
    // Единая задержка, чтобы не раскрывать существование email по времени ответа.
    await new Promise((r) => setTimeout(r, 300));
    return jsonError(401, 'bad_credentials', GENERIC);
  }
  if (user.status === 'banned') {
    return jsonError(403, 'banned', 'Аккаунт заблокирован. Свяжитесь с администрацией через /dmca или поддержку.');
  }
  if (user.status === 'deleted') return jsonError(401, 'bad_credentials', GENERIC);
  if (user.locked_until && user.locked_until > Date.now()) {
    const minutes = Math.ceil((user.locked_until - Date.now()) / 60000);
    return jsonError(423, 'locked', `Аккаунт временно заблокирован после неудачных попыток входа. Повторите через ${minutes} мин.`);
  }

  const passwordOk = await verifyPassword(user.password_hash, parsed.data.password);
  if (!passwordOk) {
    const failed = user.failed_login_count + 1;
    const lockMs = lockDurationMs(failed);
    db.prepare('UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?')
      .run(failed, lockMs > 0 ? Date.now() + lockMs : null, Date.now(), user.id);
    log('auth').warn('login failed', { user_id: user.id, failed });
    return jsonError(401, 'bad_credentials', GENERIC);
  }

  // 2FA для админа/владельца (если включена у пользователя)
  if (user.totp_enabled === 1 && user.totp_confirmed === 1) {
    const code = parsed.data.code?.trim();
    if (!code) {
      return jsonError(401, 'totp_required', 'Введите код двухфакторной аутентификации');
    }
    const secret = decryptSecret(user.totp_secret_enc);
    const ok = verifyTotp(secret, code) ||
      (user.backup_codes_json ? consumeBackupCodeInDb(user.id, code, user.backup_codes_json) : false);
    if (!ok) return jsonError(401, 'totp_invalid', 'Неверный код подтверждения');
  }

  db.prepare('UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?')
    .run(Date.now(), Date.now(), user.id);

  if (parsed.data.remember === false) {
    revokeAllSessions(user.id);
  }
  const ua = req.headers.get('user-agent');
  await rotateSession(req.cookies.get('st_session')?.value ?? null, user.id, { remember: parsed.data.remember, ip, ua });
  writeAudit(req, user.id, 'auth:login', 'user', user.id, {});
  log('auth').info('login ok', { user_id: user.id, role: user.role });

  return jsonOk({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
      mustChangePassword: user.must_change_password === 1,
    },
  });
}

/** Проверка и расход резервного кода. */
function consumeBackupCodeInDb(userId: string, code: string, hashedJson: string): boolean {
  try {
    const hashes = JSON.parse(hashedJson) as string[];
    const remaining = consumeBackupCode(code, hashes);
    if (remaining.length === hashes.length) return false; // код не совпал ни с одним хэшем
    getDb().prepare('UPDATE users SET backup_codes_json = ? WHERE id = ?')
      .run(JSON.stringify(remaining), userId);
    return true;
  } catch {
    return false;
  }
}
