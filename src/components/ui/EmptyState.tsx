import Link from 'next/link';

/** Пустое состояние: понятный текст, одна основная кнопка, линия-иллюстрация. */
export default function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="card p-10 text-center">
      <svg width="72" height="48" viewBox="0 0 72 48" fill="none" aria-hidden="true" className="mx-auto mb-4 opacity-70">
        <rect x="4" y="10" width="64" height="28" rx="6" stroke="var(--muted)" strokeWidth="1.5" />
        <path d="M14 24h44" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M20 30h24" stroke="var(--muted)" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
        <circle cx="36" cy="8" r="2" fill="var(--accent)" />
      </svg>
      <h3 className="font-head text-lg font-semibold mb-1">{title}</h3>
      <p className="text-muted text-sm max-w-md mx-auto mb-5">{description}</p>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className="btn btn-primary">{actionLabel}</Link>
      ) : null}
    </div>
  );
}
