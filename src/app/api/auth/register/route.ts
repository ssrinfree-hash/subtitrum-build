import { NextRequest } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { getEnv } from '@/config/env';
import { hashPassword, passwordProblems } from '@/lib/password';
import { jsonOk, jsonError, rateLimited, reqIp } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { createSession, setSessionCookie } from '@/lib/auth/session';
import { getSettingBool } from '@/lib/settings';
import { log } from '@/lib/logger';

const bodySchema = z.object({
  email: z.string().email().max(254),
  username: z.string().min(3).max(32).regex(/^[a-z0-9_-]+$/i, 'Имя пользователя: латиница, цифры, _ и -'),
  displayName: z.string().min(2).max(60),
  password: z.string().min(10).max(128),
  passwordConfirm: z.string(),
  agreeRules: z.literal(true),
  rightsConfirmed: z.literal(true),
  honeypot: z.string().max(0).optional().or(z.literal('').optional()),
});

export async function POST(req: NextRequest) {
  const ip = reqIp(req);
  const rl = limitIp(ip, 'register', 5, 60 * 60 * 1000); // 5 регистраций в час с IP
  if (!rl.ok) return rateLimited(rl);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, 'bad_json', 'Некорректный JSON');
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return jsonError(400, 'validation', first ? `${first.path.join('.')}: ${first.message}` : 'Проверьте поля формы', parsed.error.issues);
  }
  const data = parsed.data;
  // Honeypot: невидимое поле для ботов должно остаться пустым.
  if (data.honeypot) return jsonOk({});

  if (!getSettingBool('registration_open', true)) {
    return jsonError(403, 'registration_closed', 'Регистрация временно закрыта');
  }
  if (data.password !== data.passwordConfirm) {
    return jsonError(400, 'password_mismatch', 'Пароли не совпадают');
  }
  const problems = passwordProblems(data.password, data.email);
  if (problems.length) return jsonError(400, 'weak_password', problems[0]!, problems);

  const db = getDb();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(data.email.toLowerCase())) {
    // Не раскрываем существование email перед переборщиком — общее сообщение.
    return jsonError(409, 'email_taken', 'Не удалось создать аккаунт: проверьте данные или попробуйте войти');
  }
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(data.username.toLowerCase())) {
    return jsonError(409, 'username_taken', 'Это имя пользователя уже занято');
  }

  const env = getEnv();
  const requireVerification = getSettingBool('require_email_verification', false);
  const id = randomUUID();
  const now = Date.now();
  db.prepare(`
    INSERT INTO users (id, email, username, password_hash, display_name, role, status,
      email_verified_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'user', 'active', ?, ?, ?)
  `).run(id, data.email.toLowerCase(), data.username.toLowerCase(), await hashPassword(data.password),
    data.displayName, requireVerification ? null : now, now, now);
  db.prepare('INSERT INTO user_roles (user_id, role, created_at) VALUES (?, ?, ?)').run(id, 'user', now);
  db.prepare('INSERT INTO profiles (user_id) VALUES (?)').run(id);

  if (requireVerification) {
    // Верификация по email возможна только с настроенным SMTP.
    const { sendVerificationEmail } = await import('@/lib/mail-verification');
    await sendVerificationEmail(id, data.email);
    log('auth').info('registered (verification required)', { user_id: id });
  } else {
    log('auth').info('registered', { user_id: id });
  }

  const { token, expiresAt } = await createSession(id, { remember: true, ip, ua: req.headers.get('user-agent') });
  await setSessionCookie(token, expiresAt);
  return jsonOk({ user: { id, username: data.username, email: data.email, mustChangePassword: false } });
}
