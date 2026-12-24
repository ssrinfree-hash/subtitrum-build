import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Аккаунт заблокирован', robots: { index: false } };

export default function BannedPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="font-head text-2xl font-bold mb-3">Аккаунт заблокирован</h1>
      <p className="text-muted mb-2">Причина блокировки указана в уведомлениях или была сообщена при блокировке.</p>
      <p className="text-muted text-sm">Если считаете это ошибкой — подайте апелляцию через страницу DMCA и обращений (в течение 7 дней).</p>
    </div>
  );
}
