import { z } from 'zod';

/**
 * Конфигурация окружения. Валидируется один раз при первом обращении.
 * Обязательные секреты (APP_ENCRYPTION_KEY, SESSION_SECRET) — жёсткая проверка
 * с понятной инструкцией по генерации.
 */
const bool = (def = false) =>
  z
    .string()
    .optional()
    .transform((v) => (v == null || v === '' ? def : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const schema = z.object({
  APP_URL: z.string().default('http://localhost:3000'),
  APP_NAME: z.string().default('Субтитрум'),
  APP_ENCRYPTION_KEY: z.string().default(''),
  SESSION_SECRET: z.string().default(''),
  DATABASE_URL: z.string().default('./data/subtitrum.db'),

  DEEPGRAM_API_KEY: z.string().default(''),
  DEEPGRAM_MODEL: z.string().default('nova-3'),
  DEEPGRAM_BASE_URL: z.string().default('https://api.deepgram.com'),
  DEEPGRAM_CALLBACK_SECRET: z.string().default(''),
  DEEPGRAM_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(10),

  ONLYSQ_CLOUD_BASE_URL: z.string().default('https://cloud.onlysq.me'),
  ONLYSQ_OWNER_KEY: z.string().default(''),
  ONLYSQ_UPLOAD_PATH: z.string().default('/upload'),
  ONLYSQ_DOWNLOAD_MODE: z.string().default('dl'),

  ADMIN_EMAIL: z.string().default(''),
  ADMIN_INITIAL_PASSWORD: z.string().default(''),
  ADMIN_FORCE_PASSWORD_CHANGE: bool(true),

  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  MAIL_FROM: z.string().default(''),

  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(2147483648),
  MAX_VIDEO_DURATION_SECONDS: z.coerce.number().int().positive().default(14400),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
  FFMPEG_THREADS: z.coerce.number().int().min(1).max(8).default(1),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Печатаем понятную ошибку и падаем — неверный конфиг не должен молча стартовать.
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Некорректные переменные окружения: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Жёсткая проверка секретов для production-запуска. Вызывается из instrumentation. */
export function assertEnv(): void {
  const env = getEnv();
  if (!env.APP_ENCRYPTION_KEY) {
    throw new Error(
      'APP_ENCRYPTION_KEY не задан. Сгенерируйте: openssl rand -base64 32 — и укажите его в .env',
    );
  }
  const keyBuf = Buffer.from(env.APP_ENCRYPTION_KEY, 'base64');
  if (keyBuf.length !== 32) {
    throw new Error('APP_ENCRYPTION_KEY должен быть 32 байта в Base64 (openssl rand -base64 32)');
  }
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24) {
    throw new Error('SESSION_SECRET не задан или слишком короткий. Сгенерируйте: openssl rand -hex 32');
  }
}

export function smtpConfigured(env: Env = getEnv()): boolean {
  return Boolean(env.SMTP_HOST && env.MAIL_FROM);
}

export function appUrl(): string {
  return getEnv().APP_URL.replace(/\/+$/, '');
}
