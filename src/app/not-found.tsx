import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="mono text-6xl text-accent mb-4">404</p>
      <h1 className="font-head text-2xl font-bold mb-3">Страница не найдена</h1>
      <p className="text-muted mb-6">Возможно, ссылка устарела или субтитры ещё не опубликованы.</p>
      <div className="flex gap-2 justify-center">
        <Link href="/" className="btn btn-primary">На главную</Link>
        <Link href="/catalog" className="btn btn-secondary">В каталог</Link>
      </div>
    </div>
  );
}
