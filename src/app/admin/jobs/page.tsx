import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';
import Pagination from '@/components/ui/Pagination';
import AdminJobActions from '@/components/admin/AdminJobActions';

export const dynamic = 'force-dynamic';

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; q?: string }> }) {
  await requirePageRole('admin', '/admin/jobs');
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? '1', 10) || 1);
  const status = params.status ?? 'all';
  const q = (params.q ?? '').slice(0, 60);
  const perPage = 20;
  const db = getDb();

  const where: string[] = [];
  const args: string[] = [];
  if (status !== 'all') { where.push('j.status = ?'); args.push(status); }
  if (q) { where.push('(j.public_id LIKE ? OR u.email LIKE ? OR j.title_name LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM transcription_jobs j JOIN users u ON u.id = j.user_id ${whereSql}`).get(...args) as { c: number }).c;
  const rows = db.prepare(`
    SELECT j.public_id, j.status, j.stage_text, j.progress, j.language_detected, j.provider_request_id,
           j.error_code, j.error_message, j.attempts, j.created_at, j.finished_at, j.duration_seconds,
           u.email, u.display_name
    FROM transcription_jobs j JOIN users u ON u.id = j.user_id
    ${whereSql} ORDER BY j.created_at DESC LIMIT ? OFFSET ?
  `).all(...args, perPage, (page - 1) * perPage) as Array<Record<string, unknown>>;

  return (
    <div>
      <div className="flex gap-2 flex-wrap mb-4">
        <form action="/admin/jobs" method="get" className="flex gap-2 flex-1 max-w-sm">
          <input type="hidden" name="status" value={status} />
          <input type="search" name="q" defaultValue={q} className="field" placeholder="public_id, email…" aria-label="Поиск задачи" />
          <button type="submit" className="btn btn-secondary">Найти</button>
        </form>
        <form action="/admin/jobs" method="get" className="flex gap-2">
          <select name="status" defaultValue={status} className="field" aria-label="Статус">
            {['all', 'queued', 'downloading', 'extracting', 'uploading', 'recognizing', 'assembling', 'pending_review', 'published', 'failed', 'canceled'].map((s) => (
              <option key={s} value={s}>{s === 'all' ? 'все статусы' : s}</option>
            ))}
          </select>
          <button type="submit" className="btn btn-secondary">Фильтр</button>
        </form>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b">
              <th className="th">Задача</th>
              <th className="th">Пользователь</th>
              <th className="th">Статус</th>
              <th className="th">Попытки</th>
              <th className="th">Время</th>
              <th className="th">Действия</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((j) => (
              <tr key={String(j.public_id)} className="table-row border-b">
                <td className="td">
                  <span className="mono text-xs">{String(j.public_id)}</span>
                  {j.error_code ? <span className="mono text-xs text-danger block">{String(j.error_code)}: {String(j.error_message ?? '').slice(0, 60)}</span> : null}
                  {j.provider_request_id ? <span className="mono text-xs text-muted block">req: {String(j.provider_request_id).slice(0, 14)}…</span> : null}
                </td>
                <td className="td text-xs">{String(j.display_name)}<span className="text-muted block">{String(j.email)}</span></td>
                <td className="td"><Badge status={String(j.status)} /></td>
                <td className="td mono">{String(j.attempts)}</td>
                <td className="td text-xs text-muted">
                  {j.finished_at && j.created_at ? `${Math.round((Number(j.finished_at) - Number(j.created_at)) / 1000)} с` : j.duration_seconds ? `аудио ${Math.round(Number(j.duration_seconds) / 60)} мин` : '—'}
                </td>
                <td className="td"><AdminJobActions jobId={String(j.public_id)} status={String(j.status)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} perPage={perPage} total={total} basePath="/admin/jobs" query={{ status, q }} />
    </div>
  );
}
