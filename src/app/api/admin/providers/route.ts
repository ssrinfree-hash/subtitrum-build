import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { encryptSecret } from '@/lib/crypto';
import { maskOf } from '@/lib/providers';
import { testConnection as testDeepgram } from '@/lib/deepgram';
import { testConnection as testOnlysq } from '@/lib/storage/onlysq';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';

const setSchema = z.object({
  provider: z.enum(['deepgram', 'onlysq']),
  key: z.string().min(10).max(300),
});

const testSchema = z.object({ provider: z.enum(['deepgram', 'onlysq']) });

/**
 * Провайдерские ключи (только admin, ТЗ §14):
 *  - ключ шифруется AES-256-GCM и хранится в provider_credentials;
 *  - после сохранения полный ключ не показывается никогда (только маска);
 *  - «Проверить подключение» делает безопасный тестовый запрос;
 *  - смена ключа действует сразу, без рестарта (клиенты читают БД на каждый вызов).
 */
export async function GET(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', csrf: false });
  if (!auth.ok) return auth.res;
  const db = getDb();
  const rows = db.prepare('SELECT provider, key_mask, updated_by, updated_at, last_test_at, last_test_ok, last_test_message FROM provider_credentials').all() as Array<Record<string, unknown>>;
  return jsonOk({ credentials: rows });
}

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-providers', limit: 20, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = setSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const db = getDb();
  const now = Date.now();
  db.prepare(`
    INSERT INTO provider_credentials (provider, encrypted_key, key_mask, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(provider) DO UPDATE SET
      encrypted_key = excluded.encrypted_key, key_mask = excluded.key_mask,
      updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `).run(parsed.data.provider, encryptSecret(parsed.data.key), maskOf(parsed.data.key), auth.user.id, now);

  writeAudit(req, auth.user.id, `provider:set_key:${parsed.data.provider}`, 'provider_credentials', parsed.data.provider, {});
  return jsonOk({ message: 'Ключ сохранён (зашифрован). Маска: ' + maskOf(parsed.data.key) });
}

export async function PUT(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-providers', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = testSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const result = parsed.data.provider === 'deepgram' ? await testDeepgram() : await testOnlysq();
  const db = getDb();
  db.prepare('UPDATE provider_credentials SET last_test_at = ?, last_test_ok = ?, last_test_message = ? WHERE provider = ?')
    .run(Date.now(), result.ok ? 1 : 0, result.message.slice(0, 300), parsed.data.provider);
  writeAudit(req, auth.user.id, `provider:test:${parsed.data.provider}`, 'provider_credentials', parsed.data.provider, { ok: result.ok });
  return jsonOk({ ok: result.ok, message: result.message });
}
