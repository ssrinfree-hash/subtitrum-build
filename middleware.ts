import { NextRequest, NextResponse } from 'next/server';

/**
 * Middleware: CSP с nonce (Next автоматически подставляет nonce в свои скрипты),
 * дешёвый гейт на приватные зоны по наличию cookie (реальная проверка сессии — в layout),
 * запрет индексации приватных зон.
 *
 * На edge-рантайме БД недоступна, поэтому здесь только cookie-присутствие.
 */
const PROTECTED = ['/dashboard', '/moderation', '/admin'];

export function middleware(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = [
    `default-src 'self'`,
    // strict-dynamic + nonce: сторонних скриптов нет, host-скрипты получают nonce автоматически.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `font-src 'self' data:`,
    `connect-src 'self'`,
    `media-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');

  const { pathname, search } = req.nextUrl;
  const hasCookie = req.cookies.has('st_session');

  if (PROTECTED.some((p) => pathname === p || pathname.startsWith(p + '/')) && !hasCookie) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('x-nonce', nonce);
  return res;
}

export const config = {
  matcher: [
    // Всё кроме статики и внутренних файлов Next.
    {
      source: '/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)',
      missing: [{ type: 'header', key: 'next-action' }],
    },
  ],
};
