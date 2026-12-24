import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import { getJobByPublicId, jobEvents } from '@/lib/jobs/queue';
import { roleLevel } from '@/lib/auth/session';
import Badge from '@/components/ui/Badge';
import JobProgress from '@/components/dashboard/JobProgress';
import { CancelJobButton, DeleteSubtitleButton, ReportProblemButton } from '@/components/dashboard/JobActions';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Статус задачи', robots: { index: false } };

const FORMAT_LABEL: Record<string, string> = { srt: 'SRT', vtt: 'WebVTT', ass: 'ASS', txt: 'TXT', json: 'JSON' };

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser('/dashboard');
  const { id } = await params;
  const job = getJobByPublicId(id);
  if (!job) notFound();

  const staff = roleLevel(user.role) >= 30;
  if (job.user_id !== user.id && !staff) notFound();

  const db = getDb();
  const subs = db.prepare(`
    SELECT s.id, s.format, s.language, s.cue_count, a.status AS publication
    FROM subtitles s LEFT JOIN subtitle_assets a ON a.subtitle_id = s.id
    WHERE s.job_id = ? ORDER BY CASE s.format WHEN 'srt' THEN 0 WHEN 'vtt' THEN 1 WHEN 'ass' THEN 2 WHEN 'txt' THEN 3 ELSE 4 END
  `).all(job.id) as Array<{ id: string; format: string; language: string; cue_count: number | null; publication: string | null }>;
  const events = jobEvents(job.id, 20);
  const cancellable = ['queued', 'downloading', 'extracting', 'uploading', 'recognizing', 'assembling'].includes(job.status);

  return (
    <div className="max-w-3xl">
      <nav className="text-sm text-muted mb-4">
        <Link className="link" href="/dashboard/uploads">Мои загрузки</Link> / <span className="mono">{job.public_id}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h1 className="font-head text-2xl font-bold">{job.title_name ?? job.original_filename ?? job.public_id}</h1>
        <Badge status={job.status} />
        {job.language_detected ? <span className="badge badge-accent">{job.language_detected}</span> : null}
        {job.visibility === 'public' ? <Badge status="public" /> : <Badge status={job.visibility} />}
      </div>

      <div className="card p-6 mb-4">
        <JobProgress
          jobId={job.public_id}
          initial={{ status: job.status, stage: job.stage_text, progress: job.progress, error_code: job.error_code, error_message: job.error_message }}
        />
        <div className="flex gap-2 mt-5 flex-wrap">
          <CancelJobButton jobId={job.public_id} disabled={!cancellable} />
          <ReportProblemButton jobId={job.public_id} />
        </div>
      </div>

      {subs.length > 0 ? (
        <div className="card p-6 mb-4">
          <h2 className="font-head text-lg font-semibold mb-3">Субтитры</h2>
          <p className="text-muted text-sm mb-3">
            Язык оригинала: <span className="badge badge-accent">{subs[0]?.language}</span>
            {job.language_confidence != null ? <span className="ml-2">уверенность: <span className="mono">{(job.language_confidence * 100).toFixed(0)}%</span></span> : null}
            {' '}· без перевода
          </p>
          <div className="flex gap-2 flex-wrap">
            {subs.map((s) => (
              <a key={s.id} className="btn btn-secondary btn-sm" href={`/api/subtitles/${s.id}/download?format=${s.format}`} download>
                {FORMAT_LABEL[s.format] ?? s.format}
                {s.cue_count ? <span className="mono text-xs ml-1 text-muted">{s.cue_count}</span> : null}
              </a>
            ))}
          </div>
          {job.status === 'pending_review' ? <p className="hint mt-3">Скачивание доступно вам и модераторам. После одобрения файлы станут публичными.</p> : null}
          <div className="mt-4"><DeleteSubtitleButton jobId={job.public_id} /></div>
        </div>
      ) : null}

      <div className="card p-6">
        <h2 className="font-head text-lg font-semibold mb-3">Журнал событий</h2>
        <ul className="space-y-1.5 text-sm">
          {events.map((e) => (
            <li key={e.id} className="flex gap-3">
              <span className="mono text-xs text-muted shrink-0">{new Date(Number(e.created_at)).toLocaleTimeString('ru-RU')}</span>
              <span>{e.message ?? `${e.stage}: ${e.status}`}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
