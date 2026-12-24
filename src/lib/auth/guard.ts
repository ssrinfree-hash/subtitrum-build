import { NextRequest, NextResponse } from 'next/server';
import { CSRF_COOKIE, getSessionByToken, roleLevel, type SessionUser } from './session';
import { limitIp, limitUser, type RateResult } from './rate-limit';

/**
 * Хелперы route handlers: IP за nginx, CSRF double-submit, JSON-ошибки
 * с request_id (формат из ТЗ §16), проверка ролей.
 */

export function reqIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]!.trim();
  return req.headers.get('x-real-ip') ?? '';
}

export function csrfOk(req: NextRequest): boolean {
  const header = req.headers.get('x-csrf-token') ?? '';
  const cookie = req.cookies.get(CSRF_COOKIE)?.value ?? '';
  return header.length > 0 && header === cookie;
}

export function requestId(): string {
  return crypto.randomUUID();
}

export function jsonOk(data: Record<string, unknown>, init?: ResponseInit): NextResponse {
  return NextResponse.json({ ok: true, ...data }, init);
}

export function jsonError(status: number, code: string, message: string, details?: unknown): NextResponse {
  return NextResponse.json(
    { ok: false, error: { code, message, details: details ?? null, request_id: requestId() } },
    { status },
  );
}

export function rateLimited(res: RateResult): NextResponse {
  return jsonError(429, 'rate_limited', `Слишком много запросов. Повторите через ${res.retryAfterSec} c.`, {
    retry_after: res.retryAfterSec,
  });
}

export type AuthResult =
  | { ok: true; user: SessionUser }
  | { ok: false; res: NextResponse };

/**
 * Аутентификация для мутаций: сессия + CSRF + роль + rate limit.
 * GET-обработчики используют requireApiUser(req, { csrf: false }).
 */
export function requireApiUser(
  req: NextRequest,
  opts: { csrf?: boolean; role?: string; bucket?: string; limit?: number; windowMs?: number } = {},
): AuthResult {
  const token = req.cookies.get('st_session')?.value ?? '';
  const user = getSessionByToken(token);
  if (!user) return { ok: false, res: jsonError(401, 'unauthorized', 'Требуется вход') };

  if (opts.csrf !== false && !csrfOk(req)) {
    return { ok: false, res: jsonError(403, 'csrf', 'CSRF-токен не совпадает') };
  }
  if (user.status === 'banned') {
    return { ok: false, res: jsonError(403, 'banned', 'Аккаунт заблокирован') };
  }
  if (user.status === 'frozen') {
    return { ok: false, res: jsonError(403, 'frozen', 'Аккаунт заморожен') };
  }
  if (opts.role && roleLevel(user.role) < roleLevel(opts.role)) {
    return { ok: false, res: jsonError(403, 'forbidden', 'Недостаточно прав') };
  }
  if (opts.bucket && opts.limit) {
    const byUser = limitUser(user.id, opts.bucket, opts.limit, opts.windowMs ?? 60_000);
    if (!byUser.ok) return { ok: false, res: rateLimited(byUser) };
    const ip = reqIp(req);
    if (ip) {
      const byIp = limitIp(ip, opts.bucket, opts.limit * 3, opts.windowMs ?? 60_000);
      if (!byIp.ok) return { ok: false, res: rateLimited(byIp) };
    }
  }
  return { ok: true, user };
}
