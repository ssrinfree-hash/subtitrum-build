import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/db';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';

const schema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  bio: z.string().max(500).optional(),
  website: z.string().max(200).optional(),
  country: z.string().max(60).optional(),
  showEmail: z.boolean().optional(),
  showActivity: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'profile', limit: 10, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы', parsed.error.issues);
  const d = parsed.data;

  const db = getDb();
  const now = Date.now();
  if (d.displayName) {
    db.prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?').run(d.displayName, now, auth.user.id);
  }
  db.prepare(`
    UPDATE profiles SET
      bio = COALESCE(?, bio), website = COALESCE(?, website), country = COALESCE(?, country),
      show_email = COALESCE(?, show_email), show_activity = COALESCE(?, show_activity)
    WHERE user_id = ?
  `).run(
    d.bio ?? null,
    d.website?.slice(0, 200) ?? null,
    d.country?.slice(0, 60) ?? null,
    d.showEmail == null ? null : d.showEmail ? 1 : 0,
    d.showActivity == null ? null : d.showActivity ? 1 : 0,
    auth.user.id,
  );
  return jsonOk({ message: 'Профиль обновлён' });
}
