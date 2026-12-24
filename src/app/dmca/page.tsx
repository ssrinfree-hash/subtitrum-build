import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'DMCA и жалобы', description: 'Процедура жалоб на нарушение авторских прав и обращений в Субтитрум.' };

export default function DmcaPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-head text-3xl font-bold mb-3">DMCA и жалобы на нарушение прав</h1>
      <p className="text-muted mb-8" style={{ lineHeight: 1.7 }}>
        Субтитрум — инструмент транскрипции. Мы уважаем авторские права и оперативно реагируем на жалобы правообладателей: контент временно скрывается до разбора.
      </p>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">Как подать жалобу правообладателю</h2>
        <p className="text-[15px] text-muted mb-3" style={{ lineHeight: 1.7 }}>Отправьте обращение на адрес поддержки с темой «DMCA». В обращении укажите:</p>
        <ol className="list-decimal pl-5 space-y-1.5 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          <li>описание защищаемого произведения и ваши права на него;</li>
          <li>URL страницы Субтитрума с оспариваемым материалом (например, <span className="mono">/catalog/…/s01e09</span>);</li>
          <li>ваши контактные данные (имя, организация, email);</li>
          <li>заявление о добросовестном убеждении, что использование не разрешено правообладателем;</li>
          <li>заявление о верности сведений и полномочий (под электронной подписью, если применимо).</li>
        </ol>
      </section>

      <section className="card p-6 mb-4">
        <h2 className="font-head text-xl font-semibold mb-3">Что происходит дальше</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          <li>Первая реакция — в течение 24 часов.</li>
          <li>Материал скрывается из публичного доступа на время разбора.</li>
          <li>При подтверждении прав материал удаляется, автор уведомляется и может подать встречное обращение (counter-notice).</li>
          <li>Повторные нарушения ведут к блокировке аккаунта.</li>
        </ul>
      </section>

      <section className="card p-6">
        <h2 className="font-head text-xl font-semibold mb-3">Жалобы пользователей</h2>
        <p className="text-[15px] text-muted" style={{ lineHeight: 1.7 }}>
          Не правообладатель, но видите проблему (неверный язык, спам, оскорбления)? Нажмите «Сообщить о проблеме» на странице контента или используйте кнопку жалобы в кабинете. Жалобы пользователей также рассматриваются в течение 24 часов; массовые безосновательные жалобы пресекаются.
        </p>
      </section>
    </div>
  );
}
