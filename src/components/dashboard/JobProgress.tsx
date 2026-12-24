'use client';

import { useEffect, useRef, useState } from 'react';

const STAGES = [
  { key: 'queued', label: 'Ожидание в очереди' },
  { key: 'downloading', label: 'Загрузка файла' },
  { key: 'downloading2', label: 'Проверка' },
  { key: 'extracting', label: 'Извлечение аудио' },
  { key: 'uploading', label: 'Загрузка во внутреннее облако' },
  { key: 'recognizing', label: 'Распознавание' },
  { key: 'assembling', label: 'Сборка субтитров' },
  { key: 'pending_review', label: 'Ожидание модерации' },
  { key: 'published', label: 'Опубликовано' },
];

interface JobState {
  status: string;
  stage: string;
  progress: number;
  error_code: string | null;
  error_message: string | null;
}

/** Живой статус задачи: SSE с fallback на polling раз в 3 секунды. */
export default function JobProgress({ jobId, initial }: { jobId: string; initial: JobState }) {
  const [state, setState] = useState<JobState>(initial);
  const [done, setDone] = useState(['published', 'failed', 'canceled', 'pending_review'].includes(initial.status));
  const [usePolling, setUsePolling] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (done) return;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const startPolling = () => {
      if (pollTimer) return;
      setUsePolling(true);
      pollTimer = setInterval(async () => {
        try {
          const res = await fetch(`/api/jobs/${jobId}`);
          const json = await res.json();
          if (json.ok && json.job) {
            setState(json.job);
            if (['published', 'failed', 'canceled', 'pending_review'].includes(json.job.status)) {
              setDone(true);
              if (pollTimer) clearInterval(pollTimer);
            }
          }
        } catch { /* следующий тик */ }
      }, 3000);
    };

    try {
      const es = new EventSource(`/api/jobs/${jobId}/stream`);
      esRef.current = es;
      es.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if (data.status) setState(data);
        if (data.done) {
          setDone(true);
          es.close();
        }
      };
      es.onerror = () => {
        es.close();
        startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      esRef.current?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [jobId, done]);

  const stageIndex = Math.max(0, STAGES.findIndex((s) => s.key === state.status || (s.key === 'downloading2' && state.status === 'downloading' && state.progress >= 10)));
  const failed = state.status === 'failed';

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-muted">{state.stage}</span>
        <span className="mono text-sm text-accent">{state.progress}%</span>
      </div>
      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }} role="progressbar" aria-valuenow={state.progress} aria-valuemin={0} aria-valuemax={100}>
        <div
          className="h-full rounded-full transition-all duration-500 ease-out"
          style={{ width: `${Math.max(2, state.progress)}%`, background: failed ? 'var(--danger)' : 'linear-gradient(90deg, var(--accent2), var(--accent))' }}
        />
      </div>
      <ul className="mt-4 space-y-1.5 text-sm">
        {STAGES.map((s, i) => {
          const active = i === stageIndex && !failed;
          const passed = i < stageIndex || ['published', 'pending_review'].includes(state.status);
          return (
            <li key={s.key} className={`flex items-center gap-2 ${active ? 'text-txt' : passed ? 'text-ok' : 'text-muted'}`}>
              <span className="w-4">{passed ? '✓' : active ? '•' : '·'}</span>
              {s.label}
            </li>
          );
        })}
      </ul>
      {failed ? (
        <div className="card p-4 mt-4" style={{ borderColor: 'rgba(251,113,133,0.4)' }}>
          <p className="text-danger text-sm font-medium">Ошибка: {state.error_code ?? 'unknown'}</p>
          <p className="text-muted text-sm mt-1">{state.error_message}</p>
        </div>
      ) : null}
      {usePolling && !done ? <p className="hint mt-2">Поток статуса недоступен — обновляем опросом раз в 3 с.</p> : null}
    </div>
  );
}
