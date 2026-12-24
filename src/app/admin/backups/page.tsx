import { requirePageRole } from '@/lib/auth/page-guard';
import BackupsClient from '@/components/admin/BackupsClient';

export const dynamic = 'force-dynamic';

export default async function AdminBackupsPage() {
  await requirePageRole('admin', '/admin/backups');
  return <BackupsClient />;
}
