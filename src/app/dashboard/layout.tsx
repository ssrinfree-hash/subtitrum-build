import Link from 'next/link';
import { requirePageUser } from '@/lib/auth/page-guard';
import { roleLevel } from '@/lib/auth/session';
import type { SessionUser } from '@/lib/auth/session';

const NAV: Array<{ href: string; label: string; minLevel: number }> = [
  { href: '/dashboard', label: 'Обзор', minLevel: 0 },
  { href: '/dashboard/uploads', label: 'Мои загрузки', minLevel: 0 },
  { href: '/dashboard/subtitles', label: 'Мои субтитры', minLevel: 0 },
  { href: '/dashboard/notifications', label: 'Уведомления', minLevel: 0 },
  { href: '/dashboard/sessions', label: 'Сессии', minLevel: 0 },
  { href: '/dashboard/settings', label: 'Настройки', minLevel: 0 },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user: SessionUser = await requirePageUser('/dashboard');
  const level = roleLevel(user.role);

  return (
    <div className="mx-auto max-w-shell px-4 py-8 grid gap-6 lg:grid-cols-[200px_1fr]">
      <aside>
        <div className="card p-4 mb-3">
          <p className="font-medium truncate">{user.displayName}</p>
          <p className="text-muted text-xs">@{user.username}</p>
          <span className="badge badge-accent mt-2">{user.role}</span>
        </div>
        <nav className="flex lg:flex-col flex-wrap gap-1 text-sm" aria-label="Кабинет">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 rounded-btn text-muted hover:text-txt hover:bg-white/5 transition-colors">
              {n.label}
            </Link>
          ))}
          {level >= 30 && <Link href="/moderation" className="px-3 py-2 rounded-btn text-warn hover:bg-white/5">Модерация →</Link>}
          {level >= 40 && <Link href="/admin" className="px-3 py-2 rounded-btn text-violet hover:bg-white/5">Админка →</Link>}
          <Link href="/dashboard/uploads/new" className="btn btn-primary btn-sm mt-2">+ Новая задача</Link>
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
