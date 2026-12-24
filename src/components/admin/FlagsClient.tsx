'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function FlagsClient({ initial }: { initial: Array<Record<string, unknown>> }) {
  const router = useRouter();
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function toggle(k: string, enabled: boolean) {
    setBusy(true);
    try {
      await fetch('/api/admin/feature-flags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ key: k, enabled }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <h1 className="font-head text-xl font-bold mb-3">Feature flags</h1>
        <div className="flex gap-2">
          <input className="field max-w-[240px]" placeholder="новый флаг, например v2_builder" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Ключ флага" />
          <input className="field max-w-[240px]" placeholder="заметка" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Заметка" />
          <button type="button" className="btn btn-primary" onClick={() => toggle(key, true)} disabled={!key || busy}>Создать вкл.</button>
          <button type="button" className="btn btn-secondary" onClick={() => toggle(key, false)} disabled={!key || busy}>Создать выкл.</button>
        </div>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b"><th className="th">Ключ</th><th className="th">Состояние</th><th className="th">Заметка</th><th className="th">Обновлён</th><th className="th" /></tr>
          </thead>
          <tbody>
            {initial.map((f) => (
              <tr key={String(f.key)} className="table-row border-b">
                <td className="td mono">{String(f.key)}</td>
                <td className="td"><span className={`badge ${Number(f.enabled) === 1 ? 'badge-ok' : 'badge-muted'}`}>{Number(f.enabled) === 1 ? 'включён' : 'выключен'}</span></td>
                <td className="td text-muted text-xs">{String(f.note ?? '')}</td>
                <td className="td text-muted text-xs">{new Date(Number(f.updated_at)).toLocaleString('ru-RU')}</td>
                <td className="td">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggle(String(f.key), Number(f.enabled) !== 1)} disabled={busy}>Переключить</button>
                </td>
              </tr>
            ))}
            {initial.length === 0 && <tr><td colSpan={5} className="td text-muted">Флагов нет.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
