import { requirePageUser } from '@/lib/auth/page-guard';
import UploadForm from '@/components/dashboard/UploadForm';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Новая задача', robots: { index: false } };

export default async function NewUploadPage() {
  await requirePageUser('/dashboard/uploads/new');
  return (
    <div className="max-w-3xl">
      <h1 className="font-head text-2xl font-bold mb-2">Новая задача</h1>
      <p className="text-muted mb-6">Загрузите видео или вставьте прямую ссылку. Обработка идёт в очереди — вы увидите прогресс на странице задачи.</p>
      <div className="card p-6">
        <UploadForm />
      </div>
    </div>
  );
}
