import { requirePageUser } from '@/lib/auth/page-guard';
import { listNotifications, unreadCount } from '@/lib/notifications';
import { getDb } from '@/db';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const user = await requirePageUser('/dashboard/notifications');
  const items = listNotifications(user.id, 50);
  const unread = unreadCount(user.id);
  getDb().prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(Date.now(), user.id);

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-head text-2xl font-bold">Уведомления</h1>
        {unread > 0 ? <span className="badge badge-warn">{unread} новых</span> : null}
      </div>
      {items.length === 0 ? (
        <p className="text-muted text-sm">Уведомлений нет. Здесь появятся результаты модерации, ответы на жалобы и системные сообщения.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id} className={`card p-4 ${n.read_at ? '' : 'border-accent/40'}`}>
              <div className="flex items-center justify-between mb-1">
                <p className="font-medium text-sm">{n.title}</p>
                <span className="text-muted text-xs">{new Date(Number(n.created_at)).toLocaleString('ru-RU')}</span>
              </div>
              <p className="text-muted text-sm">{n.body}</p>
              {n.link ? <Link className="link text-sm mt-1 inline-block" href={n.link}>Открыть →</Link> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
