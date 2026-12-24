'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminReportActions({ reportId }: { reportId: string }) {
  const router = useRouter();
  const [resolution, setResolution] = useState('');
  const [busy, setBusy] = useState('');

  async function act(status: string) {
    setBusy(status);
    try {
      await fetch(`/api/moderation/reports/${reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ status, resolution: resolution || undefined }),
      });
      router.refresh();
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="flex items-center gap-1">
      <input className="field text-sm max-w-[160px]" placeholder="решение…" value={resolution} onChange={(e) => setResolution(e.target.value)} />
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('resolved')} disabled={busy !== ''}>Решено</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => act('rejected')} disabled={busy !== ''}>Отклонить</button>
    </div>
  );
}
