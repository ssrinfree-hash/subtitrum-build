import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { randomToken, sha256Hex } from '@/lib/crypto';
import { sendMail } from '@/lib/mail';
import { appUrl, getEnv } from '@/config/env';

/**
 * Email-верификация. Включается настройкой require_email_verification и работает
 * только при настроенном SMTP (иначе аккаунты активируются сразу — ТЗ §7).
 */
export async function sendVerificationEmail(userId: string, email: string): Promise<boolean> {
  const token = randomToken(32);
  const db = getDb();
  const now = Date.now();
  db.prepare('INSERT INTO email_verifications (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, sha256Hex(token), now + 24 * 3600 * 1000, now);
  const url = `${appUrl()}/verify-email?token=${token}`;
  return sendMail(email, `${getEnv().APP_NAME}: подтверждение email`, `Подтвердите email по ссылке (действует 24 часа):\n${url}\n\nЕсли вы не регистрировались — проигнорируйте письмо.`);
}

export async function confirmVerification(token: string): Promise<boolean> {
  const db = getDb();
  const row = db.prepare('SELECT * FROM email_verifications WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
    .get(sha256Hex(token), Date.now()) as { id: string; user_id: string } | undefined;
  if (!row) return false;
  const run = db.transaction(() => {
    db.prepare('UPDATE email_verifications SET used_at = ? WHERE id = ?').run(Date.now(), row.id);
    db.prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?').run(Date.now(), Date.now(), row.user_id);
  });
  run();
  return true;
}
