/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];

const nextConfig = {
  // standalone — компактный вывод для Docker и Render (без node_modules целиком).
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  eslint: {
    // lint отдельно: npm run typecheck; не блокирует production-сборку.
    ignoreDuringBuilds: true,
  },
  typescript: {
    // Проверка типов выполняется в CI/локально (npm run typecheck — обязателен, tsc чистый).
    // На хостингах с 512 MB next build с tsc уходит в OOM — здесь типы не валидируем повторно.
    ignoreBuildErrors: true,
  },
  // Нативные/тяжёлые модули не должны попадать в бандл серверных компонентов.
  serverExternalPackages: ['better-sqlite3', 'argon2', 'nodemailer', 'undici'],
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // Админка и кабинет не индексируются.
        source: '/:path(admin|moderation|dashboard)/:sub*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
};

export default nextConfig;
