import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import Badge from '@/components/ui/Badge';

export const dynamic = 'force-dynamic';

export default async function ModerationUsersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePageRole('moderator', '/moderation/users');
  const params = await searchParams;
  const q = (params.q ?? '').slice(0, 60);
  const db = getDb();
  const like = `%${q}%`;
  const rows = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.email, u.role, u.status, u.created_at, u.last_login_at,
      (SELECT COUNT(*) FROM transcription_jobs j WHERE j.user_id = u.id) AS jobs,
      (SELECT COUNT(*) FROM reports r WHERE r.target_type = 'user' AND r.target_id = u.id AND r.status != 'rejected') AS reports
    FROM users u
    ${q ? 'WHERE u.email LIKE ? OR u.username LIKE ? OR u.display_name LIKE ?' : ''}
    ORDER BY u.created_at DESC LIMIT 50
  `).all(...(q ? [like, like, like] : []), ) as Array<Record<string, unknown>>;

  return (
    <div>
      <form action="/moderation/users" method="get" className="flex gap-2 mb-4 max-w-md">
        <input type="search" name="q" defaultValue={q} className="field" placeholder="Поиск по email, имени, id…" aria-label="Поиск пользователей" />
        <button type="submit" className="btn btn-secondary">Найти</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="table-row border-b">
              <th className="th">Пользователь</th>
              <th className="th">Роль</th>
              <th className="th">Статус</th>
              <th className="th">Задач</th>
              <th className="th">Жалоб</th>
              <th className="th">Регистрация</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={String(u.id)} className="table-row border-b">
                <td className="td">
                  <span className="font-medium">{String(u.display_name)}</span>
                  <span className="text-muted text-xs ml-2">@{String(u.username)}</span>
                  <span className="mono text-xs text-muted block">{String(u.email)}</span>
                </td>
                <td className="td"><span className="badge badge-accent">{String(u.role)}</span></td>
                <td className="td"><Badge status={String(u.status)} /></td>
                <td className="td mono">{String(u.jobs)}</td>
                <td className="td mono">{Number(u.reports) > 0 ? <span className="text-danger">{String(u.reports)}</span> : '0'}</td>
                <td className="td text-muted text-xs">{new Date(Number(u.created_at)).toLocaleDateString('ru-RU')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint mt-3">Модератор видит базовую статистику. Управление ролями и удаление — только в админке.</p>
    </div>
  );
}
