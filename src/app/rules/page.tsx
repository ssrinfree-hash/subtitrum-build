import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Правила', description: 'Правила сервиса Субтитрум: контент, поведение, наказания, апелляции.' };

export default function RulesPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-head text-3xl font-bold mb-3">Правила сервиса</h1>
      <p className="text-muted mb-8">Регистрируясь и загружая контент, вы соглашаетесь с этими правилами.</p>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">1. Контент и права</h2>
        <ul className="list-disc pl-5 space-y-2 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          <li>Загружайте только контент, на который у вас есть права или разрешение. Вы подтверждаете это чекбоксом при каждой загрузке.</li>
          <li>Субтитры должны быть оригинальной транскрипцией. Субтитры-переводы и тексты, которых нет в аудио, отклоняются.</li>
          <li>Метаданные (название, язык, эпизод) должны соответствовать содержимому.</li>
        </ul>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">2. Запрещено</h2>
        <ul className="list-disc pl-5 space-y-2 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          <li>Нарушающие закон материалы, оскорбительный контент, спам и реклама.</li>
          <li>Обход лимитов и автоматизация в обход правил и публичного API.</li>
          <li>Попытки получить доступ к чужим задачам, ключам или внутренним адресам хранилища.</li>
          <li>Массовые жалобы с целью вражды против других пользователей.</li>
        </ul>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">3. Модерация и наказания</h2>
        <p className="text-[15px] text-muted mb-2" style={{ lineHeight: 1.7 }}>
          Новые публикации проходят предмодерацию; проверенные загрузчики публикуются сразу. Наказания по нарастающей: предупреждение → ограничение загрузок на 24 часа → запрет публикации → заморозка → бан → удаление контента. Каждое действие сопровождается причиной.
        </p>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Апелляция — в течение 7 дней через уведомление о модерации или <Link className="link" href="/dmca">страницу обращений</Link>.
        </p>
      </section>

      <section className="card p-6">
        <h2 className="font-head text-xl font-semibold mb-3">4. Аккаунт</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Один человек — один аккаунт. Передача аккаунта третьим лицам запрещена. Данные аккаунта обрабатываются согласно <Link className="link" href="/privacy">политике приватности</Link>; условия использования — в <Link className="link" href="/terms">документе «Условия»</Link>.
        </p>
      </section>
    </div>
  );
}
