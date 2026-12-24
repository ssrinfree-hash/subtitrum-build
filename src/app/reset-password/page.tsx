import { ResetPasswordForm } from '@/components/auth/ClientForms';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Новый пароль', robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const params = await searchParams;
  const token = params.token ?? '';
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-head text-2xl font-bold mb-2">Новый пароль</h1>
      <p className="text-muted text-sm mb-8">Придумайте новый пароль. После смены все сессии будут завершены.</p>
      <div className="card p-6">
        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <p className="error-text">Ссылка неполная: в ней нет токена. Откройте ссылку из письма целиком.</p>
        )}
      </div>
    </div>
  );
}
