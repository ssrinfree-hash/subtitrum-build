import Link from 'next/link';
import { requirePageUser } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';

export const dynamic = 'force-dynamic';

export default async function MySubtitlesPage() {
  const user = await requirePageUser('/dashboard/subtitles');
  const db = getDb();
  const rows = db.prepare(`
    SELECT a.id, a.language, a.cue_count, a.status, a.download_count, a.published_at,
           j.public_id, j.title_name, j.season, j.episode_number
    FROM subtitle_assets a JOIN transcription_jobs j ON j.id = a.job_id
    WHERE j.user_id = ? ORDER BY a.created_at DESC LIMIT 100
  `).all(user.id) as Array<Record<string, unknown>>;

  return (
    <div>
      <h1 className="font-head text-2xl font-bold mb-6">Мои субтитры</h1>
      {rows.length === 0 ? (
        <EmptyState title="Субтитров пока нет" description="Завершите первую задачу — готовые субтитры появятся здесь со статусом публикации." actionHref="/dashboard/uploads/new" actionLabel="Создать задачу" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="table-row border-b">
                <th className="th">Тайтл</th>
                <th className="th">Язык</th>
                <th className="th">Реплик</th>
                <th className="th">Статус</th>
                <th className="th">Скачиваний</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.id)} className="table-row border-b">
                  <td className="td">
                    <Link className="link" href={`/dashboard/uploads/${r.public_id}`}>{String(r.title_name ?? r.public_id)}</Link>
                    {r.season != null && r.episode_number != null ? <span className="mono text-xs text-muted ml-2">s{String(r.season).padStart(2, '0')}e{String(r.episode_number).padStart(2, '0')}</span> : null}
                  </td>
                  <td className="td"><span className="badge badge-accent">{String(r.language)}</span></td>
                  <td className="td mono">{String(r.cue_count ?? '—')}</td>
                  <td className="td"><Badge status={String(r.status)} /></td>
                  <td className="td mono">{String(r.download_count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
