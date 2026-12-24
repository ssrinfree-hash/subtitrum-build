import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Приватность', description: 'Какие данные собирает Субтитрум и как их защищает.' };

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-head text-3xl font-bold mb-3">Приватность</h1>
      <p className="text-muted mb-8" style={{ lineHeight: 1.7 }}>Минимум данных, максимум честности. Вот что мы собираем и почему.</p>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">Что мы храним</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          <li>Аккаунт: email, имя пользователя, отображаемое имя, хэш пароля (Argon2id).</li>
          <li>Метаданные задач: статус, длительность, язык, размеры — чтобы показывать историю и статистику.</li>
          <li>IP-адреса — только в виде необратимого хэша для защиты от перебора и злоупотреблений.</li>
          <li>Субтитры и аудио — в защищённом облачном хранилище; исходное видео удаляется сразу после извлечения аудио.</li>
        </ul>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">Чего мы не делаем</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          <li>Не продаём и не передаём данные третьим лицам, кроме требований закона.</li>
          <li>Не отправляем в движок распознавания ничего, кроме аудио и параметров задачи — ни email, ни имени.</li>
          <li>Не ведём рекламное слежение и не ставим сторонние аналитические скрипты.</li>
        </ul>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">Ваши права</h2>
        <p className="text-[15px] text-muted mb-2" style={{ lineHeight: 1.7 }}>
          Вы можете экспортировать свои данные (кабинет → «Настройки» → «Экспорт моих данных») и удалить аккаунт с задержкой 7 дней. После удаления автора контента анонимизируем; технические журналы модерации сохраняются по политике безопасности сервиса.
        </p>
      </section>

      <section className="card p-6">
        <h2 className="font-head text-xl font-semibold mb-3">Секреты и шифрование</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Пароли хранятся в виде Argon2id-хэшей. Внутренние ключи сервисов шифруются AES-256-GCM и никогда не попадают в браузер, логи и публичный HTML. Сессии защищены HttpOnly-cookie с SameSite=Lax.
        </p>
      </section>
    </div>
  );
}
