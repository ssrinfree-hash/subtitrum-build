'use client';

import { useState } from 'react';

export interface ProviderCredentialView {
  provider: string;
  key_mask: string | null;
  updated_by: string | null;
  updated_at: number | null;
  last_test_at: number | null;
  last_test_ok: number | null;
  last_test_message: string | null;
}

const LABELS: Record<string, string> = {
  deepgram: 'Внутренний движок распознавания (DeepGram)',
  onlysq: 'Защищённое облачное хранилище (OnlySQ Cloud)',
};

export default function ProvidersClient({ initial }: { initial: ProviderCredentialView[] }) {
  const [creds, setCreds] = useState(initial);
  const [keys, setKeys] = useState<Record<string, string>>({ deepgram: '', onlysq: '' });
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const byProvider = (p: string) => creds.find((c) => c.provider === p);

  async function saveKey(provider: string) {
    setBusy(`save-${provider}`);
    setError(''); setNotice('');
    try {
      const res = await fetch('/api/admin/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ provider, key: keys[provider] }),
      });
      const json = await res.json();
      if (res.ok) {
        setNotice(json.message);
        setKeys((k) => ({ ...k, [provider]: '' }));
        const listRes = await fetch('/api/admin/providers');
        const listJson = await listRes.json();
        if (listJson.ok) setCreds(listJson.credentials);
      } else setError(json?.error?.message ?? 'Не сохранено');
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy('');
    }
  }

  async function testKey(provider: string) {
    setBusy(`test-${provider}`);
    setError('');
    try {
      const res = await fetch('/api/admin/providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ provider }),
      });
      const json = await res.json();
      setNotice(`${provider}: ${json.ok ? '✓' : '✗'} ${json.message ?? ''}`);
      const listRes = await fetch('/api/admin/providers');
      const listJson = await listRes.json();
      if (listJson.ok) setCreds(listJson.credentials);
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-4">
      {notice ? <div className="card p-4 text-sm">{notice}</div> : null}
      {error ? <p className="error-text">{error}</p> : null}
      {['deepgram', 'onlysq'].map((p) => {
        const c = byProvider(p);
        return (
          <div key={p} className="card p-6">
            <h2 className="font-head font-semibold mb-2">{LABELS[p]}</h2>
            <p className="text-sm text-muted mb-1">
              Маска: <span className="mono">{c?.key_mask ?? 'не задан'}</span>
            </p>
            <p className="text-xs text-muted mb-3">
              Хранится зашифрованным (AES-256-GCM){c?.updated_at ? ` · обновлён ${new Date(Number(c.updated_at)).toLocaleString('ru-RU')} (${c.updated_by ?? ''})` : ''}
            </p>
            {c?.last_test_at ? (
              <p className="text-xs mb-3">
                Последний тест: <span className={`badge ${c.last_test_ok === 1 ? 'badge-ok' : 'badge-danger'}`}>{c.last_test_ok === 1 ? 'успех' : 'ошибка'}</span>
                <span className="text-muted ml-2">{c.last_test_message}</span>
              </p>
            ) : null}
            <div className="flex gap-2 flex-wrap">
              <input
                className="field mono max-w-md"
                type="password"
                placeholder={p === 'deepgram' ? 'новый ключ движка' : 'новый owner key хранилища'}
                value={keys[p]}
                onChange={(e) => setKeys((k) => ({ ...k, [p]: e.target.value }))}
                autoComplete="off"
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => saveKey(p)} disabled={!keys[p] || busy !== ''}>
                {busy === `save-${p}` ? 'Сохраняем…' : 'Заменить ключ'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => testKey(p)} disabled={busy !== ''}>
                {busy === `test-${p}` ? 'Проверяем…' : 'Проверить подключение'}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
