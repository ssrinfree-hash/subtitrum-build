import { notFound } from 'next/navigation';
import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';
import AdminUserActions from '@/components/admin/AdminUserActions';

export const dynamic = 'force-dynamic';

export default async function AdminUserDetail({ params }: { params: Promise<{ id: string }> }) {
  await requirePageRole('admin', '/admin/users');
  const { id } = await params;
  const db = getDb();
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!u) notFound();
  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(id) as Record<string, unknown> | undefined;
  const jobs = db.prepare(`SELECT public_id, title_name, status, created_at FROM transcription_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`).all(id) as Array<Record<string, unknown>>;
  const sessions = db.prepare('SELECT id, created_at, expires_at, ip_hash FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC LIMIT 10').all(id, Date.now()) as Array<Record<string, unknown>>;
  const reports = db.prepare(`SELECT id, reason, status, created_at FROM reports WHERE target_type = 'user' AND target_id = ? ORDER BY created_at DESC LIMIT 10`).all(id) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <div className="flex items-center gap-3 mb-3">
          <h1 className="font-head text-xl font-bold">{String(u.display_name)}</h1>
          <span className="badge badge-accent">{String(u.role)}</span>
          <Badge status={String(u.status)} />
        </div>
        <dl className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
          <div><dt className="text-muted text-xs">Email</dt><dd className="mono">{String(u.email)}</dd></div>
          <div><dt className="text-muted text-xs">Username</dt><dd>@{String(u.username)}</dd></div>
          <div><dt className="text-muted text-xs">Регистрация</dt><dd>{new Date(Number(u.created_at)).toLocaleString('ru-RU')}</dd></div>
          <div><dt className="text-muted text-xs">Последний вход</dt><dd>{u.last_login_at ? new Date(Number(u.last_login_at)).toLocaleString('ru-RU') : '—'}</dd></div>
          <div><dt className="text-muted text-xs">Неудачных входов</dt><dd className="mono">{String(u.failed_login_count)}</dd></div>
          <div><dt className="text-muted text-xs">2FA</dt><dd>{Number(u.totp_enabled) === 1 ? 'включена' : 'выключена'}</dd></div>
          <div><dt className="text-muted text-xs">Заблокирован до</dt><dd>{u.ban_until ? new Date(Number(u.ban_until)).toLocaleString('ru-RU') : '—'}</dd></div>
          <div><dt className="text-muted text-xs">Причина бана</dt><dd>{u.ban_reason ? String(u.ban_reason) : '—'}</dd></div>
          <div><dt className="text-muted text-xs">Страна</dt><dd>{profile?.country ? String(profile.country) : '—'}</dd></div>
        </dl>
        {u.admin_note ? <p className="hint mt-3">Примечание: {String(u.admin_note)}</p> : null}
      </div>

      <AdminUserActions userId={String(u.id)} currentRole={String(u.role)} />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <h2 className="font-head font-semibold mb-2">Последние задачи</h2>
          <ul className="text-sm space-y-1">
            {jobs.map((j) => (
              <li key={String(j.public_id)} className="flex justify-between">
                <span className="mono text-xs">{String(j.public_id)}</span>
                <Badge status={String(j.status)} />
              </li>
            ))}
            {jobs.length === 0 && <li className="text-muted">Нет задач.</li>}
          </ul>
        </div>
        <div className="card p-5">
          <h2 className="font-head font-semibold mb-2">Сессии и жалобы</h2>
          <p className="text-muted text-xs mb-1">Активных сессий: {sessions.length}</p>
          <ul className="text-xs text-muted space-y-0.5 mb-3">
            {sessions.slice(0, 5).map((s) => (
              <li key={String(s.id)} className="mono">ip:{String(s.ip_hash)} · {new Date(Number(s.created_at)).toLocaleDateString('ru-RU')}</li>
            ))}
          </ul>
          <p className="text-muted text-xs mb-1">Жалоб на пользователя: {reports.length}</p>
        </div>
      </div>
    </div>
  );
}
