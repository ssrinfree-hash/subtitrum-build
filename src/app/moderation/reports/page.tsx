import Link from 'next/link';
import { requirePageRole } from '@/lib/auth/page-guard';
import { listReports } from '@/lib/moderation';
import Badge from '@/components/ui/Badge';

export const dynamic = 'force-dynamic';

const REASON_LABEL: Record<string, string> = {
  copyright: 'Авторские права', offensive: 'Оскорбления', spam: 'Спам',
  wrong_language: 'Неверный язык', quality: 'Качество', other: 'Другое',
};

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePageRole('moderator', '/moderation/reports');
  const params = await searchParams;
  const status = params.status ?? 'open';
  const items = listReports(status, 100, 0);

  return (
    <div>
      <div className="flex gap-1 mb-4 flex-wrap">
        {['open', 'in_review', 'resolved', 'rejected', 'all'].map((s) => (
          <Link key={s} href={`/moderation/reports?status=${s}`} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-ghost'}`}>
            {s === 'open' ? 'Открытые' : s === 'in_review' ? 'В работе' : s === 'resolved' ? 'Решённые' : s === 'rejected' ? 'Отклонённые' : 'Все'}
          </Link>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="text-muted text-sm card p-6">Жалоб нет.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="table-row border-b">
                <th className="th">Цель</th>
                <th className="th">Причина</th>
                <th className="th">Комментарий</th>
                <th className="th">Статус</th>
                <th className="th">Создана</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} className="table-row border-b">
                  <td className="td mono text-xs">{r.target_type}:{r.target_id.slice(0, 12)}</td>
                  <td className="td">{REASON_LABEL[r.reason] ?? r.reason}</td>
                  <td className="td text-muted text-xs max-w-xs truncate">{r.comment}</td>
                  <td className="td"><Badge status={r.status} /></td>
                  <td className="td text-muted text-xs">{new Date(Number(r.created_at)).toLocaleString('ru-RU')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint mt-3">SLA: первая реакция на жалобу — 24 часа. Отметка статуса — через API или панель администратора.</p>
    </div>
  );
}
