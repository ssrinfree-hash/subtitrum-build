'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function CancelJobButton({ jobId, disabled }: { jobId: string; disabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/jobs/${jobId}/cancel`, {
        method: 'POST',
        headers: { 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
      });
      const json = await res.json();
      if (res.ok) router.refresh();
      else setError(json?.error?.message ?? 'Не удалось отменить');
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className="btn btn-secondary btn-sm" onClick={cancel} disabled={disabled || busy}>
        {busy ? 'Отменяем…' : 'Отменить'}
      </button>
      {error ? <span className="error-text">{error}</span> : null}
    </span>
  );
}

export function DeleteSubtitleButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'DELETE',
        headers: { 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
      });
      const json = await res.json();
      if (res.ok) router.refresh();
      else setError(json?.error?.message ?? 'Не удалось удалить');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-danger btn-sm" onClick={() => setOpen(true)}>Удалить</button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.6)' }} role="dialog" aria-modal="true">
            <div className="card p-6 max-w-sm mx-4">
            <h3 className="font-head font-semibold mb-2">Удалить субтитры?</h3>
            <p className="text-muted text-sm mb-3">Публикация будет снята, файлы помечены удалёнными. Действие необратимо.</p>
            {error ? <p className="error-text mb-2">{error}</p> : null}
            <label className="label" htmlFor="confirm-word">Введите слово DELETE для подтверждения</label>
            <input id="confirm-word" className="field mono mb-3" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
            <div className="flex gap-2">
              <button type="button" className="btn btn-danger btn-sm" onClick={remove} disabled={confirmText !== 'DELETE' || busy}>
                {busy ? 'Удаляем…' : 'Удалить'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Отмена</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function ReportProblemButton({ jobId }: { jobId: string }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');

  async function send() {
    setState('busy');
    await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
      body: JSON.stringify({ targetType: 'subtitle', targetId: jobId, reason: 'quality', comment }),
    });
    setState('done');
  }

  if (!open) return <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>Сообщить о проблеме</button>;
  if (state === 'done') return <span className="text-ok text-sm">Спасибо! Жалоба принята.</span>;
  return (
    <span className="inline-flex flex-col gap-2">
      <textarea className="field" rows={2} placeholder="Что не так с результатом?" value={comment} onChange={(e) => setComment(e.target.value)} />
      <span className="flex gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={send} disabled={state === 'busy'}>Отправить</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Отмена</button>
      </span>
    </span>
  );
}
