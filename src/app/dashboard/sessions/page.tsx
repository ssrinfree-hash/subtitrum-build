import { requirePageUser } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import SessionsClient from '@/components/dashboard/SessionsClient';

export const dynamic = 'force-dynamic';

export default async function SessionsPage() {
  const user = await requirePageUser('/dashboard/sessions');
  const rows = getDb().prepare(`
    SELECT id, remember, created_at, last_seen_at, expires_at FROM sessions
    WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
    ORDER BY last_seen_at DESC
  `).all(user.id, Date.now()) as Array<{ id: string; remember: number; created_at: number; last_seen_at: number; expires_at: number }>;

  return (
    <div className="max-w-2xl">
      <h1 className="font-head text-2xl font-bold mb-2">Активные сессии</h1>
      <p className="text-muted text-sm mb-6">Устройства, с которых вы вошли. IP отображается хэшем — мы не храним адреса в открытом виде.</p>
      <SessionsClient sessions={rows.map((r) => ({ ...r, current: r.id === user.sessionId }))} />
    </div>
  );
}
