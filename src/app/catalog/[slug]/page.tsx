import Link from 'next/link';
import { notFound } from 'next/navigation';
import { titleBySlug, episodesForTitle } from '@/lib/data/public';
import type { Metadata } from 'next';

export const revalidate = 30;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = titleBySlug(slug);
  if (!t) return { title: 'Тайтл не найден' };
  return {
    title: String(t.name_ru),
    description: `Оригинальные субтитры для «${String(t.name_ru)}». Язык оригинала, точные тайминги, без перевода.`,
  };
}

export default async function TitlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = titleBySlug(slug);
  if (!title) notFound();
  const episodes = episodesForTitle(String(title.id));

  return (
    <div className="mx-auto max-w-shell px-4 py-10">
      <nav className="text-sm text-muted mb-4" aria-label="Навигация">
        <Link className="link" href="/catalog">Каталог</Link> / {String(title.name_ru)}
      </nav>
      <div className="flex flex-wrap items-baseline gap-3 mb-2">
        <h1 className="font-head text-3xl font-bold">{String(title.name_ru)}</h1>
        <span className="badge badge-muted">{String(title.type)}</span>
        {title.year ? <span className="text-muted">{String(title.year)}</span> : null}
      </div>
      {title.name_original ? <p className="text-muted mb-4">{String(title.name_original)}</p> : <div className="mb-4" />}
      {title.description ? (
        <p className="text-muted max-w-3xl mb-8" style={{ lineHeight: 1.7 }}>{String(title.description)}</p>
      ) : (
        <p className="text-muted max-w-3xl mb-8" style={{ lineHeight: 1.7 }}>
          Субтитры на языке оригинала. Выберите эпизод, чтобы скачать SRT, VTT, ASS или TXT.
        </p>
      )}

      <h2 className="font-head text-xl font-semibold mb-4">Эпизоды</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {episodes.map((e) => {
          const href = `/catalog/${slug}/s${String(e.season).padStart(2, '0')}e${String(e.episode_number).padStart(2, '0')}`;
          return (
            <Link key={String(e.id)} href={href} className="card card-hover p-4 flex items-center justify-between">
              <div>
                <span className="mono text-accent">s{String(e.season).padStart(2, '0')}e{String(e.episode_number).padStart(2, '0')}</span>
                {e.name ? <span className="ml-2 text-sm">{String(e.name)}</span> : null}
              </div>
              <span className={`badge ${Number(e.subtitle_count) > 0 ? 'badge-ok' : 'badge-muted'}`}>
                {Number(e.subtitle_count) > 0 ? `${e.subtitle_count} субт.` : 'нет'}
              </span>
            </Link>
          );
        })}
        {episodes.length === 0 && (
          <p className="text-muted">Эпизоды ещё не опубликованы. Они появятся после одобрения первой задачи.</p>
        )}
      </div>
    </div>
  );
}
