import Link from 'next/link';
import { requirePageUser } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';
import Pagination from '@/components/ui/Pagination';
import EmptyState from '@/components/ui/EmptyState';

export const dynamic = 'force-dynamic';

export default async function MyUploadsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requirePageUser('/dashboard/uploads');
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? '1', 10) || 1);
  const perPage = 20;
  const db = getDb();

  const total = (db.prepare('SELECT COUNT(*) AS c FROM transcription_jobs WHERE user_id = ?').get(user.id) as { c: number }).c;
  const jobs = db.prepare(`SELECT public_id, title_name, original_filename, status, stage_text, progress, language_detected,
    duration_seconds, error_code, created_at FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(user.id, perPage, (page - 1) * perPage) as Array<Record<string, unknown>>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-head text-2xl font-bold">Мои загрузки</h1>
        <Link href="/dashboard/uploads/new" className="btn btn-primary btn-sm">+ Новая</Link>
      </div>

      {jobs.length === 0 ? (
        <EmptyState title="Пока ничего не загружено" description="Первая задача появится здесь сразу после отправки файла или ссылки." actionHref="/dashboard/uploads/new" actionLabel="Загрузить видео" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="table-row border-b">
                <th className="th">Задача</th>
                <th className="th">Статус</th>
                <th className="th">Язык</th>
                <th className="th">Длительность</th>
                <th className="th">Создана</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={String(j.public_id)} className="table-row border-b">
                  <td className="td">
                    <Link className="link" href={`/dashboard/uploads/${j.public_id}`}>{String(j.title_name ?? j.original_filename ?? j.public_id)}</Link>
                    {j.error_code ? <span className="mono text-xs text-danger ml-2">{String(j.error_code)}</span> : null}
                  </td>
                  <td className="td"><Badge status={String(j.status)} /></td>
                  <td className="td">{j.language_detected ? <span className="badge badge-accent">{String(j.language_detected)}</span> : '—'}</td>
                  <td className="td mono text-xs">{j.duration_seconds ? `${Math.floor(Number(j.duration_seconds) / 60)} мин` : '—'}</td>
                  <td className="td text-muted text-xs">{new Date(Number(j.created_at)).toLocaleString('ru-RU')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} perPage={perPage} total={total} basePath="/dashboard/uploads" />
    </div>
  );
}
