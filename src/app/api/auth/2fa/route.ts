import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { encryptSecret, decryptSecret } from '@/lib/crypto';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { generateTotpSecret, verifyTotp, generateBackupCodes, otpauthUrl } from '@/lib/auth/totp';
import { getEnv } from '@/config/env';

const schema = z.object({ action: z.enum(['setup', 'enable', 'disable']), code: z.string().max(20).optional(), password: z.string().max(128).optional() });

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: '2fa', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;
  const user = auth.user;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');
  const { action, code, password } = parsed.data;

  const db = getDb();
  const row = db.prepare('SELECT password_hash, totp_enabled, totp_confirmed, totp_secret_enc FROM users WHERE id = ?')
    .get(user.id) as { password_hash: string; totp_enabled: number; totp_confirmed: number; totp_secret_enc: string | null };
  const { verifyPassword } = await import('@/lib/password');

  if (action === 'setup') {
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET totp_secret_enc = ?, totp_confirmed = 0, updated_at = ? WHERE id = ?')
      .run(encryptSecret(secret), Date.now(), user.id);
    return jsonOk({
      secret,
      otpauth_url: otpauthUrl(secret, user.email, getEnv().APP_NAME),
      hint: 'Добавьте секрет в приложение-аутентификатор и подтвердите кодом (action=enable).',
    });
  }

  if (action === 'enable') {
    if (!row.totp_secret_enc) return jsonError(400, 'no_setup', 'Сначала выполните setup');
    if (!code) return jsonError(400, 'validation', 'Введите код из приложения');
    const secret = decryptSecret(row.totp_secret_enc);
    if (!verifyTotp(secret, code)) return jsonError(401, 'totp_invalid', 'Неверный код');
    const backup = generateBackupCodes();
    db.prepare('UPDATE users SET totp_enabled = 1, totp_confirmed = 1, backup_codes_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(backup.hashed), Date.now(), user.id);
    return jsonOk({ enabled: true, backup_codes: backup.plain, warning: 'Резервные коды показываются один раз. Сохраните их.' });
  }

  if (action === 'disable') {
    if (!password || !(await verifyPassword(row.password_hash, password))) {
      return jsonError(401, 'bad_password', 'Введите текущий пароль для отключения 2FA');
    }
    if (row.totp_enabled !== 1) return jsonError(400, 'not_enabled', '2FA не включена');
    db.prepare('UPDATE users SET totp_enabled = 0, totp_confirmed = 0, totp_secret_enc = NULL, backup_codes_json = NULL, updated_at = ? WHERE id = ?')
      .run(Date.now(), user.id);
    return jsonOk({ enabled: false });
  }

  return jsonError(400, 'unknown_action', 'Неизвестное действие');
}
