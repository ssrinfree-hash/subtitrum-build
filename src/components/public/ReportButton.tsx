'use client';

import { useState } from 'react';

/** Кнопка жалобы для публичных страниц (гостям предлагает войти). */
export default function ReportButton({ targetType, targetId }: { targetType: string; targetId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('copyright');
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit() {
    setState('sending');
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '',
        },
        body: JSON.stringify({ targetType, targetId, reason, comment }),
      });
      const json = await res.json();
      if (res.ok) {
        setState('done');
        setMessage(json.message ?? 'Жалоба принята');
      } else {
        setState('error');
        setMessage(json?.error?.message ?? 'Не удалось отправить жалобу');
      }
    } catch {
      setState('error');
      setMessage('Сеть недоступна, попробуйте позже');
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        Сообщить о проблеме
      </button>
    );
  }

  return (
    <div className="card p-5 max-w-lg">
      <h3 className="font-head font-semibold mb-3">Жалоба на контент</h3>
      {state === 'done' ? (
        <p className="text-ok text-sm">{message}</p>
      ) : (
        <>
          <label className="label" htmlFor="report-reason">Причина</label>
          <select id="report-reason" className="field mb-3" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="copyright">Нарушение авторских прав</option>
            <option value="offensive">Оскорбительный контент</option>
            <option value="spam">Спам</option>
            <option value="wrong_language">Неверный язык</option>
            <option value="quality">Плохое качество</option>
            <option value="other">Другое</option>
          </select>
          <label className="label" htmlFor="report-comment">Комментарий</label>
          <textarea id="report-comment" className="field mb-1" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Что не так?" />
          {state === 'error' ? <p className="error-text">{message}</p> : null}
          <div className="flex gap-2 mt-3">
            <button type="button" className="btn btn-primary btn-sm" onClick={submit} disabled={state === 'sending'}>
              {state === 'sending' ? 'Отправляем…' : 'Отправить'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Отмена</button>
          </div>
        </>
      )}
    </div>
  );
}
