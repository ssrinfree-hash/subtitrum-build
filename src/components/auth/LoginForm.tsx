'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, remember, code: needsCode ? code : undefined }),
      });
      const json = await res.json();
      if (res.ok) {
        router.replace(next && next.startsWith('/') ? next : '/dashboard');
        router.refresh();
        return;
      }
      if (json?.error?.code === 'totp_required') {
        setNeedsCode(true);
        setError('Введите код из приложения-аутентификатора');
      } else {
        setError(json?.error?.message ?? 'Ошибка входа');
      }
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" className="field" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="password">Пароль</label>
        <div className="relative">
          <input
            id="password"
            type={showPw ? 'text' : 'password'}
            className="field pr-16"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted hover:text-txt">
            {showPw ? 'скрыть' : 'показать'}
          </button>
        </div>
      </div>
      {needsCode && (
        <div>
          <label className="label" htmlFor="code">Код 2FA</label>
          <input id="code" inputMode="numeric" className="field mono" placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
      )}
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Запомнить меня (30 дней, иначе 12 часов)
      </label>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? 'Входим…' : 'Войти'}
      </button>
    </form>
  );
}
