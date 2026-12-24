import { getDb } from '@/db';

/** Данные для публичных страниц: активное объявление, каталог, статусы. */

export async function activeAnnouncement(): Promise<{ title: string; body: string; level: string } | null> {
  try {
    const db = getDb();
    const row = db.prepare('SELECT title, body, level FROM announcements WHERE active = 1 ORDER BY created_at DESC LIMIT 1')
      .get() as { title: string; body: string; level: string } | undefined;
    return row ?? null;
  } catch {
    return null;
  }
}

export interface CatalogTitle {
  id: string;
  slug: string;
  name_ru: string;
  name_original: string | null;
  year: number | null;
  type: string;
  episode_count: number;
  subtitle_count: number;
  languages: string | null;
}

export function catalogTitles(page = 1, perPage = 24, q = ''): { items: CatalogTitle[]; total: number } {
  const db = getDb();
  const like = q ? `%${q}%` : null;
  const where = like ? "WHERE t.status = 'active' AND (t.name_ru LIKE ? OR t.name_original LIKE ?)" : "WHERE t.status = 'active'";
  const args = like ? [like, like] : [];
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM titles t ${where}`).get(...args) as { c: number }).c;
  const items = db.prepare(`
    SELECT t.id, t.slug, t.name_ru, t.name_original, t.year, t.type,
      (SELECT COUNT(*) FROM episodes e WHERE e.title_id = t.id AND e.status = 'active') AS episode_count,
      (SELECT COUNT(*) FROM subtitle_assets a JOIN episodes e2 ON e2.id = a.episode_id WHERE e2.title_id = t.id AND a.status = 'approved') AS subtitle_count,
      (SELECT GROUP_CONCAT(DISTINCT a.language) FROM subtitle_assets a JOIN episodes e3 ON e3.id = a.episode_id WHERE e3.title_id = t.id AND a.status = 'approved') AS languages
    FROM titles t ${where}
    ORDER BY t.created_at DESC LIMIT ? OFFSET ?
  `).all(...args, perPage, (page - 1) * perPage) as unknown as CatalogTitle[];
  return { items, total };
}

export function titleBySlug(slug: string) {
  const db = getDb();
  return db.prepare(`SELECT * FROM titles WHERE slug = ? AND status = 'active'`).get(slug) as Record<string, unknown> | undefined;
}

export function episodesForTitle(titleId: string) {
  const db = getDb();
  return db.prepare(`
    SELECT e.*, (SELECT COUNT(*) FROM subtitle_assets a WHERE a.episode_id = e.id AND a.status = 'approved') AS subtitle_count
    FROM episodes e WHERE e.title_id = ? AND e.status = 'active'
    ORDER BY e.season, e.episode_number LIMIT 500
  `).all(titleId) as Array<Record<string, unknown>>;
}

export interface PublicSubtitle {
  id: string;
  language: string;
  cue_count: number | null;
  download_count: number;
  published_at: number | null;
  job_public_id: string;
  author_name: string;
  author_username: string;
}

export function approvedSubtitlesForEpisode(episodeId: string): PublicSubtitle[] {
  const db = getDb();
  return db.prepare(`
    SELECT a.id, a.language, a.cue_count, a.download_count, a.published_at, j.public_id AS job_public_id,
           u.display_name AS author_name, u.username AS author_username
    FROM subtitle_assets a
    JOIN transcription_jobs j ON j.id = a.job_id
    JOIN users u ON u.id = j.user_id
    WHERE a.episode_id = ? AND a.status = 'approved'
    ORDER BY a.published_at DESC LIMIT 20
  `).all(episodeId) as unknown as PublicSubtitle[];
}

export async function publicStats(): Promise<{ titles: number; subtitles: number; users: number }> {
  try {
    const db = getDb();
    const titles = (db.prepare("SELECT COUNT(*) AS c FROM titles WHERE status = 'active'").get() as { c: number }).c;
    const subtitles = (db.prepare("SELECT COUNT(*) AS c FROM subtitle_assets WHERE status = 'approved'").get() as { c: number }).c;
    const users = (db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").get() as { c: number }).c;
    return { titles, subtitles, users };
  } catch {
    return { titles: 0, subtitles: 0, users: 0 };
  }
}

export interface RecentSubtitle {
  id: string;
  language: string;
  published_at: number | null;
  title_name: string | null;
  slug: string | null;
  name_ru: string | null;
  season: number | null;
  episode_number: number | null;
  author_name: string | null;
  username: string | null;
}

export async function recentApproved(limit = 8): Promise<RecentSubtitle[]> {
  try {
    const db = getDb();
    return db.prepare(`
    SELECT a.id, a.language, a.published_at, j.title_name, t.slug, t.name_ru, j.season, j.episode_number,
           u.display_name AS author_name, u.username
    FROM subtitle_assets a
    JOIN transcription_jobs j ON j.id = a.job_id
    LEFT JOIN titles t ON t.id = j.title_id
    JOIN users u ON u.id = j.user_id
    WHERE a.status = 'approved'
    ORDER BY a.published_at DESC LIMIT ?
  `).all(limit) as unknown as RecentSubtitle[];
  } catch {
    return [];
  }
}
