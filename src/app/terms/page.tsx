import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Условия использования', description: 'Условия использования сервиса Субтитрум.' };

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-head text-3xl font-bold mb-3">Условия использования</h1>
      <p className="text-muted mb-8" style={{ lineHeight: 1.7 }}>
        Используя Субтитрум, вы принимаете эти условия. Сервис предоставляет инструмент автоматической транскрипции речи в субтитры на языке оригинала.
      </p>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">1. Что предоставляет сервис</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Автоматическое распознавание речи, тайминги, сборку реплик и экспорт в форматах SRT, VTT, ASS, TXT, JSON. Сервис не выполняет перевод и не гарантирует абсолютную точность распознавания: результат зависит от качества аудио. Доступные языки определяются возможностями внутреннего движка распознавания.
        </p>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">2. Ваша ответственность</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Вы подтверждаете, что обладаете правами или разрешением на загружаемый контент, и отвечаете за соблюдение авторских прав. Сервис вправе скрыть или удалить материалы по жалобе правообладателя. Загрузка контента с нарушением прав — основание для блокировки аккаунта.
        </p>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">3. Лимиты и доступность</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Установлены лимиты на размер файла (до 2 GB), длительность (до 4 часов), число задач в день и одновременно. Сервис предоставляется «как есть» без гарантий бесперебойной работы; плановые работы анонсируются на странице статуса. Мы можем изменять лимиты для защиты сервиса.
        </p>
      </section>

      <section className="card p-6">
        <h2 className="font-head text-xl font-semibold mb-3">4. Прекращение доступа</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Вы можете удалить аккаунт в любой момент (с задержкой 7 дней). Мы можем ограничить доступ при нарушении правил — с уведомлением и возможностью апелляции, кроме случаев требований закона.
        </p>
      </section>
    </div>
  );
}
