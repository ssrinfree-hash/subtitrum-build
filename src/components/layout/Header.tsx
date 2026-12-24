import Link from 'next/link';
import Logo from './Logo';
import type { SessionUser } from '@/lib/auth/session';

const NAV = [
  { href: '/', label: 'Главная' },
  { href: '/catalog', label: 'Каталог' },
  { href: '/docs', label: 'Документация' },
  { href: '/status', label: 'Статус' },
];

export default function Header({ user }: { user: SessionUser | null }) {
  return (
    <header className="sticky top-0 z-40 border-b backdrop-blur-md" style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--bg) 78%, transparent)' }}>
      <div className="mx-auto max-w-shell px-4 h-[72px] hidden md:flex items-center gap-6">
        <Link href="/" aria-label="Субтитрум — на главную"><Logo /></Link>
        <nav className="flex items-center gap-1 text-sm ml-2" aria-label="Основная навигация">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 rounded-btn text-muted hover:text-txt hover:bg-white/5 transition-colors">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <>
              <Link href="/dashboard/uploads/new" className="btn btn-primary btn-sm">Загрузить</Link>
              <Link href="/dashboard" className="btn btn-secondary btn-sm">Кабинет</Link>
              {(user.role === 'moderator' || user.role === 'admin' || user.role === 'owner') && (
                <Link href="/moderation" className="btn btn-ghost btn-sm">Модерация</Link>
              )}
              {(user.role === 'admin' || user.role === 'owner') && (
                <Link href="/admin" className="btn btn-ghost btn-sm">Админка</Link>
              )}
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">Вход</Link>
              <Link href="/register" className="btn btn-primary btn-sm">Регистрация</Link>
            </>
          )}
        </div>
      </div>
      {/* мобильный верх: логотип + профиль */}
      <div className="flex md:hidden items-center justify-between h-[64px] px-4">
        <Link href="/" aria-label="Субтитрум"><Logo /></Link>
        {user ? (
          <Link href="/dashboard" className="btn btn-secondary btn-sm">Кабинет</Link>
        ) : (
          <Link href="/login" className="btn btn-primary btn-sm">Вход</Link>
        )}
      </div>
    </header>
  );
}
