'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const ROLES = ['user', 'trusted', 'moderator', 'admin', 'owner'];

export default function AdminUserActions({ userId, currentRole }: { userId: string; currentRole: string }) {
  const router = useRouter();
  const [role, setRole] = useState(currentRole);
  const [reason, setReason] = useState('');
  const [banHours, setBanHours] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(action);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ action, ...extra }),
      });
      const json = await res.json();
      if (res.ok) {
        setNotice(json.message ?? 'Готово');
        router.refresh();
      } else setError(json?.error?.message ?? 'Действие не выполнено');
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="card p-6">
      <h2 className="font-head text-lg font-semibold mb-3">Действия</h2>
      {notice ? <p className="text-ok text-sm mb-2">{notice}</p> : null}
      {error ? <p className="error-text mb-2">{error}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="a-role">Роль</label>
          <div className="flex gap-2">
            <select id="a-role" className="field" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button type="button" className="btn btn-secondary" onClick={() => act('set_role', { role })} disabled={busy !== ''}>Сменить</button>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="a-reason">Причина (для бана)</label>
          <input id="a-reason" className="field" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="a-hours">Часы бана (пусто — бессрочно)</label>
          <input id="a-hours" className="field mono" inputMode="numeric" value={banHours} onChange={(e) => setBanHours(e.target.value.replace(/\D/g, ''))} />
        </div>
        <div>
          <label className="label" htmlFor="a-note">Примечание администратора</label>
          <div className="flex gap-2">
            <input id="a-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="button" className="btn btn-secondary" onClick={() => act('note', { note })} disabled={busy !== ''}>Сохранить</button>
          </div>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap mt-4">
        <button type="button" className="btn btn-danger btn-sm" onClick={() => act('ban', { reason, until: banHours })} disabled={busy !== ''}>Забанить</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('unban')} disabled={busy !== ''}>Разбанить</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('revoke_sessions')} disabled={busy !== ''}>Завершить сессии</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('reset_password')} disabled={busy !== ''}>Сбросить пароль</button>
        <button type="button" className="btn btn-danger btn-sm" onClick={() => act('delete')} disabled={busy !== ''}>Удалить</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('restore')} disabled={busy !== ''}>Восстановить</button>
      </div>
    </div>
  );
}
