'use client';

import { useEffect, useState } from 'react';

interface BackupFile { name: string; size: number; mtime: number }

export default function BackupsClient() {
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch('/api/admin/backups');
    const json = await res.json();
    if (json.ok) setBackups(json.backups);
  }
  useEffect(() => { load(); }, []);

  async function run() {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/backups', {
        method: 'POST',
        headers: { 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
      });
      const json = await res.json();
      setNotice(json.message ?? json?.error?.message ?? 'Готово');
      load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <h1 className="font-head text-xl font-bold mb-2">Бэкапы</h1>
        <p className="text-muted text-sm mb-3">
          Раз в сутки maintenance делает checkpoint WAL и копию файла БД (хранится 7 копий).
          Здесь можно выполнить принудительно. Восстановление: остановить сервис, заменить файл БД, запустить.
        </p>
        <button type="button" className="btn btn-primary" onClick={run} disabled={busy}>
          {busy ? 'Выполняем…' : 'Сделать backup сейчас'}
        </button>
        {notice ? <p className="text-ok text-sm mt-3">{notice}</p> : null}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr className="table-row border-b"><th className="th">Файл</th><th className="th">Размер</th><th className="th">Создан</th></tr></thead>
          <tbody>
            {backups.map((b) => (
              <tr key={b.name} className="table-row border-b">
                <td className="td mono">{b.name}</td>
                <td className="td mono">{(b.size / 1048576).toFixed(2)} MB</td>
                <td className="td text-muted text-xs">{new Date(Number(b.mtime)).toLocaleString('ru-RU')}</td>
              </tr>
            ))}
            {backups.length === 0 && <tr><td colSpan={3} className="td text-muted">Копий пока нет — сделайте первую.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
