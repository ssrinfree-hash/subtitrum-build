import Link from 'next/link';
import { catalogTitles } from '@/lib/data/public';
import Pagination from '@/components/ui/Pagination';
import EmptyState from '@/components/ui/EmptyState';
import type { Metadata } from 'next';

export const revalidate = 30;

export const metadata: Metadata = {
  title: 'Каталог субтитров',
  description: 'Каталог тайтлов и эпизодов с оригинальными субтитрами: японский, китайский, английский.',
};

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? '1', 10) || 1);
  const q = (params.q ?? '').slice(0, 80);
  const { items, total } = catalogTitles(page, 24, q);

  return (
    <div className="mx-auto max-w-shell px-4 py-10">
      <h1 className="font-head text-3xl font-bold mb-2">Каталог</h1>
      <p className="text-muted mb-6">Тайтлы и эпизоды с оригинальными субтитрами. Никакого перевода — только язык оригинала.</p>

      <form action="/catalog" method="get" className="flex gap-2 mb-6 max-w-md">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Поиск по названию…"
          className="field"
          aria-label="Поиск по каталогу"
        />
        <button type="submit" className="btn btn-secondary">Найти</button>
      </form>

      {items.length === 0 ? (
        <EmptyState
          title="Здесь пока пусто"
          description={q ? 'По запросу ничего не найдено. Попробуйте другое название.' : 'Опубликованных тайтлов пока нет — загрузите первое видео и субтитры появятся в каталоге.'}
          actionHref="/dashboard/uploads/new"
          actionLabel="Загрузить видео"
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((t) => (
            <Link key={t.id} href={`/catalog/${t.slug}`} className="card card-hover p-5">
              <div className="flex items-start justify-between gap-2 mb-2">
                <h2 className="font-head font-semibold leading-snug">{t.name_ru}</h2>
                <span className="badge badge-muted shrink-0">{t.type}</span>
              </div>
              {t.name_original ? <p className="text-muted text-sm mb-2 truncate">{t.name_original}</p> : null}
              <div className="flex items-center gap-2 text-xs text-muted mt-3">
                {t.year ? <span>{t.year}</span> : null}
                <span>{t.episode_count} эп.</span>
                <span className="text-ok">{t.subtitle_count} субтитров</span>
              </div>
              {t.languages ? (
                <div className="flex gap-1 mt-2 flex-wrap">
                  {String(t.languages).split(',').slice(0, 4).map((l) => (
                    <span key={l} className="badge badge-accent">{l}</span>
                  ))}
                </div>
              ) : null}
            </Link>
          ))}
        </div>
      )}
      <Pagination page={page} perPage={24} total={total} basePath="/catalog" query={q ? { q } : {}} />
    </div>
  );
}
