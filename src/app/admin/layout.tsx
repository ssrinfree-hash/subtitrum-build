import Link from 'next/link';
import { requirePageRole } from '@/lib/auth/page-guard';
import AdminIdleLogout from '@/components/admin/AdminIdleLogout';

const NAV = [
  ['/admin', 'Дашборд'],
  ['/admin/users', 'Пользователи'],
  ['/admin/content', 'Контент'],
  ['/admin/jobs', 'Задачи'],
  ['/admin/reports', 'Жалобы'],
  ['/admin/settings', 'Настройки'],
  ['/admin/providers', 'Ключи и провайдеры'],
  ['/admin/audit', 'Аудит'],
  ['/admin/announcements', 'Объявления'],
  ['/admin/feature-flags', 'Feature flags'],
  ['/admin/backups', 'Бэкапы'],
  ['/admin/logs', 'Логи'],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageRole('admin', '/admin');
  void user;
  return (
    <div className="mx-auto max-w-shell px-4 py-8 grid gap-6 lg:grid-cols-[210px_1fr]">
      <AdminIdleLogout />
      <aside className="lg:sticky lg:top-24 self-start">
        <p className="font-head font-bold mb-1">Админ-панель</p>
        <p className="text-muted text-xs mb-3">только для персонала · не индексируется</p>
        <nav className="flex lg:flex-col flex-wrap gap-1 text-sm" aria-label="Разделы админки">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="px-3 py-2 rounded-btn text-muted hover:text-txt hover:bg-white/5 transition-colors">
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
