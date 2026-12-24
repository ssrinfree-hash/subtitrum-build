import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import FlagsClient from '@/components/admin/FlagsClient';

export const dynamic = 'force-dynamic';

export default async function AdminFlagsPage() {
  await requirePageRole('admin', '/admin/feature-flags');
  const rows = getDb().prepare('SELECT * FROM feature_flags ORDER BY key').all() as Array<Record<string, unknown>>;
  return <FlagsClient initial={rows} />;
}
