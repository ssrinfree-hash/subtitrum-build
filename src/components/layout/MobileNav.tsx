'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = (role: string) => {
  const items = [
    { href: '/', label: 'Главная', icon: 'M3 11l9-8 9 8M5 10v10h14V10' },
    { href: '/catalog', label: 'Каталог', icon: 'M4 5h16M4 12h16M4 19h10' },
    { href: '/dashboard/uploads/new', label: 'Загрузка', icon: 'M12 16V4m0 0L7 9m5-5l5 5M5 20h14' },
    { href: '/dashboard', label: 'Задачи', icon: 'M4 6h16M4 12h16M4 18h16' },
    { href: '/dashboard/settings', label: 'Профиль', icon: 'M12 12a4 4 0 100-8 4 4 0 000 8zm-7 8a7 7 0 0114 0' },
  ];
  return items;
};

export default function MobileNav({ user }: { user: { role: string } | null }) {
  const pathname = usePathname();
  void user;
  return (
    <nav
      aria-label="Мобильная навигация"
      className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t"
      style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--bg) 92%, transparent)', backdropFilter: 'blur(8px)' }}
    >
      <ul className="grid grid-cols-5 h-14">
        {ITEMS('').map((it) => {
          const active = it.href === '/' ? pathname === '/' : pathname.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] ${active ? 'text-accent' : 'text-muted'}`}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={it.icon} />
                </svg>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
