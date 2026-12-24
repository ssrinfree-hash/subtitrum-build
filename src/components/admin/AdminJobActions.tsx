'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminJobActions({ jobId, status }: { jobId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function act(action: 'retry' | 'cancel') {
    setBusy(true);
    try {
      await fetch(`/api/admin/jobs/${jobId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ action }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const retryable = ['failed', 'canceled'].includes(status);
  const cancellable = ['queued', 'downloading', 'extracting', 'uploading', 'recognizing', 'assembling'].includes(status);

  return (
    <div className="flex gap-1">
      {retryable ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => act('retry')} disabled={busy}>Повтор</button> : null}
      {cancellable ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => act('cancel')} disabled={busy}>Отмена</button> : null}
      <a className="btn btn-ghost btn-sm" href={`/dashboard/uploads/${jobId}`}>Детали</a>
    </div>
  );
}
