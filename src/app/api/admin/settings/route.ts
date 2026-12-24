import { NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';
import { setSetting, allSettings } from '@/lib/settings';
import { writeAudit } from '@/lib/audit';

const ALLOWED_KEYS = new Set([
  'registration_open', 'require_email_verification', 'premoderation', 'maintenance_mode',
  'banner_text', 'banner_level', 'daily_job_limit', 'concurrent_job_limit', 'upload_interval_seconds',
  'public_api_enabled', 'admin_2fa_required', 'seo_title', 'seo_description', 'rules_text',
]);

const schema = z.object({ settings: z.record(z.string(), z.string().max(10000)) });

export async function GET(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', csrf: false });
  if (!auth.ok) return auth.res;
  return jsonOk({ settings: allSettings() });
}

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { role: 'admin', bucket: 'admin-settings', limit: 30, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  for (const [key, value] of Object.entries(parsed.data.settings)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    setSetting(key, String(value), auth.user.id);
  }
  writeAudit(req, auth.user.id, 'settings:update', 'app_settings', null, { keys: Object.keys(parsed.data.settings) });
  return jsonOk({ message: 'Настройки сохранены', settings: allSettings() });
}
