'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const BOOL_KEYS = [
  ['registration_open', 'Регистрация открыта'],
  ['require_email_verification', 'Обязательная email-верификация (нужен SMTP)'],
  ['premoderation', 'Предмодерация публикаций'],
  ['maintenance_mode', 'Режим обслуживания'],
  ['public_api_enabled', 'Публичный API'],
  ['admin_2fa_required', 'Требовать 2FA у администраторов'],
] as const;

const NUM_KEYS = [
  ['daily_job_limit', 'Задач в день на пользователя'],
  ['concurrent_job_limit', 'Одновременных задач'],
  ['upload_interval_seconds', 'Интервал между загрузками (сек)'],
] as const;

const TEXT_KEYS = [
  ['seo_title', 'SEO-заголовок'],
  ['seo_description', 'SEO-описание'],
  ['banner_text', 'Текст баннера (пусто — скрыт)'],
] as const;

export default function SettingsForm({ initial }: { initial: Record<string, string> }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(''); setNotice('');
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '' },
        body: JSON.stringify({ settings: values }),
      });
      const json = await res.json();
      if (res.ok) { setNotice('Настройки сохранены'); router.refresh(); }
      else setError(json?.error?.message ?? 'Не сохранено');
    } catch {
      setError('Сеть недоступна');
    } finally {
      setBusy(false);
    }
  }

  const set = (k: string, v: string) => setValues((s) => ({ ...s, [k]: v }));

  return (
    <div className="card p-6 space-y-5">
      <h1 className="font-head text-xl font-bold">Настройки сервиса</h1>
      {notice ? <p className="text-ok text-sm">{notice}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}

      <fieldset className="space-y-2">
        <legend className="font-medium text-sm mb-2">Режимы</legend>
        {BOOL_KEYS.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={values[key] === '1' || values[key] === 'true'} onChange={(e) => set(key, e.target.checked ? '1' : '0')} />
            {label}
          </label>
        ))}
      </fieldset>

      <fieldset className="grid gap-3 md:grid-cols-3">
        <legend className="font-medium text-sm mb-2">Лимиты</legend>
        {NUM_KEYS.map(([key, label]) => (
          <div key={key}>
            <label className="label" htmlFor={`set-${key}`}>{label}</label>
            <input id={`set-${key}`} className="field mono" value={values[key] ?? ''} onChange={(e) => set(key, e.target.value.replace(/[^\d]/g, ''))} />
          </div>
        ))}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-medium text-sm mb-2">SEO и баннер</legend>
        {TEXT_KEYS.map(([key, label]) => (
          <div key={key}>
            <label className="label" htmlFor={`set-${key}`}>{label}</label>
            <input id={`set-${key}`} className="field" value={values[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
          </div>
        ))}
        <div>
          <label className="label" htmlFor="set-banner-level">Тип баннера</label>
          <select id="set-banner-level" className="field max-w-[200px]" value={values.banner_level ?? 'info'} onChange={(e) => set('banner_level', e.target.value)}>
            <option value="info">info</option><option value="warn">warn</option><option value="danger">danger</option>
          </select>
        </div>
      </fieldset>

      <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
        {busy ? 'Сохраняем…' : 'Сохранить настройки'}
      </button>
    </div>
  );
}
