'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const REJECT_REASONS = [
  'Субтитры содержат перевод, а не оригинальную речь',
  'Язык не соответствует аудио',
  'Пустая или некорректная транскрипция',
  'Нет подтверждённых прав на контент',
  'Метаданные не соответствуют содержимому',
];

export default function ModerationActions({ queueId }: { queueId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function act(action: string, requireReason = false) {
    if (requireReason && !reason.trim()) {
      setError('Причина обязательна для отклонения');
      return;
    }
    setBusy(action);
    setError('');
    try {
      const res = await fetch(`/api/moderation/${queueId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ action, reason, notes }),
      });
      const json = await res.json();
      if (res.ok) router.refresh();
      else setError(json?.error?.message ?? 'Действие не выполнено');
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor="m-reason">Причина (для отклонения — обязательна)</label>
        <select id="m-reason" className="field mb-2" value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">— выберите шаблон —</option>
          {REJECT_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <input className="field" placeholder="или своя причина" value={REJECT_REASONS.includes(reason) ? '' : reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="m-notes">Внутренние заметки</label>
        <textarea id="m-notes" className="field" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {error ? <p className="error-text">{error}</p> : null}
      <div className="grid gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => act('approve')} disabled={busy !== null}>
          {busy === 'approve' ? 'Одобряем…' : '✓ Одобрить'}
        </button>
        <button type="button" className="btn btn-danger btn-sm" onClick={() => act('reject', true)} disabled={busy !== null}>
          {busy === 'reject' ? 'Отклоняем…' : '✕ Отклонить'}
        </button>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => act('hide')} disabled={busy !== null}>Скрыть</button>
          <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={() => act('request_changes')} disabled={busy !== null}>Запросить правки</button>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => act('ban_author', true)} disabled={busy !== null}>Забанить автора</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => act('note')} disabled={busy !== null}>Сохранить заметку</button>
      </div>
    </div>
  );
}
