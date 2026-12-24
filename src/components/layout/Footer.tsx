import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="border-t mt-16" style={{ borderColor: 'var(--line)' }}>
      <div className="mx-auto max-w-shell px-4 py-10 grid gap-8 md:grid-cols-4 text-sm">
        <div>
          <p className="font-head font-bold mb-2">Субтитрум</p>
          <p className="text-muted">Оригинальная речь. Точные тайминги. Без перевода.</p>
          <p className="text-muted mt-3 text-xs">Мы не переводим субтитры и не изменяем оригинальную речь — только распознаём, синхронизируем и экспортируем.</p>
        </div>
        <nav aria-label="Продукт">
          <p className="font-medium mb-2">Продукт</p>
          <ul className="space-y-1.5 text-muted">
            <li><Link className="link" href="/catalog">Каталог</Link></li>
            <li><Link className="link" href="/dashboard/uploads/new">Загрузка</Link></li>
            <li><Link className="link" href="/docs/api">Публичный API</Link></li>
            <li><Link className="link" href="/status">Статус сервиса</Link></li>
          </ul>
        </nav>
        <nav aria-label="Документация">
          <p className="font-medium mb-2">Документация</p>
          <ul className="space-y-1.5 text-muted">
            <li><Link className="link" href="/docs">Как это работает</Link></li>
            <li><Link className="link" href="/docs/transcription">Транскрипция</Link></li>
            <li><Link className="link" href="/docs/formats">Форматы</Link></li>
            <li><Link className="link" href="/docs/moderation">Модерация</Link></li>
          </ul>
        </nav>
        <nav aria-label="Правовое">
          <p className="font-medium mb-2">Правовое</p>
          <ul className="space-y-1.5 text-muted">
            <li><Link className="link" href="/rules">Правила</Link></li>
            <li><Link className="link" href="/dmca">DMCA / жалобы</Link></li>
            <li><Link className="link" href="/privacy">Приватность</Link></li>
            <li><Link className="link" href="/terms">Условия</Link></li>
          </ul>
        </nav>
      </div>
      <div className="mx-auto max-w-shell px-4 pb-8 text-xs text-muted">
        Загружайте только тот контент, на который у вас есть права или разрешение.
      </div>
    </footer>
  );
}
