import Link from 'next/link';
import LoginForm from '@/components/auth/LoginForm';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Вход', robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-head text-2xl font-bold mb-2">Вход</h1>
      <p className="text-muted text-sm mb-8">Рады видеть снова. Оригинал ждёт.</p>
      <div className="card p-6">
        <LoginForm next={params.next} />
      </div>
      <p className="text-sm text-muted mt-4">
        Нет аккаунта? <Link className="link" href="/register">Зарегистрируйтесь</Link>. Забыли пароль? <Link className="link" href="/forgot-password">Сбросить</Link>.
      </p>
    </div>
  );
}
