import { NextRequest } from 'next/server';
import { z } from 'zod';
import { applyModerationAction, type ModerationAction } from '@/lib/moderation';
import { jsonOk, jsonError, requireApiUser } from '@/lib/auth/guard';

const schema = z.object({
  action: z.enum(['approve', 'reject', 'hide', 'request_changes', 'ban_author', 'note']),
  reason: z.string().max(500).default(''),
  notes: z.string().max(2000).default(''),
});

/** POST /api/moderation/[id] — действие модератора по элементу очереди. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(req, { role: 'moderator', bucket: 'moderation', limit: 60, windowMs: 60_000 });
  if (!auth.ok) return auth.res;

  const { id } = await ctx.params;
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(400, 'bad_json', 'Некорректный JSON'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, 'validation', 'Проверьте параметры');

  const result = applyModerationAction(
    req, auth.user.id, auth.user.role, id,
    parsed.data.action as ModerationAction,
    parsed.data.reason, parsed.data.notes,
  );
  if (result.error) return jsonError(400, 'action_failed', result.error);
  return jsonOk({ message: 'Действие выполнено' });
}
