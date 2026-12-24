import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';
import Pagination from '@/components/ui/Pagination';
import AdminContentActions from '@/components/admin/AdminContentActions';

export const dynamic = 'force-dynamic';

export default async function AdminContentPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  await requirePageRole('admin', '/admin/content');
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? '1', 10) || 1);
  const status = params.status ?? 'all';
  const perPage = 20;
  const db = getDb();

  const where = status !== 'all' ? 'WHERE a.status = ?' : '';
  const args = status !== 'all' ? [status] : [];
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM subtitle_assets a ${where}`).get(...args) as { c: number }).c;
  const rows = db.prepare(`
    SELECT a.id, a.status, a.language, a.cue_count, a.download_count, a.published_at,
           j.public_id, j.title_name, j.season, j.episode_number, u.display_name, u.username
    FROM subtitle_assets a
    JOIN transcription_jobs j ON j.id = a.job_id
    JOIN users u ON u.id = j.user_id
    ${where} ORDER BY a.created_at DESC LIMIT ? OFFSET ?
  `).all(...args, perPage, (page - 1) * perPage) as Array<Record<string, unknown>>;

  return (
    <div>
      <div className="flex gap-1 mb-4 flex-wrap">
        {['all', 'approved', 'pending_review', 'rejected', 'hidden'].map((s) => (
          <a key={s} href={`/admin/content?status=${s}`} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-ghost'}`}>{s === 'all' ? 'Все' : s}</a>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b">
              <th className="th">Субтитры</th>
              <th className="th">Автор</th>
              <th className="th">Язык</th>
              <th className="th">Реплик</th>
              <th className="th">Скач.</th>
              <th className="th">Статус</th>
              <th className="th">Действия</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="table-row border-b">
                <td className="td">
                  <span className="font-medium">{String(r.title_name ?? '—')}</span>
                  <span className="mono text-xs text-muted block">{String(r.public_id)}{r.season != null && r.episode_number != null ? ` · s${String(r.season).padStart(2, '0')}e${String(r.episode_number).padStart(2, '0')}` : ''}</span>
                </td>
                <td className="td text-sm">{String(r.display_name)}<span className="text-muted text-xs block">@{String(r.username)}</span></td>
                <td className="td"><span className="badge badge-accent">{String(r.language)}</span></td>
                <td className="td mono">{String(r.cue_count ?? '—')}</td>
                <td className="td mono">{String(r.download_count)}</td>
                <td className="td"><Badge status={String(r.status)} /></td>
                <td className="td"><AdminContentActions assetId={String(r.id)} jobId={String(r.public_id)} status={String(r.status)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} perPage={perPage} total={total} basePath="/admin/content" query={{ status }} />
      <p className="hint mt-3">Скрыть/опубликовать/отклонить меняют статус публикации. История модерации — в карточке элемента очереди.</p>
    </div>
  );
}
