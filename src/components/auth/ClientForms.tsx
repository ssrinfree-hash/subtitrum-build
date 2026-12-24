'use client';

import { useState } from 'react';

/** Универсальная форма-одна-кнопка: сброс пароля, сброс по токену, верификация email. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('busy');
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const json = await res.json();
    if (res.ok || res.status === 503) {
      setState('done');
      setMessage(json?.error?.message ?? json.message);
    } else {
      setState('error');
      setMessage(json?.error?.message ?? 'Ошибка');
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="fp-email">Email</label>
        <input id="fp-email" type="email" className="field" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {message ? <p className={state === 'error' ? 'error-text' : 'hint'}>{message}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={state === 'busy'}>
        {state === 'busy' ? 'Отправляем…' : 'Отправить ссылку сброса'}
      </button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('busy');
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password, passwordConfirm }),
    });
    const json = await res.json();
    if (res.ok) {
      setState('done');
      setMessage('Пароль изменён. Теперь войдите с новым паролем.');
    } else {
      setState('error');
      setMessage(json?.error?.message ?? 'Ошибка');
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="rp-password">Новый пароль</label>
        <input id="rp-password" type="password" className="field" autoComplete="new-password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="hint">Минимум 10 символов.</p>
      </div>
      <div>
        <label className="label" htmlFor="rp-password2">Повторите пароль</label>
        <input id="rp-password2" type="password" className="field" autoComplete="new-password" required value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} />
      </div>
      {message ? <p className={state === 'error' ? 'error-text' : 'text-ok text-sm'}>{message}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={state === 'busy' || state === 'done'}>
        {state === 'busy' ? 'Меняем…' : 'Сменить пароль'}
      </button>
    </form>
  );
}

export function VerifyEmailClient({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function confirm() {
    setState('busy');
    const res = await fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const json = await res.json();
    setState(res.ok ? 'done' : 'error');
    setMessage(json?.error?.message ?? json.message ?? '');
  }

  return (
    <div className="space-y-4">
      <p className="text-muted text-sm">Нажмите кнопку, чтобы подтвердить email. Ссылка одноразовая.</p>
      {message ? <p className={state === 'error' ? 'error-text' : 'text-ok text-sm'}>{message}</p> : null}
      <button type="button" className="btn btn-primary w-full" onClick={confirm} disabled={state === 'busy' || state === 'done'}>
        {state === 'busy' ? 'Проверяем…' : state === 'done' ? 'Email подтверждён' : 'Подтвердить email'}
      </button>
    </div>
  );
}
