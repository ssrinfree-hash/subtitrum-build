import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import AnnouncementsClient from '@/components/admin/AnnouncementsClient';

export const dynamic = 'force-dynamic';

export default async function AdminAnnouncementsPage() {
  await requirePageRole('admin', '/admin/announcements');
  const rows = getDb().prepare('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50').all() as Array<Record<string, unknown>>;
  return <AnnouncementsClient initial={rows} />;
}
