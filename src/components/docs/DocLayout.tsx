import Link from 'next/link';
import type { ReactNode } from 'react';

/** Общий каркас страниц документации с боковой навигацией. */
const NAV = [
  { href: '/docs', label: 'Обзор' },
  { href: '/docs/transcription', label: 'Транскрипция' },
  { href: '/docs/formats', label: 'Форматы' },
  { href: '/docs/moderation', label: 'Модерация' },
  { href: '/docs/api', label: 'API' },
];

export default function DocLayout({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-shell px-4 py-10 grid gap-8 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-24 self-start">
        <p className="font-head font-bold mb-3">Документация</p>
        <nav className="flex lg:flex-col flex-wrap gap-1 text-sm" aria-label="Разделы документации">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 rounded-btn text-muted hover:text-txt hover:bg-white/5 transition-colors">
              {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      <article className="max-w-3xl">
        <h1 className="font-head text-3xl font-bold mb-3">{title}</h1>
        <p className="text-muted mb-8" style={{ lineHeight: 1.65 }}>{lead}</p>
        <div className="space-y-8 docs-body">{children}</div>
      </article>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-head text-xl font-semibold mb-3">{title}</h2>
      <div className="space-y-3 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>{children}</div>
    </section>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-btn border p-4 text-sm" style={{ borderColor: 'rgba(94,234,212,0.3)', background: 'rgba(94,234,212,0.05)', lineHeight: 1.7 }}>
      {children}
    </div>
  );
}

export function Tech({ children }: { children: ReactNode }) {
  return (
    <details className="rounded-btn border p-4 text-sm" style={{ borderColor: 'var(--line)', background: 'rgba(255,255,255,0.02)' }}>
      <summary className="cursor-pointer font-medium text-txt">Технические детали</summary>
      <div className="mt-3 text-muted" style={{ lineHeight: 1.7 }}>{children}</div>
    </details>
  );
}
