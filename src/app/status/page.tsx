import { getDb, checkIntegrity } from '@/db';
import { workerStarted } from '@/lib/jobs/worker';
import { queuedJobCount, activeJobCount } from '@/lib/jobs/queue';
import type { Metadata } from 'next';

export const revalidate = 15;

export const metadata: Metadata = { title: 'Статус сервиса', description: 'Текущее состояние Субтитрума: база, воркер, очередь, память.' };

export default async function StatusPage() {
  let dbOk = false;
  let integrity = false;
  let queue = { queued: 0, active: 0 };
  let rssMb = 0;
  try {
    const db = getDb();
    db.prepare('SELECT 1').get();
    dbOk = true;
    integrity = checkIntegrity();
    queue = { queued: queuedJobCount(), active: activeJobCount() };
    rssMb = Math.round(process.memoryUsage().rss / 1048576);
  } catch { /* показываем красный статус */ }

  const worker = workerStarted();
  const overall = dbOk && worker;

  const rows = [
    { label: 'Сервис', ok: overall, value: overall ? 'работает' : 'проблемы' },
    { label: 'База данных', ok: dbOk, value: dbOk ? 'доступна' : 'недоступна' },
    { label: 'Целостность БД', ok: integrity, value: integrity ? 'ok' : 'проверка не пройдена' },
    { label: 'Воркер обработки', ok: worker, value: worker ? 'работает' : 'остановлен' },
    { label: 'Очередь', ok: true, value: `${queue.queued} в ожидании, ${queue.active} в работе` },
    { label: 'Память процесса', ok: rssMb < 480, value: `${rssMb} MB` },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-head text-3xl font-bold mb-3">Статус сервиса</h1>
      <p className="text-muted mb-8">Живые показатели без чувствительных деталей. Обновляется при загрузке страницы.</p>
      <div className="card p-6">
        <ul className="divide-y" style={{ borderColor: 'var(--line)' }}>
          {rows.map((r) => (
            <li key={r.label} className="flex items-center justify-between py-3">
              <span className="text-sm">{r.label}</span>
              <span className={`badge ${r.ok ? 'badge-ok' : 'badge-danger'}`}>{r.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="hint mt-4">
        Технический healthcheck для мониторинга: <span className="mono">/api/health</span> — db, worker, disk, memory, очередь.
      </p>
    </div>
  );
}
