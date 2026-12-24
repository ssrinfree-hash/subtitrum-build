import { ForgotPasswordForm } from '@/components/auth/ClientForms';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Сброс пароля', robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-head text-2xl font-bold mb-2">Сброс пароля</h1>
      <p className="text-muted text-sm mb-8">Введём email — отправим одноразовую ссылку. Она действует 30 минут.</p>
      <div className="card p-6">
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
