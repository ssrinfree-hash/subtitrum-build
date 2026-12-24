'use client';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="mono text-6xl text-danger mb-4">500</p>
      <h1 className="font-head text-2xl font-bold mb-3">Что-то сломалось</h1>
      <p className="text-muted mb-2">Мы уже знаем об этом, если ошибка повторяется. Попробуйте ещё раз.</p>
      <details className="text-left text-xs text-muted mt-4 max-w-sm mx-auto">
        <summary className="cursor-pointer">Технический код</summary>
        <p className="mono mt-2 break-all">{error.digest ?? error.message}</p>
      </details>
      <div className="flex gap-2 justify-center mt-6">
        <button type="button" className="btn btn-primary" onClick={reset}>Повторить</button>
        <a className="btn btn-secondary" href="/dmca">Написать в поддержку</a>
      </div>
    </div>
  );
}
