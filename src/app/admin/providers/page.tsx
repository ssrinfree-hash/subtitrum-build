import { requirePageRole } from '@/lib/auth/page-guard';
import { getDb } from '@/db';
import ProvidersClient, { type ProviderCredentialView } from '@/components/admin/ProvidersClient';

export const dynamic = 'force-dynamic';

export default async function AdminProvidersPage() {
  await requirePageRole('admin', '/admin/providers');
  const db = getDb();
  const rows = db.prepare('SELECT provider, key_mask, updated_by, updated_at, last_test_at, last_test_ok, last_test_message FROM provider_credentials').all() as unknown as ProviderCredentialView[];

  return (
    <div className="space-y-4">
      <div className="card p-6">
        <h1 className="font-head text-xl font-bold mb-2">Ключи и провайдеры</h1>
        <p className="text-muted text-sm">
          Ключи шифруются AES-256-GCM и хранятся в БД. Полный ключ после сохранения не показывается никогда — только маска.
          Изменение действует сразу, без перезапуска сервиса. Эти названия провайдеров видны только персоналу в админке,
          в публичном интерфейсе всегда «внутренний движок распознавания» и «защищённое облачное хранилище».
        </p>
      </div>
      <ProvidersClient initial={rows} />
    </div>
  );
}
