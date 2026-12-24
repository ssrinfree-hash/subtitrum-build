'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

/** Страница настроек: профиль, безопасность (смена пароля), 2FA, API-токены, экспорт, удаление аккаунта. */
export default function SettingsClient({ user }: { user: { username: string; displayName: string; email: string; totpEnabled: boolean; mustChangePassword: boolean } }) {
  const router = useRouter();
  const [tab, setTab] = useState<'profile' | 'security' | 'totp' | 'api' | 'danger'>(user.mustChangePassword ? 'security' : 'profile');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const csrf = () => document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '';

  // Профиль
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState('');
  const [website, setWebsite] = useState('');
  const [country, setCountry] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [showActivity, setShowActivity] = useState(true);

  // Пароль
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');

  // 2FA
  const [totpSecret, setTotpSecret] = useState('');
  const [totpOtpauth, setTotpOtpauth] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [disablePassword, setDisablePassword] = useState('');

  // API-токены
  const [tokenName, setTokenName] = useState('read-token');
  const [tokenScopes, setTokenScopes] = useState('read');
  const [newToken, setNewToken] = useState('');
  const [tokens, setTokens] = useState<Array<{ id: string; name: string; scopes: string; created_at: number }>>([]);

  // Удаление
  const [delPassword, setDelPassword] = useState('');
  const [delWord, setDelWord] = useState('');

  useEffect(() => {
    if (tab === 'api') fetchTokens();
    if (tab === 'profile') loadProfile();
  }, [tab]);

  async function loadProfile() {
    const res = await fetch('/api/auth/export');
    const json = await res.json();
    if (json.ok && json.profile) {
      setBio(json.profile.bio ?? '');
      setWebsite(json.profile.website ?? '');
      setCountry(json.profile.country ?? '');
      setShowEmail(json.profile.show_email === 1);
      setShowActivity(json.profile.show_activity === 1);
    }
  }

  async function fetchTokens() {
    const res = await fetch('/api/tokens');
    const json = await res.json();
    if (json.ok) setTokens(json.tokens.filter((t: { revoked_at: number | null }) => !t.revoked_at));
  }

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf() }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message ?? 'Ошибка');
    return json;
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      await post('/api/auth/profile', { displayName, bio, website, country, showEmail, showActivity });
      setNotice('Профиль сохранён');
      setError('');
    } catch (err) {
      setError((err as Error).message);
      setNotice('');
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      const json = await post('/api/auth/password', { currentPassword, newPassword, passwordConfirm });
      setNotice(`Пароль изменён. Завершено чужих сессий: ${json.revoked_sessions}`);
      setError('');
      setCurrentPassword(''); setNewPassword(''); setPasswordConfirm('');
      if (user.mustChangePassword) router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setNotice('');
    }
  }

  async function totpSetup() {
    try {
      const json = await post('/api/auth/2fa', { action: 'setup' });
      setTotpSecret(json.secret);
      setTotpOtpauth(json.otpauth_url);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function totpEnable() {
    try {
      const json = await post('/api/auth/2fa', { action: 'enable', code: totpCode });
      setBackupCodes(json.backup_codes);
      setNotice('2FA включена. Сохраните резервные коды!');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function totpDisable() {
    try {
      await post('/api/auth/2fa', { action: 'disable', password: disablePassword });
      setNotice('2FA отключена');
      setDisablePassword('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function createToken(e: React.FormEvent) {
    e.preventDefault();
    try {
      const json = await post('/api/tokens', { name: tokenName, scopes: tokenScopes });
      setNewToken(json.token);
      fetchTokens();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function deleteAccount() {
    try {
      const json = await post('/api/auth/delete-account', { action: 'request', password: delPassword, confirmWord: delWord });
      setNotice(json.message);
      setError('');
    } catch (err) {
      setError((err as Error).message);
      setNotice('');
    }
  }

  const TABS = [
    ['profile', 'Профиль'],
    ['security', 'Безопасность'],
    ['totp', 'Двухфакторная'],
    ['api', 'API-токены'],
    ['danger', 'Опасная зона'],
  ] as const;

  return (
    <div className="max-w-2xl">
      <h1 className="font-head text-2xl font-bold mb-4">Настройки</h1>
      {user.mustChangePassword ? (
        <div className="card p-4 mb-4" style={{ borderColor: 'rgba(251,191,36,0.5)' }}>
          <p className="text-warn text-sm">Администрация требует сменить пароль при первом входе. Перейдите на вкладку «Безопасность».</p>
        </div>
      ) : null}
      <div className="flex gap-1 flex-wrap mb-4">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {notice ? <p className="text-ok text-sm mb-3">{notice}</p> : null}
      {error ? <p className="error-text mb-3">{error}</p> : null}

      {tab === 'profile' && (
        <form onSubmit={saveProfile} className="card p-6 space-y-4">
          <div><label className="label" htmlFor="s-name">Отображаемое имя</label><input id="s-name" className="field" value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></div>
          <div><label className="label" htmlFor="s-bio">О себе</label><textarea id="s-bio" className="field" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} /></div>
          <div className="grid md:grid-cols-2 gap-4">
            <div><label className="label" htmlFor="s-site">Сайт</label><input id="s-site" className="field" value={website} onChange={(e) => setWebsite(e.target.value)} /></div>
            <div><label className="label" htmlFor="s-country">Страна</label><input id="s-country" className="field" value={country} onChange={(e) => setCountry(e.target.value)} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showEmail} onChange={(e) => setShowEmail(e.target.checked)} />Показывать email в профиле</label>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showActivity} onChange={(e) => setShowActivity(e.target.checked)} />Показывать активность</label>
          <button type="submit" className="btn btn-primary">Сохранить профиль</button>
        </form>
      )}

      {tab === 'security' && (
        <form onSubmit={changePassword} className="card p-6 space-y-4">
          <div><label className="label" htmlFor="s-cur">Текущий пароль</label><input id="s-cur" type="password" className="field" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div>
          <div><label className="label" htmlFor="s-new">Новый пароль</label><input id="s-new" type="password" className="field" autoComplete="new-password" minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /><p className="hint">Минимум 10 символов.</p></div>
          <div><label className="label" htmlFor="s-conf">Повторите новый пароль</label><input id="s-conf" type="password" className="field" autoComplete="new-password" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} /></div>
          <button type="submit" className="btn btn-primary">Сменить пароль</button>
        </form>
      )}

      {tab === 'totp' && (
        <div className="card p-6 space-y-4">
          {user.totpEnabled ? (
            <>
              <p className="text-sm">2FA включена. Для отключения введите текущий пароль.</p>
              <div><label className="label" htmlFor="s-totp-dis">Пароль</label><input id="s-totp-dis" type="password" className="field" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} /></div>
              <button type="button" className="btn btn-danger" onClick={totpDisable}>Отключить 2FA</button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">Двухфакторная защита (TOTP). Для администраторов настоятельно рекомендуется.</p>
              {!totpSecret ? (
                <button type="button" className="btn btn-primary" onClick={totpSetup}>Начать настройку</button>
              ) : (
                <>
                  <p className="text-sm">Секрет: <span className="mono select-all">{totpSecret}</span></p>
                  {totpOtpauth ? <p className="text-muted text-xs break-all">{totpOtpauth}</p> : null}
                  <p className="hint">Добавьте секрет в Google Authenticator / Aegis / 1Password, затем введите текущий 6-значный код.</p>
                  <div className="flex gap-2">
                    <input className="field mono max-w-[160px]" inputMode="numeric" placeholder="000000" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
                    <button type="button" className="btn btn-primary" onClick={totpEnable}>Подтвердить</button>
                  </div>
                </>
              )}
              {backupCodes.length > 0 ? (
                <div className="card p-4" style={{ borderColor: 'rgba(251,191,36,0.5)' }}>
                  <p className="text-warn text-sm mb-2">Резервные коды (показываются один раз):</p>
                  <div className="grid grid-cols-2 gap-1 mono text-sm">{backupCodes.map((c) => <span key={c}>{c}</span>)}</div>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}

      {tab === 'api' && (
        <div className="card p-6 space-y-4">
          <p className="text-sm text-muted">Токены для <a className="link" href="/docs/api">публичного API</a>. Показываются один раз.</p>
          <form onSubmit={createToken} className="flex gap-2 flex-wrap">
            <input className="field max-w-[200px]" value={tokenName} onChange={(e) => setTokenName(e.target.value)} aria-label="Имя токена" />
            <select className="field max-w-[200px]" value={tokenScopes} onChange={(e) => setTokenScopes(e.target.value)} aria-label="Скоупы">
              <option value="read">read</option>
              <option value="read,upload">read + upload</option>
              <option value="read,upload,download">read + upload + download</option>
            </select>
            <button type="submit" className="btn btn-primary">Создать токен</button>
          </form>
          {newToken ? (
            <div className="card p-4" style={{ borderColor: 'rgba(251,191,36,0.5)' }}>
              <p className="text-warn text-sm mb-1">Скопируйте сейчас — больше не покажем:</p>
              <p className="mono text-sm select-all break-all">{newToken}</p>
            </div>
          ) : null}
          {tokens.length > 0 ? (
            <ul className="text-sm space-y-1">
              {tokens.map((t) => (
                <li key={t.id} className="flex justify-between">
                  <span>{t.name} <span className="text-muted text-xs">({t.scopes})</span></span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await fetch('/api/tokens', { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf() }, body: JSON.stringify({ id: t.id }) }); fetchTokens(); }}>Отозвать</button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}

      {tab === 'danger' && (
        <div className="space-y-4">
          <div className="card p-6">
            <h3 className="font-head font-semibold mb-1">Экспорт моих данных</h3>
            <p className="text-muted text-sm mb-3">JSON со всеми вашими данными: профиль, задачи, жалобы, сессии.</p>
            <a className="btn btn-secondary" href="/api/auth/export" download="subtitrum-export.json">Скачать экспорт</a>
          </div>
          <div className="card p-6" style={{ borderColor: 'rgba(251,113,133,0.4)' }}>
            <h3 className="font-head font-semibold mb-1 text-danger">Удаление аккаунта</h3>
            <p className="text-muted text-sm mb-3">Аккаунт удаляется через 7 дней. До этого можно отменить. Пароль + слово DELETE.</p>
            <div className="space-y-2">
              <input type="password" className="field" placeholder="Текущий пароль" value={delPassword} onChange={(e) => setDelPassword(e.target.value)} />
              <input className="field mono" placeholder="DELETE" value={delWord} onChange={(e) => setDelWord(e.target.value)} />
              <button type="button" className="btn btn-danger" onClick={deleteAccount} disabled={!delPassword || delWord !== 'DELETE'}>Запросить удаление</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
