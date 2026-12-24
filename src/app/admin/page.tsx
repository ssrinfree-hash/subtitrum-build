import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import { queuedJobCount, activeJobCount } from '@/lib/jobs/queue';
import { getDeepgramCredential, getOnlysqCredential } from '@/lib/providers';
import { smtpConfigured } from '@/config/env';
import { getSettingBool } from '@/lib/settings';
import { workerStarted } from '@/lib/jobs/worker';

export const dynamic = 'force-dynamic';

function Sparkline({ points, label }: { points: number[]; label: string }) {
  const max = Math.max(1, ...points);
  const w = 240;
  const h = 48;
  const step = w / Math.max(1, points.length - 1);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(h - (p / max) * (h - 4) - 2).toFixed(1)}`).join(' ');
  return (
    <div className="card p-4">
      <p className="text-muted text-xs mb-2">{label}</p>
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export default async function AdminDashboard() {
  await requirePageRole('admin', '/admin');
  const db = getDb();

  const usersTotal = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE status != 'deleted'").get() as { c: number }).c;
  const usersNew24h = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE created_at > ?").get(Date.now() - 86_400_000) as { c: number }).c;
  const jobsQueued = queuedJobCount();
  const jobsActive = activeJobCount();
  const jobsFailed24h = (db.prepare("SELECT COUNT(*) AS c FROM transcription_jobs WHERE status = 'failed' AND updated_at > ?").get(Date.now() - 86_400_000) as { c: number }).c;
  const avgSec = (db.prepare("SELECT AVG(finished_at - created_at) AS a FROM transcription_jobs WHERE finished_at IS NOT NULL AND created_at > ?").get(Date.now() - 7 * 86_400_000) as { a: number | null }).a;
  const subsApproved = (db.prepare("SELECT COUNT(*) AS c FROM subtitle_assets WHERE status = 'approved'").get() as { c: number }).c;
  const subsPending = (db.prepare("SELECT COUNT(*) AS c FROM subtitle_assets WHERE status = 'pending_review'").get() as { c: number }).c;
  const subsRejected = (db.prepare("SELECT COUNT(*) AS c FROM subtitle_assets WHERE status = 'rejected'").get() as { c: number }).c;
  const reportsOpen = (db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status IN ('open','in_review')").get() as { c: number }).c;

  // Задачи за 14 дней (лёгкая SVG-диаграмма)
  const daily = db.prepare(`
    SELECT date(created_at / 1000, 'unixepoch') AS d, COUNT(*) AS c
    FROM transcription_jobs WHERE created_at > ?
    GROUP BY d ORDER BY d LIMIT 14
  `).all(Date.now() - 14 * 86_400_000) as Array<{ d: string; c: number }>;

  // Расход движка за 30 дней: минуты аудио
  const audioMinutes = (db.prepare(`
    SELECT COALESCE(SUM(duration_seconds), 0) AS s FROM transcription_jobs
    WHERE finished_at IS NOT NULL AND finished_at > ?
  `).get(Date.now() - 30 * 86_400_000) as { s: number }).s;

  const dg = getDeepgramCredential();
  const osq = getOnlysqCredential();

  const lastErrors = db.prepare(`SELECT public_id, error_code, error_message, updated_at FROM transcription_jobs
    WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 8`).all() as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        {[
          ['Пользователи', usersTotal, `${usersNew24h} за 24 ч`],
          ['Задачи в очереди', jobsQueued, `${jobsActive} в работе`],
          ['Субтитры одобрены', subsApproved, `${subsPending} на модерации · ${subsRejected} откл.`],
          ['Открытые жалобы', reportsOpen, 'SLA 24 часа'],
        ].map(([label, value, sub]) => (
          <div key={String(label)} className="card p-4">
            <p className="text-muted text-xs">{label}</p>
            <p className="font-head text-2xl font-bold mt-1">{value}</p>
            <p className="text-muted text-xs mt-1">{sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="card p-4">
          <p className="text-muted text-xs">Ошибки задач за 24 ч</p>
          <p className="font-head text-2xl font-bold mt-1 text-danger">{jobsFailed24h}</p>
        </div>
        <div className="card p-4">
          <p className="text-muted text-xs">Среднее время задачи (7 дней)</p>
          <p className="font-head text-2xl font-bold mt-1">{avgSec ? `${Math.round(avgSec / 1000)} с` : '—'}</p>
        </div>
        <div className="card p-4">
          <p className="text-muted text-xs">Расход движка за 30 дней</p>
          <p className="font-head text-2xl font-bold mt-1">{Math.round(Number(audioMinutes) / 60)} мин</p>
          <p className="text-muted text-xs mt-1">аудио распознано</p>
        </div>
      </div>

      <Sparkline points={daily.map((d) => d.c)} label="Задачи за 14 дней" />

      <div className="card p-6">
        <h2 className="font-head text-lg font-semibold mb-3">Здоровье системы</h2>
        <ul className="text-sm space-y-2">
          <li className="flex justify-between"><span>Воркер</span><span className={`badge ${workerStarted() ? 'badge-ok' : 'badge-danger'}`}>{workerStarted() ? 'работает' : 'остановлен'}</span></li>
          <li className="flex justify-between"><span>Ключ движка распознавания</span><span className={`badge ${dg.key ? 'badge-ok' : 'badge-danger'}`}>{dg.key ? `настроен (${dg.mask})` : 'не настроен'}</span></li>
          <li className="flex justify-between"><span>Ключ хранилища</span><span className={`badge ${osq.key ? 'badge-ok' : 'badge-danger'}`}>{osq.key ? `настроен (${osq.mask})` : 'не настроен'}</span></li>
          <li className="flex justify-between"><span>SMTP</span><span className={`badge ${smtpConfigured() ? 'badge-ok' : 'badge-warn'}`}>{smtpConfigured() ? 'настроен' : 'не настроен — верификация и сброс пароля по email отключены'}</span></li>
          <li className="flex justify-between"><span>Публичный API</span><span className={`badge ${getSettingBool('public_api_enabled') ? 'badge-ok' : 'badge-muted'}`}>{getSettingBool('public_api_enabled') ? 'включён' : 'выключен'}</span></li>
          <li className="flex justify-between"><span>Память процесса</span><span className="mono text-muted">{Math.round(process.memoryUsage().rss / 1048576)} MB</span></li>
        </ul>
      </div>

      <div className="card p-6">
        <h2 className="font-head text-lg font-semibold mb-3">Последние ошибки</h2>
        {lastErrors.length === 0 ? <p className="text-muted text-sm">Ошибок нет.</p> : (
          <ul className="text-sm space-y-1.5">
            {lastErrors.map((e) => (
              <li key={String(e.public_id)}>
                <span className="mono text-danger">{String(e.error_code)}</span>{' '}
                <span className="text-muted">{String(e.error_message ?? '').slice(0, 120)}</span>{' '}
                <span className="mono text-xs text-muted">({String(e.public_id)})</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
