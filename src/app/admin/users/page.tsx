import Link from 'next/link';
import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';
import Pagination from '@/components/ui/Pagination';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string }> }) {
  await requirePageRole('admin', '/admin/users');
  const params = await searchParams;
  const q = (params.q ?? '').slice(0, 60);
  const role = params.role ?? '';
  const status = params.status ?? '';
  const page = Math.max(1, parseInt(params.page ?? '1', 10) || 1);
  const perPage = 20;
  const db = getDb();

  const where: string[] = ["status != 'deleted' OR deleted_at IS NOT NULL"];
  const args: string[] = [];
  if (q) { where.push('(email LIKE ? OR username LIKE ? OR display_name LIKE ? OR id LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  if (role) { where.push('role = ?'); args.push(role); }
  if (status) { where.push('status = ?'); args.push(status); }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM users ${whereSql}`).get(...args) as { c: number }).c;
  const rows = db.prepare(`
    SELECT u.*, (SELECT COUNT(*) FROM transcription_jobs j WHERE j.user_id = u.id) AS jobs,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS sessions
    FROM users u ${whereSql} ORDER BY u.created_at DESC LIMIT ? OFFSET ?
  `).all(Date.now(), ...args, perPage, (page - 1) * perPage) as Array<Record<string, unknown>>;

  return (
    <div>
      <div className="flex gap-2 flex-wrap mb-4">
        <form action="/admin/users" method="get" className="flex gap-2 flex-1 max-w-md">
          <input type="search" name="q" defaultValue={q} className="field" placeholder="email, id, имя…" aria-label="Поиск пользователя" />
          <input type="hidden" name="role" value={role} /><input type="hidden" name="status" value={status} />
          <button type="submit" className="btn btn-secondary">Найти</button>
        </form>
        <form action="/admin/users" method="get" className="flex gap-2">
          <select name="role" defaultValue={role} className="field" aria-label="Фильтр по роли">
            <option value="">все роли</option>
            {['user', 'trusted', 'moderator', 'admin', 'owner'].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select name="status" defaultValue={status} className="field" aria-label="Фильтр по статусу">
            <option value="">все статусы</option>
            {['active', 'banned', 'frozen', 'deleted'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="submit" className="btn btn-secondary">Фильтр</button>
        </form>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b">
              <th className="th">Пользователь</th>
              <th className="th">Роль</th>
              <th className="th">Статус</th>
              <th className="th">Задач</th>
              <th className="th">Сессий</th>
              <th className="th">Последний вход</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={String(u.id)} className="table-row border-b">
                <td className="td">
                  <Link className="link font-medium" href={`/admin/users/${u.id}`}>{String(u.display_name)}</Link>
                  <span className="text-muted text-xs ml-1">@{String(u.username)}</span>
                  <span className="mono text-xs text-muted block">{String(u.email)}</span>
                </td>
                <td className="td"><span className="badge badge-accent">{String(u.role)}</span></td>
                <td className="td"><Badge status={String(u.status)} /></td>
                <td className="td mono">{String(u.jobs)}</td>
                <td className="td mono">{String(u.sessions)}</td>
                <td className="td text-muted text-xs">{u.last_login_at ? new Date(Number(u.last_login_at)).toLocaleString('ru-RU') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} perPage={perPage} total={total} basePath="/admin/users" query={{ q, role, status }} />
    </div>
  );
}
