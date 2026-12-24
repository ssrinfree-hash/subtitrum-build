import { VerifyEmailClient } from '@/components/auth/ClientForms';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Подтверждение email', robots: { index: false } };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const params = await searchParams;
  const token = params.token ?? '';
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-head text-2xl font-bold mb-2">Подтверждение email</h1>
      <div className="card p-6 mt-6">
        {token ? <VerifyEmailClient token={token} /> : <p className="error-text">Токен отсутствует в ссылке.</p>}
      </div>
    </div>
  );
}
