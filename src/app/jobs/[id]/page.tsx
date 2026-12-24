import Link from 'next/link';
import { getSessionUser, roleLevel } from '@/lib/auth/session';
import { getJobByPublicId } from '@/lib/jobs/queue';
import Badge from '@/components/ui/Badge';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Статус задачи', robots: { index: false } };

/**
 * Публичная страница статуса задачи /jobs/[id] (ТЗ §8).
 * Владелец видит полный прогресс; гость — только факт и статус (для режима «по ссылке»).
 */
export default async function JobPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = getJobByPublicId(id);
  if (!job) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="mono text-4xl text-accent mb-3">404</p>
        <p className="text-muted mb-6">Задача не найдена или удалена.</p>
        <Link href="/" className="btn btn-primary">На главную</Link>
      </div>
    );
  }
  const user = await getSessionUser();
  const isOwner = user && user.id === job.user_id;
  const isStaff = user && roleLevel(user.role) >= 30;

  if (!isOwner && !isStaff) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="font-head text-xl font-bold mb-2">Задача {job.public_id}</h1>
        <Badge status={job.status} />
        <p className="text-muted text-sm mt-4">
          Детали доступны только автору задачи. Если это ваша задача —{' '}
          <Link className="link" href={`/login?next=/jobs/${job.public_id}`}>войдите</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="font-head text-xl font-bold mb-3">Задача {job.public_id}</h1>
      <div className="card p-6 text-center">
        <Badge status={job.status} />
        <p className="text-muted text-sm mt-3">{job.stage_text} · {job.progress}%</p>
        <Link href={`/dashboard/uploads/${job.public_id}`} className="btn btn-primary mt-5">Открыть в кабинете</Link>
      </div>
    </div>
  );
}
