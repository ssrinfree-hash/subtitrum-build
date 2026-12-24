/**
 * Хеширование паролей: Argon2id (OWASP-параметры: 19 MiB, t=2, p=1 — удерживаем RAM
 * в пределах лимита сервера при 512 MB).
 */
import argon2 from 'argon2';

const OPTS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, OPTS);
}

export function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return argon2.verify(hash, plain);
}

/** Базовые проверки сложности без раскрытия правил в ошибках. */
export function passwordProblems(pw: string, email?: string): string[] {
  const problems: string[] = [];
  if (pw.length < 10) problems.push('Пароль должен быть не короче 10 символов');
  if (pw.length > 128) problems.push('Пароль должен быть не длиннее 128 символов');
  if (/^(password|123456|12345678|qwerty|111111|123456789|12345|abc123|password1|iloveyou|admin|welcome|monkey|dragon|letmein)/i.test(pw)) {
    problems.push('Этот пароль входит в список распространённых');
  }
  if (email && pw.toLowerCase().includes(email.split('@')[0]!.toLowerCase())) {
    problems.push('Пароль не должен содержать имя почтового ящика');
  }
  return problems;
}
