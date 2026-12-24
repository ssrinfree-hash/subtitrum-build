import { getEnv, smtpConfigured } from '@/config/env';
import { log } from '@/lib/logger';

/**
 * Минимальная почтовая обёртка на nodemailer (ленивый import — модуль загружается
 * только если SMTP настроен). Без почты: верификация отключена, сброс пароля
 * возвращает токен только админу через уведомление (см. /api/auth/forgot-password).
 */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  const env = getEnv();
  if (!smtpConfigured(env)) {
    log('mail').warn('SMTP не настроен, письмо не отправлено', { to });
    return false;
  }
  try {
    const nodemailer = await import('nodemailer');
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    });
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
    return true;
  } catch (e) {
    log('mail').error('sendMail failed', { error: (e as Error).message });
    return false;
  }
}
