import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createReport } from '@/lib/moderation';
import { jsonOk, jsonError, rateLimited, reqIp, requireApiUser } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';

const schema = z.object({
  targetType: z.enum(['subtitle', 'title', 'user']),
  targetId: z.string().min(1).max(100),
  reason: z.enum(['copyright', 'offensive', 'spam', 'wrong_language', 'quality', 'other']),
  comment: z.string().max(2000).default(''),
});

/** POST /api/reports — жалоба (авторизованные пользователи). */
export async function POST(req: NextRequest) {
  const auth = requireApiUser(req, { bucket: 'reports', limit: 5, windowMs: 3600_000 });
  if (!auth.ok) return auth.res;

  const rl = limitIp(reqIp(req), 'reports-ip', 10, 3600_000);
  if (!rl.ok) return rateLimited(rl);

  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте поля формы', parsed.error.issues);

  const id = createReport({
    reporterId: auth.user.id,
    targetType: parsed.data.targetType,
    targetId: parsed.data.targetId,
    reason: parsed.data.reason,
    comment: parsed.data.comment,
  });
  return jsonOk({ report_id: id, message: 'Жалоба принята. Первая реакция — в течение 24 часов.' }, { status: 201 });
}
