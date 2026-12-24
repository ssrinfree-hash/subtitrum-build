import Link from 'next/link';
import { requirePageUser } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import { userJobCountToday, userActiveJobs, queuedJobCount } from '@/lib/jobs/queue';
import { getSettingInt } from '@/lib/settings';
import Badge from '@/components/ui/Badge';
import EmptyState from '@/components/ui/EmptyState';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await requirePageUser('/dashboard');
  const db = getDb();

  const jobs = db.prepare(`SELECT public_id, title_name, status, stage_text, progress, language_detected, created_at, finished_at
    FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 8`).all(user.id) as Array<Record<string, unknown>>;
  const total = (db.prepare('SELECT COUNT(*) AS c FROM transcription_jobs WHERE user_id = ?').get(user.id) as { c: number }).c;
  const published = (db.prepare(`SELECT COUNT(*) AS c FROM subtitle_assets a JOIN transcription_jobs j ON j.id = a.job_id WHERE j.user_id = ? AND a.status = 'approved'`).get(user.id) as { c: number }).c;
  const unread = (db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL').get(user.id) as { c: number }).c;

  const daily = getSettingInt('daily_job_limit', 10);
  const usedToday = userJobCountToday(user.id);
  const active = userActiveJobs(user.id);
  const queueLen = queuedJobCount();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="font-head text-2xl font-bold">Обзор</h1>
        <Link href="/dashboard/uploads/new" className="btn btn-primary">Новая задача</Link>
      </div>

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mb-6">
        <div className="card p-4"><p className="text-muted text-xs">Задач всего</p><p className="font-head text-2xl font-bold mt-1">{total}</p></div>
        <div className="card p-4"><p className="text-muted text-xs">Опубликовано</p><p className="font-head text-2xl font-bold mt-1 text-ok">{published}</p></div>
        <div className="card p-4"><p className="text-muted text-xs">Задач сегодня</p><p className="font-head text-2xl font-bold mt-1">{usedToday}<span className="text-muted text-sm font-normal">/{daily}</span></p></div>
        <div className="card p-4"><p className="text-muted text-xs">В обработке</p><p className="font-head text-2xl font-bold mt-1">{active}</p></div>
      </div>

      {unread > 0 ? (
        <div className="card p-4 mb-6 flex items-center justify-between">
          <p className="text-sm">Непрочитанных уведомлений: <strong>{unread}</strong></p>
          <Link href="/dashboard/notifications" className="btn btn-secondary btn-sm">Открыть</Link>
        </div>
      ) : null}

      {queueLen > 0 ? (
        <p className="hint mb-4">Общая очередь сервиса: {queueLen} задач в ожидании. Это нормально для длинных файлов.</p>
      ) : null}

      <h2 className="font-head text-lg font-semibold mb-3">Последние задачи</h2>
      {jobs.length === 0 ? (
        <EmptyState
          title="Задач ещё нет"
          description="Загрузите первый файл или вставьте ссылку — субтитры появятся здесь после обработки."
          actionHref="/dashboard/uploads/new"
          actionLabel="Создать первую задачу"
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="table-row border-b">
                <th className="th">Задача</th>
                <th className="th">Статус</th>
                <th className="th">Язык</th>
                <th className="th">Создана</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={String(j.public_id)} className="table-row border-b">
                  <td className="td">
                    <Link className="link" href={`/dashboard/uploads/${j.public_id}`}>
                      {String(j.title_name ?? j.public_id)}
                    </Link>
                    <span className="mono text-xs text-muted ml-2">{String(j.public_id)}</span>
                  </td>
                  <td className="td"><Badge status={String(j.status)} /></td>
                  <td className="td">{j.language_detected ? <span className="badge badge-accent">{String(j.language_detected)}</span> : '—'}</td>
                  <td className="td text-muted text-xs">{new Date(Number(j.created_at)).toLocaleString('ru-RU')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
