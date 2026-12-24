import { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';

/** Экспорт данных пользователя (GDPR-стиль, ТЗ §7/§17). */
export async function GET(req: NextRequest) {
  const auth = requireApiUser(req, { csrf: false, bucket: 'export', limit: 3, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;
  const db = getDb();

  const user = db.prepare('SELECT id, email, username, display_name, role, status, created_at, last_login_at FROM users WHERE id = ?')
    .get(auth.user.id) as Record<string, unknown> | undefined;
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(auth.user.id) as Record<string, unknown> | undefined;
  const jobs = db.prepare(`SELECT id, public_id, title_name, season, episode_number, language_requested, language_detected,
      status, duration_seconds, created_at, finished_at FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1000`)
    .all(auth.user.id) as Array<Record<string, unknown>>;
  const reports = db.prepare('SELECT id, target_type, target_id, reason, status, created_at FROM reports WHERE reporter_id = ?')
    .all(auth.user.id) as Array<Record<string, unknown>>;
  const sessions = db.prepare('SELECT id, created_at, expires_at FROM sessions WHERE user_id = ?')
    .all(auth.user.id) as Array<Record<string, unknown>>;

  return jsonOk({ exported_at: new Date().toISOString(), user, profile, jobs, reports, sessions });
}
