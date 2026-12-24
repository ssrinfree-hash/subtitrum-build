import Link from 'next/link';
import { notFound } from 'next/navigation';
import { titleBySlug, episodesForTitle, approvedSubtitlesForEpisode } from '@/lib/data/public';
import Badge from '@/components/ui/Badge';
import ReportButton from '@/components/public/ReportButton';
import type { Metadata } from 'next';

export const revalidate = 30;

const FORMAT_LABEL: Record<string, string> = { srt: 'SRT', vtt: 'WebVTT', ass: 'ASS', txt: 'TXT', json: 'JSON' };

export async function generateMetadata({ params }: { params: Promise<{ slug: string; episode: string }> }): Promise<Metadata> {
  const { slug, episode } = await params;
  const t = titleBySlug(slug);
  return { title: `${t ? String(t.name_ru) : slug} — ${episode}`, robots: { index: false } };
}

function parseEp(ep: string): { season: number; number: number } | null {
  const m = ep.match(/^s(\d+)e(\d+)$/i);
  if (!m) return null;
  return { season: parseInt(m[1]!, 10), number: parseInt(m[2]!, 10) };
}

export default async function EpisodePage({ params }: { params: Promise<{ slug: string; episode: string }> }) {
  const { slug, episode } = await params;
  const title = titleBySlug(slug);
  if (!title) notFound();
  const parsed = parseEp(episode);
  if (!parsed) notFound();
  const episodes = episodesForTitle(String(title.id));
  const ep = episodes.find((e) => Number(e.season) === parsed.season && Number(e.episode_number) === parsed.number);
  if (!ep) notFound();
  const subs = approvedSubtitlesForEpisode(String(ep.id));

  return (
    <div className="mx-auto max-w-shell px-4 py-10">
      <nav className="text-sm text-muted mb-4" aria-label="Навигация">
        <Link className="link" href="/catalog">Каталог</Link> / <Link className="link" href={`/catalog/${slug}`}>{String(title.name_ru)}</Link> / <span className="mono">{episode}</span>
      </nav>

      <div className="card p-6 mb-6">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-head text-2xl font-bold">{String(title.name_ru)}</h1>
          <span className="mono text-accent text-lg">{episode}</span>
        </div>
        {ep.name ? <p className="text-muted mt-1">{String(ep.name)}</p> : null}
        <p className="text-muted text-sm mt-3">
          Субтитры на языке оригинала (без перевода). Кодировка UTF-8 без BOM.
        </p>
      </div>

      <h2 className="font-head text-lg font-semibold mb-3">Доступные субтитры</h2>
      {subs.length === 0 ? (
        <div className="card p-6 text-muted text-sm">Для этого эпизода ещё нет одобренных субтитров.</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {subs.map((s) => (
            <div key={s.id} className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <Badge status="published" />
                <span className="badge badge-accent">{s.language}</span>
              </div>
              <p className="text-sm text-muted mb-1">
                реплик: <span className="mono">{s.cue_count ?? '—'}</span>
              </p>
              <p className="text-sm text-muted mb-3">
                автор: <Link className="link" href={`/u/${s.author_username}`}>{s.author_name}</Link>
                {s.published_at ? <span className="ml-2 text-xs">опубликовано {new Date(Number(s.published_at)).toLocaleDateString('ru-RU')}</span> : null}
              </p>
              <div className="flex gap-2 flex-wrap">
                {['srt', 'vtt', 'ass', 'txt', 'json'].map((f) => (
                  <a key={f} href={`/api/subtitles/${s.id}/download?format=${f}`} className="btn btn-secondary btn-sm" download>
                    {FORMAT_LABEL[f]}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6">
        <ReportButton targetType="title" targetId={String(title.id)} />
      </div>
    </div>
  );
}
