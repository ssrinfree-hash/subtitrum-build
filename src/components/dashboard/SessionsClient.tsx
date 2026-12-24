'use client';

import { useState } from 'react';

interface SessionRow {
  id: string;
  remember: number;
  created_at: number;
  last_seen_at: number;
  expires_at: number;
  current: boolean;
}

export default function SessionsClient({ sessions }: { sessions: SessionRow[] }) {
  const [rows, setRows] = useState(sessions);
  const [error, setError] = useState('');

  async function revoke(id?: string, all = false) {
    setError('');
    const res = await fetch('/api/auth/sessions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
      body: JSON.stringify(all ? { all: true } : { id }),
    });
    const json = await res.json();
    if (res.ok) {
      setRows((r) => (all ? r.filter((x) => x.current) : r.filter((x) => x.id !== id)));
    } else {
      setError(json?.error?.message ?? 'Ошибка');
    }
  }

  return (
    <div>
      {error ? <p className="error-text mb-3">{error}</p> : null}
      <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
        {rows.map((s) => (
          <div key={s.id} className="flex items-center justify-between p-4">
            <div className="text-sm">
              <p>
                {s.current ? <strong className="text-accent">Текущая сессия</strong> : 'Другая сессия'}
                {s.remember ? <span className="badge badge-muted ml-2">30 дней</span> : <span className="badge badge-muted ml-2">12 часов</span>}
              </p>
              <p className="text-muted text-xs mt-1">
                вход: {new Date(Number(s.created_at)).toLocaleString('ru-RU')} · активность: {new Date(Number(s.last_seen_at)).toLocaleString('ru-RU')}
              </p>
            </div>
            {!s.current ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => revoke(s.id)}>Завершить</button> : null}
          </div>
        ))}
        {rows.length === 0 ? <p className="p-4 text-muted text-sm">Нет активных сессий.</p> : null}
      </div>
      {rows.length > 1 ? (
        <button type="button" className="btn btn-secondary mt-4" onClick={() => revoke(undefined, true)}>
          Выйти со всех других устройств
        </button>
      ) : null}
    </div>
  );
}
