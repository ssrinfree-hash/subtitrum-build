import { NextRequest } from 'next/server';
import { getJobByPublicId } from '@/lib/jobs/queue';
import { getSessionByToken, roleLevel } from '@/lib/auth/session';
import { reqIp } from '@/lib/auth/guard';
import { limitIp } from '@/lib/auth/rate-limit';

/**
 * GET /api/jobs/[id]/stream — SSE-поток статуса задачи (ТЗ §10: SSE или короткий polling).
 * Fallback на polling: клиент при ошибке SSE переходит на /api/jobs/[id].
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const rl = limitIp(reqIp(req), 'sse', 20, 60_000);
  if (!rl.ok) return new Response('Too many streams', { status: 429 });

  const { id } = await ctx.params;
  const job = getJobByPublicId(id);
  if (!job) return new Response('Not found', { status: 404 });

  const token = req.cookies.get('st_session')?.value ?? '';
  const user = getSessionByToken(token);
  const isOwner = user && user.id === job.user_id;
  const isStaff = user && roleLevel(user.role) >= 30;
  if (!isOwner && !isStaff) {
    return new Response('Forbidden', { status: 403 });
  }

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const tick = () => {
        const j = getJobByPublicId(id);
        if (!j) {
          send({ done: true, status: 'deleted' });
          cleanup();
          return;
        }
        send({
          status: j.status,
          stage: j.stage_text,
          progress: j.progress,
          error_code: j.error_code,
          error_message: j.error_message,
          language_detected: j.language_detected,
          finished_at: j.finished_at,
        });
        const terminal = ['published', 'failed', 'canceled', 'pending_review'].includes(j.status);
        if (terminal) {
          send({ done: true });
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        try { controller.close(); } catch { /* уже закрыт */ }
      };

      const timer = setInterval(tick, 2000);
      tick();
      req.signal.addEventListener('abort', cleanup);
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
