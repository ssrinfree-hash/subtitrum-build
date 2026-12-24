'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminContentActions({ assetId, jobId, status }: { assetId: string; jobId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState('');

  // Управление статусом идёт через админ-эндпоинт asset: hide/approve/reject.
  async function act(action: 'hide' | 'approve' | 'reject') {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/asset/${assetId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex gap-1">
      {status !== 'hidden' ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => act('hide')} disabled={busy}>Скрыть</button>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => act('approve')} disabled={busy}>Показать</button>
      )}
      <a className="btn btn-ghost btn-sm" href={`/dashboard/uploads/${jobId}`}>Задача</a>
      <details className="inline-block relative">
        <summary className="btn btn-danger btn-sm cursor-pointer list-none">Удалить</summary>
        <div className="absolute card p-3 mt-1 z-10">
          <input className="field mono text-sm" placeholder="DELETE" value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} />
          <button type="button" className="btn btn-danger btn-sm mt-2" disabled={confirmDelete !== 'DELETE' || busy} onClick={() => act('reject')}>Подтвердить</button>
        </div>
      </details>
    </div>
  );
}
