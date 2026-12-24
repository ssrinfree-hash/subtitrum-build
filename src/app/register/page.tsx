import Link from 'next/link';
import RegisterForm from '@/components/auth/RegisterForm';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Регистрация', robots: { index: false } };

export default function RegisterPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-head text-2xl font-bold mb-2">Регистрация</h1>
      <p className="text-muted text-sm mb-8">Аккаунт активируется сразу. Email-верификация включается администрацией при необходимости.</p>
      <div className="card p-6">
        <RegisterForm />
      </div>
      <p className="text-sm text-muted mt-4">
        Уже есть аккаунт? <Link className="link" href="/login">Войти</Link>.
      </p>
    </div>
  );
}
