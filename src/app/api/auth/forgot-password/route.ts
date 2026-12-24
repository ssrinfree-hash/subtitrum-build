import { NextRequest } from 'next/server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { randomToken, sha256Hex } from '@/lib/crypto';
import { jsonOk, jsonError, rateLimited, reqIp } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';
import { sendMail } from '@/lib/mail';
import { appUrl, getEnv, smtpConfigured } from '@/config/env';

const schema = z.object({ email: z.string().email().max(254) });

export async function POST(req: NextRequest) {
  const ip = reqIp(req);
  const rl = limitIp(ip, 'forgot-password', 5, 3600_000);
  if (!rl.ok) return rateLimited(rl);

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Укажите корректный email');

  if (!smtpConfigured(getEnv())) {
    // Честный ответ без утечки существования аккаунта: без SMTP сброс только через админа.
    return jsonError(503, 'smtp_not_configured', 'Сброс пароля по email временно недоступен. Обратитесь к администрации через страницу DMCA.');
  }

  const db = getDb();
  const user = db.prepare("SELECT id, email FROM users WHERE email = ? AND status = 'active'")
    .get(parsed.data.email.toLowerCase()) as { id: string; email: string } | undefined;
  if (user) {
    const token = randomToken(32);
    db.prepare('INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(randomUUID(), user.id, sha256Hex(token), Date.now() + 30 * 60 * 1000, Date.now());
    const url = `${appUrl()}/reset-password?token=${token}`;
    await sendMail(user.email, `${getEnv().APP_NAME}: сброс пароля`, `Одноразовая ссылка сброса пароля (30 минут):\n${url}\n\nЕсли это были не вы — просто проигнорируйте письмо, пароль не изменится.`);
  }
  // Одинаковый ответ независимо от существования email.
  return jsonOk({ message: 'Если email зарегистрирован, письмо со ссылкой отправлено. Ссылка действует 30 минут.' });
}
