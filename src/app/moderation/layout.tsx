import Link from 'next/link';
import { requirePageRole } from '@/lib/auth/page-guard';
import { unreadCount } from '@/lib/notifications';

const NAV = [
  { href: '/moderation', label: 'Очередь' },
  { href: '/moderation/reports', label: 'Жалобы' },
  { href: '/moderation/users', label: 'Пользователи' },
];

export default async function ModerationLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole('moderator', '/moderation');
  const unread = unreadCount(user.id);

  return (
    <div className="mx-auto max-w-shell px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="font-head text-2xl font-bold">Модерация</h1>
        <nav className="flex gap-1" aria-label="Разделы модерации">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="btn btn-secondary btn-sm">{n.label}</Link>
          ))}
          {unread > 0 ? <Link href="/dashboard/notifications" className="btn btn-ghost btn-sm">Уведомления ({unread})</Link> : null}
        </nav>
      </div>
      {children}
    </div>
  );
}
