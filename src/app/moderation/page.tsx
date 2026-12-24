import Link from 'next/link';
import { requirePageRole } from '@/lib/auth/page-guard';
import { moderationQueue } from '@/lib/moderation';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';

export const dynamic = 'force-dynamic';

export default async function ModerationQueuePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePageRole('moderator', '/moderation');
  const params = await searchParams;
  const status = params.status ?? 'pending';
  const items = moderationQueue(status, 100, 0);

  const FILTERS = [
    ['pending', 'Ожидают'],
    ['in_review', 'В работе'],
    ['approved', 'Одобрены'],
    ['rejected', 'Отклонены'],
    ['all', 'Все'],
  ] as const;

  return (
    <div>
      <div className="flex gap-1 mb-4 flex-wrap">
        {FILTERS.map(([key, label]) => (
          <Link key={key} href={`/moderation?status=${key}`} className={`btn btn-sm ${status === key ? 'btn-primary' : 'btn-ghost'}`}>{label}</Link>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState title="Очередь пуста" description="Новых задач на проверку нет. Отличная работа." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="table-row border-b">
                <th className="th">Задача</th>
                <th className="th">Тайтл</th>
                <th className="th">Язык</th>
                <th className="th">Причина</th>
                <th className="th">Приоритет</th>
                <th className="th">Статус</th>
                <th className="th">Создана</th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id} className="table-row border-b">
                  <td className="td"><Link className="link mono" href={`/moderation/${m.id}`}>{m.job_public_id ?? m.id.slice(0, 8)}</Link></td>
                  <td className="td">{m.title_name ?? '—'}</td>
                  <td className="td">{m.language ? <span className="badge badge-accent">{m.language}</span> : '—'}</td>
                  <td className="td text-muted text-xs">{m.reason_code ?? m.reason}</td>
                  <td className="td mono">{m.priority}</td>
                  <td className="td"><Badge status={m.status} /></td>
                  <td className="td text-muted text-xs">{new Date(Number(m.created_at)).toLocaleString('ru-RU')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
