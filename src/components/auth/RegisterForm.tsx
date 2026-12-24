'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const COMMON_HINT = 'Минимум 10 символов. Не используйте распространённые пароли.';

export default function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    email: '',
    username: '',
    displayName: '',
    password: '',
    passwordConfirm: '',
    agreeRules: false,
    rightsConfirmed: false,
    honeypot: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, agreeRules: form.agreeRules, rightsConfirmed: form.rightsConfirmed }),
      });
      const json = await res.json();
      if (res.ok) {
        router.replace('/dashboard');
        router.refresh();
        return;
      }
      setError(json?.error?.message ?? 'Не удалось зарегистрироваться');
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <label className="label" htmlFor="reg-email">Email</label>
        <input id="reg-email" type="email" className="field" autoComplete="email" required value={form.email} onChange={set('email')} />
      </div>
      <div>
        <label className="label" htmlFor="reg-username">Имя пользователя</label>
        <input id="reg-username" className="field" autoComplete="username" required pattern="[a-z0-9_-]{3,32}" value={form.username} onChange={set('username')} />
        <p className="hint">Латиница, цифры, _ и -. Это имя появится в ссылке профиля /u/имя.</p>
      </div>
      <div>
        <label className="label" htmlFor="reg-display">Отображаемое имя</label>
        <input id="reg-display" className="field" required minLength={2} maxLength={60} value={form.displayName} onChange={set('displayName')} />
      </div>
      <div>
        <label className="label" htmlFor="reg-password">Пароль</label>
        <input id="reg-password" type="password" className="field" autoComplete="new-password" required minLength={10} maxLength={128} value={form.password} onChange={set('password')} />
        <p className="hint">{COMMON_HINT}</p>
      </div>
      <div>
        <label className="label" htmlFor="reg-password2">Повторите пароль</label>
        <input id="reg-password2" type="password" className="field" autoComplete="new-password" required value={form.passwordConfirm} onChange={set('passwordConfirm')} />
      </div>
      <label className="flex items-start gap-2 text-sm text-muted">
        <input type="checkbox" className="mt-1" required checked={form.agreeRules} onChange={set('agreeRules')} />
        <span>Я согласен с <a className="link" href="/rules">правилами</a> и <a className="link" href="/terms">условиями</a> сервиса</span>
      </label>
      <label className="flex items-start gap-2 text-sm text-muted">
        <input type="checkbox" className="mt-1" required checked={form.rightsConfirmed} onChange={set('rightsConfirmed')} />
        <span>Подтверждаю, что буду загружать только контент, на который у меня есть права или разрешение</span>
      </label>
      {/* honeypot: поле для ботов, скрыто от людей */}
      <input type="text" name="company_website" value={form.honeypot} onChange={set('honeypot')} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error ? <p className="error-text" role="alert">{error}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
      </button>
    </form>
  );
}
