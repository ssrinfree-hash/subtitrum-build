import { getDb } from '@/db';
import { decryptSecret } from '@/lib/crypto';
import { getEnv } from '@/config/env';

/**
 * Провайдерские ключи: БД (админка, зашифрованные AES-256-GCM) имеет приоритет над env.
 * Ключи НИКОГДА не попадают в клиентский бандл, логи и ошибки — только в серверные вызовы.
 */

export interface ProviderCredential {
  provider: string;
  key: string;
  mask: string | null;
  updatedAt: number | null;
  lastTestAt: number | null;
  lastTestOk: number | null;
  lastTestMessage: string | null;
  source: 'db' | 'env' | 'none';
}

export function getDeepgramCredential(): ProviderCredential {
  const db = getDb();
  const row = db.prepare('SELECT * FROM provider_credentials WHERE provider = ?').get('deepgram') as
    | { encrypted_key: string; key_mask: string; updated_at: number; last_test_at: number | null; last_test_ok: number | null; last_test_message: string | null }
    | undefined;
  const env = getEnv();
  if (row) {
    try {
      return {
        provider: 'deepgram',
        key: decryptSecret(row.encrypted_key),
        mask: row.key_mask,
        updatedAt: row.updated_at,
        lastTestAt: row.last_test_at,
        lastTestOk: row.last_test_ok,
        lastTestMessage: row.last_test_message,
        source: 'db',
      };
    } catch {
      // битый шифротекст (например, сменили APP_ENCRYPTION_KEY) — падаем на env
    }
  }
  return {
    provider: 'deepgram',
    key: env.DEEPGRAM_API_KEY,
    mask: env.DEEPGRAM_API_KEY ? maskOf(env.DEEPGRAM_API_KEY) : null,
    updatedAt: null,
    lastTestAt: null,
    lastTestOk: null,
    lastTestMessage: null,
    source: env.DEEPGRAM_API_KEY ? 'env' : 'none',
  };
}

export function getOnlysqCredential(): ProviderCredential {
  const db = getDb();
  const row = db.prepare('SELECT * FROM provider_credentials WHERE provider = ?').get('onlysq') as
    | { encrypted_key: string; key_mask: string; updated_at: number; last_test_at: number | null; last_test_ok: number | null; last_test_message: string | null }
    | undefined;
  const env = getEnv();
  if (row) {
    try {
      return {
        provider: 'onlysq',
        key: decryptSecret(row.encrypted_key),
        mask: row.key_mask,
        updatedAt: row.updated_at,
        lastTestAt: row.last_test_at,
        lastTestOk: row.last_test_ok,
        lastTestMessage: row.last_test_message,
        source: 'db',
      };
    } catch {
      /* как выше */
    }
  }
  return {
    provider: 'onlysq',
    key: env.ONLYSQ_OWNER_KEY,
    mask: env.ONLYSQ_OWNER_KEY ? maskOf(env.ONLYSQ_OWNER_KEY) : null,
    updatedAt: null,
    lastTestAt: null,
    lastTestOk: null,
    lastTestMessage: null,
    source: env.ONLYSQ_OWNER_KEY ? 'env' : 'none',
  };
}

export function maskOf(key: string): string {
  if (key.length <= 10) return '••••••••';
  return `${key.slice(0, 8)}••••••••${key.slice(-4)}`;
}
