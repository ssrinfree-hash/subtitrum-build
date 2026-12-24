import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

/** Живые логи: последние события задач и системный журнал глазами админа. */
export default async function AdminLogsPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  await requirePageRole('admin', '/admin/logs');
  const params = await searchParams;
  const db = getDb();

  const jobsFilter = params.job;
  const events = jobsFilter
    ? db.prepare(`SELECT e.*, j.public_id FROM job_events e JOIN transcription_jobs j ON j.id = e.job_id WHERE j.public_id = ? ORDER BY e.id DESC LIMIT 100`).all(jobsFilter) as Array<Record<string, unknown>>
    : db.prepare(`SELECT e.*, j.public_id FROM job_events e JOIN transcription_jobs j ON j.id = e.job_id ORDER BY e.id DESC LIMIT 100`).all() as Array<Record<string, unknown>>;

  const health = await fetch('/api/health', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <h1 className="font-head text-xl font-bold mb-2">Состояние</h1>
        <pre className="mono text-xs overflow-x-auto" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(health, null, 1)}</pre>
      </div>
      <div className="card p-6">
        <form action="/admin/logs" method="get" className="flex gap-2 mb-3">
          <input name="job" defaultValue={jobsFilter ?? ''} className="field max-w-xs mono" placeholder="public_id задачи" aria-label="Фильтр по задаче" />
          <button type="submit" className="btn btn-secondary btn-sm">Фильтр</button>
          {jobsFilter ? <Link className="btn btn-ghost btn-sm" href="/admin/logs">Сбросить</Link> : null}
        </form>
        <ul className="text-sm space-y-1 mono max-h-[480px] overflow-y-auto">
          {events.map((e) => (
            <li key={String(e.id)}>
              <span className="text-muted">{new Date(Number(e.created_at)).toLocaleTimeString('ru-RU')}</span>{' '}
              <span className="text-accent">{String(e.public_id)}</span>{' '}
              <span>{String(e.stage)}/{String(e.status)}</span>{' '}
              <span className="text-muted">{e.message ? String(e.message) : ''}</span>
            </li>
          ))}
          {events.length === 0 && <li className="text-muted">Событий нет.</li>}
        </ul>
      </div>
      <p className="hint">Полные JSON-логи приложения — в stdout процесса (pm2/journald). Секреты в логах маскируются автоматически.</p>
    </div>
  );
}
