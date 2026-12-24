import { requirePageRole } from '@/lib/auth/page-guard';
import { auditQuery } from '@/lib/audit';
import Pagination from '@/components/ui/Pagination';

export const dynamic = 'force-dynamic';

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ page?: string; action?: string; actor?: string }> }) {
  await requirePageRole('admin', '/admin/audit');
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? '1', 10) || 1);
  const action = params.action ?? '';
  const actor = params.actor ?? '';
  const perPage = 50;
  const { getDb } = await import('@/db');
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_log ${action || actor ? 'WHERE ' + [action ? 'action = ?' : '', actor ? 'actor_id = ?' : ''].filter(Boolean).join(' AND ') : ''}`)
    .get(...(action ? [action] : []), ...(actor ? [actor] : [])) as { c: number }).c;
  const rows = auditQuery({ action: action || undefined, actorId: actor || undefined, limit: perPage, offset: (page - 1) * perPage }) as Array<Record<string, unknown>>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h1 className="font-head text-xl font-bold">Журнал аудита (неизменяемый)</h1>
        <a className="btn btn-secondary btn-sm" href="/api/admin/audit/export?limit=50000" download>Экспорт CSV</a>
      </div>
      <form action="/admin/audit" method="get" className="flex gap-2 mb-4 max-w-xl">
        <input name="action" defaultValue={action} className="field" placeholder="action (например user:ban)" aria-label="Фильтр по действию" />
        <input name="actor" defaultValue={actor} className="field" placeholder="actor_id" aria-label="Фильтр по исполнителю" />
        <button type="submit" className="btn btn-secondary">Фильтр</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b">
              <th className="th">Когда</th>
              <th className="th">Актор</th>
              <th className="th">Действие</th>
              <th className="th">Сущность</th>
              <th className="th">IP (хэш)</th>
              <th className="th">Метаданные</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="table-row border-b">
                <td className="td text-xs text-muted mono">{new Date(Number(r.created_at)).toLocaleString('ru-RU')}</td>
                <td className="td mono text-xs">{String(r.actor_id ?? 'system').slice(0, 8)}</td>
                <td className="td mono text-xs">{String(r.action)}</td>
                <td className="td mono text-xs">{String(r.entity_type)}:{String(r.entity_id ?? '—').slice(0, 10)}</td>
                <td className="td mono text-xs">{String(r.ip_hash ?? '—')}</td>
                <td className="td mono text-xs text-muted max-w-xs truncate">{r.metadata_json ? String(r.metadata_json) : ''}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="td text-muted">Записей нет.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} perPage={perPage} total={total} basePath="/admin/audit" query={{ action, actor }} />
    </div>
  );
}
