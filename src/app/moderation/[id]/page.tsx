import { notFound } from 'next/navigation';
import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import ModerationActions from '@/components/moderation/ModerationActions';

export const dynamic = 'force-dynamic';

const REASON_LABEL: Record<string, string> = {
  premoderation: 'Предмодерация (новый загрузчик)',
  low_confidence: 'Низкая уверенность распознавания',
  auto: 'Автопроверка',
  report: 'Жалоба пользователя',
  manual: 'Ручное назначение',
};

export default async function ModerationCardPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageRole('moderator', '/moderation');
  const { id } = await params;
  const db = getDb();
  const item = db.prepare(`
    SELECT mq.*, j.public_id, j.title_name, j.language_detected, j.language_confidence, j.duration_seconds,
           j.original_filename, j.file_size, j.user_id, j.created_at AS job_created_at,
           u.username, u.display_name,
           (SELECT COUNT(*) FROM reports r WHERE r.target_type = 'user' AND r.target_id = j.user_id AND r.status != 'rejected') AS user_reports
    FROM moderation_queue mq
    LEFT JOIN transcription_jobs j ON j.id = mq.job_id
    LEFT JOIN users u ON u.id = j.user_id
    WHERE mq.id = ?
  `).get(id) as Record<string, unknown> | undefined;
  if (!item) notFound();

  const subs = item.job_id
    ? db.prepare('SELECT s.id, s.format, s.language, s.cue_count FROM subtitles s WHERE s.job_id = ?').all(String(item.job_id)) as Array<{ id: string; format: string; language: string; cue_count: number | null }>
    : [];
  const history = db.prepare(`
    SELECT ma.*, u.username FROM moderation_actions ma LEFT JOIN users u ON u.id = ma.actor_id
    WHERE ma.queue_id = ? ORDER BY ma.created_at DESC
  `).all(id) as Array<Record<string, unknown>>;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="card p-6">
          <h2 className="font-head text-lg font-semibold mb-3">Материал</h2>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-muted text-xs">Задача</dt><dd className="mono">{String(item.public_id ?? '—')}</dd></div>
            <div><dt className="text-muted text-xs">Тайтл</dt><dd>{String(item.title_name ?? '—')}</dd></div>
            <div><dt className="text-muted text-xs">Язык</dt><dd>{item.language_detected ? String(item.language_detected) : '—'} {item.language_confidence != null ? <span className="mono text-muted">({(Number(item.language_confidence) * 100).toFixed(0)}%)</span> : null}</dd></div>
            <div><dt className="text-muted text-xs">Длительность</dt><dd className="mono">{item.duration_seconds ? `${Math.round(Number(item.duration_seconds) / 60)} мин` : '—'}</dd></div>
            <div><dt className="text-muted text-xs">Файл</dt><dd className="truncate">{String(item.original_filename ?? '—')}</dd></div>
            <div><dt className="text-muted text-xs">Размер</dt><dd className="mono">{item.file_size ? `${(Number(item.file_size) / 1048576).toFixed(1)} MB` : '—'}</dd></div>
          </dl>
          <p className="text-sm text-muted mt-3">
            Автор: <strong className="text-txt">{String(item.display_name ?? '—')}</strong> (@{String(item.username ?? '—')}) · жалоб на автора: {String(item.user_reports ?? 0)}
          </p>
        </div>

        <div className="card p-6">
          <h2 className="font-head text-lg font-semibold mb-3">Проверка текста</h2>
          {subs.length ? (
            <ul className="text-sm space-y-1">
              {subs.map((s) => (
                <li key={s.id} className="flex justify-between">
                  <span className="mono text-accent">{s.format.toUpperCase()}</span>
                  <span className="text-muted">{s.cue_count ?? '—'} реплик · {s.language}</span>
                  <a className="link" href={`/api/subtitles/${s.id}/download?format=${s.format}`} download>скачать</a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted text-sm">Файлы субтитров не найдены.</p>
          )}
          <p className="hint mt-3">Проверьте: язык соответствует аудио, текст без перевода, тайминги корректны, метаданные честные.</p>
        </div>

        <div className="card p-6">
          <h2 className="font-head text-lg font-semibold mb-3">История</h2>
          {history.length === 0 ? <p className="text-muted text-sm">Действий пока не было.</p> : (
            <ul className="text-sm space-y-1.5">
              {history.map((h) => (
                <li key={String(h.id)}>
                  <span className="mono text-xs text-muted">{new Date(Number(h.created_at)).toLocaleString('ru-RU')}</span>{' '}
                  <strong>{String(h.action)}</strong> — @{String(h.username ?? '—')} {h.reason ? <span className="text-muted">({String(h.reason)})</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card p-6 self-start">
        <h2 className="font-head text-lg font-semibold mb-2">Решение</h2>
        <p className="text-muted text-xs mb-4">Причина: {REASON_LABEL[String(item.reason_code ?? item.reason)] ?? String(item.reason)}</p>
        <ModerationActions queueId={String(item.id)} />
      </div>
    </div>
  );
}
