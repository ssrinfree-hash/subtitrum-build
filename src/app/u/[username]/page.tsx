import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db';

export const dynamic = 'force-dynamic';

export default async function ProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const db = getDb();
  const u = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role, u.created_at, p.bio, p.website, p.country, p.show_email, p.show_activity
    FROM users u JOIN profiles p ON p.user_id = u.id
    WHERE u.username = ? AND u.status = 'active'
  `).get(username.toLowerCase()) as Record<string, unknown> | undefined;
  if (!u) notFound();

  const subs = db.prepare(`
    SELECT a.id, a.language, a.cue_count, a.published_at, j.title_name, t.slug, j.season, j.episode_number
    FROM subtitle_assets a JOIN transcription_jobs j ON j.id = a.job_id
    LEFT JOIN titles t ON t.id = j.title_id
    WHERE j.user_id = ? AND a.status = 'approved' AND (j.visibility = 'public' OR j.visibility = 'link')
    ORDER BY a.published_at DESC LIMIT 20
  `).all(String(u.id)) as Array<Record<string, unknown>>;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <div className="card p-6 mb-6 flex items-start gap-4">
        <div className="w-14 h-14 rounded-full shrink-0" style={{ background: 'linear-gradient(135deg, var(--accent2), var(--violet))' }} aria-hidden="true" />
        <div className="min-w-0">
          <h1 className="font-head text-2xl font-bold">{String(u.display_name)}</h1>
          <p className="text-muted text-sm">@{String(u.username)} · {String(u.role)} · с {new Date(Number(u.created_at)).toLocaleDateString('ru-RU')}</p>
          {u.website ? <p className="text-sm mt-1"><a className="link" href={String(u.website)} rel="noreferrer nofollow">{String(u.website)}</a></p> : null}
          {u.bio ? <p className="text-muted text-sm mt-2" style={{ lineHeight: 1.65 }}>{String(u.bio)}</p> : null}
        </div>
      </div>

      <h2 className="font-head text-lg font-semibold mb-3">Публикации</h2>
      {subs.length === 0 ? (
        <p className="text-muted text-sm">Публичных работ пока нет.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {subs.map((s, i) => (
            <Link key={i} href={s.slug ? `/catalog/${String(s.slug)}/s${String(s.season).padStart(2, '0')}e${String(s.episode_number).padStart(2, '0')}` : '/catalog'} className="card card-hover p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="badge badge-accent">{String(s.language)}</span>
                <span className="mono text-xs text-muted">{s.season != null && s.episode_number != null ? `s${String(s.season).padStart(2, '0')}e${String(s.episode_number).padStart(2, '0')}` : ''}</span>
              </div>
              <p className="text-sm truncate">{s.title_name ? String(s.title_name) : String(s.slug ?? '')}</p>
              <p className="text-muted text-xs mt-1">{s.cue_count ? `${s.cue_count} реплик` : ''}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
