'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AnnouncementsClient({ initial }: { initial: Array<Record<string, unknown>> }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState('info');
  const [busy, setBusy] = useState(false);
  const csrf = () => document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '';

  async function act(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf() },
        body: JSON.stringify(payload),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <h1 className="font-head text-xl font-bold mb-3">Новое объявление</h1>
        <div className="space-y-3">
          <input className="field" placeholder="Заголовок" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Заголовок" />
          <textarea className="field" rows={2} placeholder="Текст" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Текст" />
          <div className="flex gap-2">
            <select className="field max-w-[160px]" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Уровень">
              <option value="info">info</option><option value="warn">warn</option><option value="danger">danger</option>
            </select>
            <button type="button" className="btn btn-primary" onClick={() => act({ action: 'create', title, body, level })} disabled={!title || busy}>
              Создать
            </button>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b">
              <th className="th">Заголовок</th><th className="th">Уровень</th><th className="th">Активно</th><th className="th">Создано</th><th className="th" />
            </tr>
          </thead>
          <tbody>
            {initial.map((a) => (
              <tr key={String(a.id)} className="table-row border-b">
                <td className="td">{String(a.title)}</td>
                <td className="td"><span className="badge badge-muted">{String(a.level)}</span></td>
                <td className="td"><span className={`badge ${Number(a.active) === 1 ? 'badge-ok' : 'badge-muted'}`}>{Number(a.active) === 1 ? 'да' : 'нет'}</span></td>
                <td className="td text-muted text-xs">{new Date(Number(a.created_at)).toLocaleString('ru-RU')}</td>
                <td className="td">
                  <div className="flex gap-1">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => act({ action: 'toggle', id: a.id })} disabled={busy}>Вкл/выкл</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => act({ action: 'delete', id: a.id })} disabled={busy}>Удалить</button>
                  </div>
                </td>
              </tr>
            ))}
            {initial.length === 0 && <tr><td colSpan={5} className="td text-muted">Объявлений нет.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
