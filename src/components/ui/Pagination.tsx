import Link from 'next/link';

export default function Pagination({
  page,
  perPage,
  total,
  basePath,
  query = {},
}: {
  page: number;
  perPage: number;
  total: number;
  basePath: string;
  query?: Record<string, string>;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (pages <= 1) return null;
  const mk = (p: number) => {
    const params = new URLSearchParams({ ...query, page: String(p) });
    return `${basePath}?${params.toString()}`;
  };
  const window: number[] = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p++) window.push(p);

  return (
    <nav className="flex items-center gap-1 mt-4 flex-wrap" aria-label="Пагинация">
      {page > 1 && <Link href={mk(page - 1)} className="btn btn-secondary btn-sm">← Назад</Link>}
      {window[0]! > 1 && <span className="px-2 text-muted">…</span>}
      {window.map((p) => (
        <Link
          key={p}
          href={mk(p)}
          className={`btn btn-sm ${p === page ? 'btn-primary' : 'btn-ghost'}`}
          aria-current={p === page ? 'page' : undefined}
        >
          {p}
        </Link>
      ))}
      {window[window.length - 1]! < pages && <span className="px-2 text-muted">…</span>}
      {page < pages && <Link href={mk(page + 1)} className="btn btn-secondary btn-sm">Вперёд →</Link>}
      <span className="text-xs text-muted ml-2">{total} всего</span>
    </nav>
  );
}
