import { NextRequest } from 'next/server';
import { getDb, checkIntegrity } from '@/db';
import { workerStarted } from '@/lib/jobs/worker';
import { queuedJobCount, activeJobCount } from '@/lib/jobs/queue';

/** GET /api/health — healthcheck: db, worker, disk, memory, очередь (ТЗ §18). */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const mem = process.memoryUsage();
  let dbOk = false;
  let integrityOk = false;
  let queue = { queued: 0, active: 0 };
  try {
    const db = getDb();
    db.prepare('SELECT 1').get();
    dbOk = true;
    integrityOk = checkIntegrity();
    queue = { queued: queuedJobCount(), active: activeJobCount() };
  } catch { /* db down */ }

  let diskOk = true;
  let diskFreeMb = -1;
  try {
    const { statfs } = await import('node:fs/promises');
    const s = await statfs('/tmp');
    diskFreeMb = Math.round((Number(s.bavail) * Number(s.bsize)) / 1048576);
    diskOk = diskFreeMb > 500;
  } catch { diskOk = false; }

  const healthy = dbOk && integrityOk && diskOk && mem.rss < 480 * 1024 * 1024;

  return Response.json({
    ok: healthy,
    db: dbOk,
    integrity: integrityOk,
    worker: workerStarted() ? 'running' : 'stopped',
    queue,
    memory: { rss_mb: Math.round(mem.rss / 1048576), heap_mb: Math.round(mem.heapUsed / 1048576) },
    disk_free_mb: diskFreeMb,
    uptime_s: Math.round(process.uptime()),
  }, { status: healthy ? 200 : 503 });
}
