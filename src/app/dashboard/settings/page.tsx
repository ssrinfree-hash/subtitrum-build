import { requirePageUser } from '@/lib/auth/page-guard';
import SettingsClient from '@/components/dashboard/SettingsClient';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await requirePageUser('/dashboard/settings');
  return (
    <SettingsClient
      user={{
        username: user.username,
        displayName: user.displayName,
        email: user.email,
        totpEnabled: user.totpEnabled,
        mustChangePassword: user.mustChangePassword,
      }}
    />
  );
}
