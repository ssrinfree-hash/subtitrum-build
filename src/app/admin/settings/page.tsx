import { requirePageRole } from '@/lib/auth/page-guard';
import { allSettings } from '@/lib/settings';
import SettingsForm from '@/components/admin/SettingsForm';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  await requirePageRole('admin', '/admin/settings');
  const settings = allSettings();
  return <SettingsForm initial={settings} />;
}
