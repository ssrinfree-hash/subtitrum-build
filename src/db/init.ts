import { randomUUID } from 'node:crypto';
import { getDb, checkIntegrity } from '.';
import { ROLES_SEED, DEFAULT_SETTINGS } from './schema';
import { getEnv, smtpConfigured } from '@/config/env';
import { hashPassword } from '@/lib/password';
import { encryptSecret } from '@/lib/crypto';
import { log } from '@/lib/logger';

/**
 * Первый запуск: миграции уже применены getDb(); здесь сидируются роли,
 * дефолтные настройки, провайдерские ключи из env (шифруются) и первый админ.
 * Демо-пользователей в production не создаём.
 */
export async function initDatabase(): Promise<{ adminCreated: boolean; smtpReady: boolean; integrityOk: boolean }> {
  const db = getDb();
  const env = getEnv();
  const logger = log('init');
  const now = Date.now();

  const integrityOk = checkIntegrity();
  if (!integrityOk) logger.error('integrity_check провален');

  // Роли
  const insRole = db.prepare(
    'INSERT OR IGNORE INTO roles (name, level, description) VALUES (?, ?, ?)',
  );
  for (const r of ROLES_SEED) insRole.run(r.name, r.level, r.description);

  // Настройки по умолчанию
  const insSetting = db.prepare(
    'INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)',
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insSetting.run(k, v, now);
  }
  // Лимиты из env как стартовые значения настроек (админ может их поменять в UI).
  if (db.prepare("SELECT 1 FROM app_settings WHERE key='max_file_bytes'").get() == null) {
    db.prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      'max_file_bytes',
      String(env.UPLOAD_MAX_BYTES),
      now,
    );
    db.prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      'max_duration_seconds',
      String(env.MAX_VIDEO_DURATION_SECONDS),
      now,
    );
  }

  // Провайдерские ключи из env → зашифрованные записи в БД (БД имеет приоритет над env).
  const upsertProvider = db.prepare(`
    INSERT INTO provider_credentials (provider, encrypted_key, key_mask, updated_by, updated_at)
    VALUES (?, ?, ?, 'env-bootstrap', ?)
    ON CONFLICT(provider) DO NOTHING
  `);
  if (env.DEEPGRAM_API_KEY) {
    upsertProvider.run(
      'deepgram',
      encryptSecret(env.DEEPGRAM_API_KEY),
      maskKey(env.DEEPGRAM_API_KEY),
      now,
    );
  }
  if (env.ONLYSQ_OWNER_KEY) {
    upsertProvider.run(
      'onlysq',
      encryptSecret(env.ONLYSQ_OWNER_KEY),
      maskKey(env.ONLYSQ_OWNER_KEY),
      now,
    );
  }

  // Первый администратор
  let adminCreated = false;
  const adminCount = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role IN ('admin','owner')").get() as { c: number };
  if (adminCount.c === 0 && env.ADMIN_EMAIL && env.ADMIN_INITIAL_PASSWORD) {
    if (env.ADMIN_INITIAL_PASSWORD.length < 16) {
      logger.warn('ADMIN_INITIAL_PASSWORD короче 16 символов — админ не создан, задайте надёжный пароль');
    } else {
      const id = randomUUID();
      const username = env.ADMIN_EMAIL.split('@')[0]!.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'admin';
      const passwordHash = await hashPassword(env.ADMIN_INITIAL_PASSWORD);
      db.prepare(`
        INSERT INTO users (id, email, username, password_hash, display_name, role, status,
          must_change_password, email_verified_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'owner', 'active', ?, ?, ?, ?)
      `).run(
        id,
        env.ADMIN_EMAIL.toLowerCase(),
        username,
        passwordHash,
        'Администратор',
        env.ADMIN_FORCE_PASSWORD_CHANGE ? 1 : 0,
        now,
        now,
        now,
      );
      db.prepare('INSERT INTO user_roles (user_id, role, created_at) VALUES (?, ?, ?)').run(id, 'owner', now);
      db.prepare('INSERT INTO profiles (user_id) VALUES (?)').run(id);
      adminCreated = true;
      logger.warn('создан первый администратор, пароль задан через ADMIN_INITIAL_PASSWORD (в логах пароля нет)', {
        email: env.ADMIN_EMAIL,
        force_change: env.ADMIN_FORCE_PASSWORD_CHANGE,
      });
    }
  }

  const smtpReady = smtpConfigured(env);
  if (!smtpReady) {
    logger.warn('SMTP не настроен: email-верификация и сброс пароля по почте отключены, аккаунты активируются сразу');
  }

  return { adminCreated, smtpReady, integrityOk };
}

function maskKey(key: string): string {
  if (key.length <= 10) return '••••••••';
  const head = key.slice(0, Math.min(8, key.length - 4));
  const tail = key.slice(-4);
  return `${head}••••••••${tail}`;
}
