/**
 * Точка инициализации сервера (Next.js instrumentation, nodejs runtime):
 * валидация env, миграции + сиды + первый админ, старт воркера и обслуживания.
 * В dev-режиме register может вызываться несколько раз — защищаемся глобальным флагом.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const g = globalThis as unknown as { __subtitrum_init?: boolean };
  if (g.__subtitrum_init) return;
  g.__subtitrum_init = true;

  const { assertEnv } = await import('@/config/env');
  assertEnv();

  const { initDatabase } = await import('@/db/init');
  const result = await initDatabase();

  const { log } = await import('@/lib/logger');
  const logger = log('boot');
  logger.info('database initialized', {
    admin_created: result.adminCreated,
    smtp_ready: result.smtpReady,
    integrity_ok: result.integrityOk,
  });

  const { startWorker } = await import('@/lib/jobs/worker');
  startWorker();

  const { startMaintenance } = await import('@/lib/maintenance');
  startMaintenance();
}
