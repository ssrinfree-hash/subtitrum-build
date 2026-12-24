import Link from 'next/link';
import { publicStats, recentApproved } from '@/lib/data/public';
import { getSessionUser } from '@/lib/auth/session';
import type { Metadata } from 'next';

export const revalidate = 30;

export const metadata: Metadata = {
  title: 'Субтитрум — субтитры на языке оригинала',
  description: 'Автоматическая AI-транскрипция аниме и видео в субтитры на языке оригинала: японский, китайский, английский. Точные тайминги, экспорт SRT/VTT/ASS/TXT. Без перевода.',
};

const STEPS = [
  { n: '01', title: 'Загружаете видео или ссылку', text: 'Файл до 2 GB или прямая ссылка. Поддерживаются MKV, MP4, AVI и аудиоформаты.' },
  { n: '02', title: 'Система извлекает аудио', text: 'Аудиодорожка вынимается из контейнера и подготавливается для распознавания автоматически.' },
  { n: '03', title: 'AI-транскрипция', text: 'Внутренний движок распознавания делает точную запись речи на языке оригинала с таймингами до слова.' },
  { n: '04', title: 'Субтитры и экспорт', text: 'Собираются реплики по правилам таймингов. Скачивайте SRT, VTT, ASS, TXT или JSON.' },
];

const FORMATS = [
  { name: 'SRT', desc: 'самый совместимый формат' },
  { name: 'VTT', desc: 'для веб-плееров' },
  { name: 'ASS', desc: 'стили и позиционирование' },
  { name: 'TXT', desc: 'просто текст реплик' },
  { name: 'JSON', desc: 'исходные тайминги слов' },
];

export default async function LandingPage() {
  const [user, stats, recent] = await Promise.all([
    getSessionUser().catch(() => null),
    publicStats(),
    recentApproved(6),
  ]);

  return (
    <div className="mx-auto max-w-shell px-4">
      {/* Hero */}
      <section className="py-16 md:py-24 text-center">
        <p className="badge badge-accent mx-auto mb-6">Слышим оригинал.</p>
        <h1 className="font-head font-bold" style={{ fontSize: 'clamp(2rem, 5vw, 4.5rem)', lineHeight: 1.08 }}>
          Оригинальная речь.
          <br />
          Точные тайминги.
          <br />
          <span className="text-accent">Без перевода.</span>
        </h1>
        <p className="text-muted max-w-2xl mx-auto mt-6 text-base md:text-lg" style={{ lineHeight: 1.65 }}>
          Субтитрум автоматически распознаёт речь в аниме и видео и собирает субтитры
          на языке оригинала — японском, китайском, английском и других языках.
          Мы не переводим и не переписываем текст: то, что звучит, то и остаётся в субтитрах.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
          <Link href={user ? '/dashboard/uploads/new' : '/register'} className="btn btn-primary btn-lg">
            {user ? 'Загрузить видео' : 'Начать бесплатно'}
          </Link>
          <Link href="/catalog" className="btn btn-secondary btn-lg">Смотреть каталог</Link>
        </div>
        <p className="hint mt-4">Загружайте только тот контент, на который у вас есть права или разрешение.</p>
        <div className="flex justify-center gap-8 mt-10 text-sm">
          <div><span className="font-head text-2xl font-bold text-accent">{stats.titles}</span><span className="text-muted ml-2">тайтлов</span></div>
          <div><span className="font-head text-2xl font-bold text-accent">{stats.subtitles}</span><span className="text-muted ml-2">субтитров</span></div>
          <div><span className="font-head text-2xl font-bold text-accent">{stats.users}</span><span className="text-muted ml-2">пользователей</span></div>
        </div>
      </section>

      {/* Как это работает */}
      <section className="py-12">
        <h2 className="font-head text-2xl md:text-3xl font-bold mb-8">Как это работает</h2>
        <div className="grid gap-4 md:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.n} className="card card-hover p-5">
              <div className="mono text-accent text-sm mb-3">{s.n}</div>
              <h3 className="font-head font-semibold mb-2">{s.title}</h3>
              <p className="text-muted text-sm" style={{ lineHeight: 1.6 }}>{s.text}</p>
            </div>
          ))}
        </div>
        <div className="card p-6 mt-4">
          <p className="text-sm text-muted" style={{ lineHeight: 1.7 }}>
            Обработка идёт асинхронно: вы получаете ссылку на статус задачи и можете уйти со страницы —
            результат появится в кабинете, а статус обновляется сам. Длинные файлы ставятся в очередь,
            поэтому страница не «висит» и нагрузка на сервис распределена равномерно.
          </p>
        </div>
      </section>

      {/* Форматы */}
      <section className="py-12">
        <h2 className="font-head text-2xl md:text-3xl font-bold mb-8">Пять форматов экспорта</h2>
        <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
          {FORMATS.map((f) => (
            <div key={f.name} className="card card-hover p-4 text-center">
              <div className="mono text-lg text-accent mb-1">{f.name}</div>
              <div className="text-muted text-xs">{f.desc}</div>
            </div>
          ))}
        </div>
        <p className="hint mt-3">Кодировка UTF-8 без BOM. Имя файла: [тайтл]-[эпизод].[язык].[формат], например <span className="mono">hyouken-s01e09.ja.srt</span>.</p>
      </section>

      {/* Чего мы не делаем */}
      <section className="py-12">
        <div className="card p-6 md:p-8">
          <h2 className="font-head text-xl md:text-2xl font-bold mb-4">Чего мы не делаем — принципиально</h2>
          <div className="grid gap-3 md:grid-cols-3 text-sm" style={{ lineHeight: 1.7 }}>
            <div className="rounded-btn p-4" style={{ background: 'rgba(251,113,133,0.06)' }}>
              <strong className="text-danger">Не переводим</strong>
              <p className="text-muted mt-1">В субтитрах остаётся язык оригинала. Перевод — задача отдельного инструмента или переводчика.</p>
            </div>
            <div className="rounded-btn p-4" style={{ background: 'rgba(251,113,133,0.06)' }}>
              <strong className="text-danger">Не улучшаем текст</strong>
              <p className="text-muted mt-1">Никаких «причёсываний» речи и генерации текста, которого нет в аудио.</p>
            </div>
            <div className="rounded-btn p-4" style={{ background: 'rgba(251,113,133,0.06)' }}>
              <strong className="text-danger">Не подменяем речь</strong>
              <p className="text-muted mt-1">Только распознавание, тайминги, разбивка на реплики и экспорт.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Свежие субтитры */}
      {recent.length > 0 && (
        <section className="py-12">
          <div className="flex items-baseline justify-between mb-6">
            <h2 className="font-head text-2xl md:text-3xl font-bold">Свежие субтитры</h2>
            <Link href="/catalog" className="link text-sm">Весь каталог →</Link>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {recent.map((r, i) => (
              <Link
                key={i}
                href={r.slug ? `/catalog/${r.slug}/${r.season != null && r.episode_number != null ? `s${String(r.season).padStart(2, '0')}e${String(r.episode_number).padStart(2, '0')}` : ''}`.replace(/\/$/, '') : '/catalog'}
                className="card card-hover p-4"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="badge badge-accent">{r.language}</span>
                  <span className="mono text-xs text-muted">
                    {r.season != null && r.episode_number != null ? `s${String(r.season).padStart(2, '0')}e${String(r.episode_number).padStart(2, '0')}` : ''}
                  </span>
                </div>
                <p className="font-medium text-sm truncate">{r.name_ru ? r.name_ru : (r.title_name ?? 'Без названия')}</p>
                <p className="text-muted text-xs mt-1">автор: {r.author_name ?? ''}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="py-16 text-center">
        <h2 className="font-head text-2xl md:text-3xl font-bold mb-4">Готовы попробовать?</h2>
        <p className="text-muted mb-6">Регистрация занимает минуту. Первые субтитры — уже сегодня.</p>
        <Link href={user ? '/dashboard/uploads/new' : '/register'} className="btn btn-primary btn-lg">
          {user ? 'Новая задача' : 'Создать аккаунт'}
        </Link>
      </section>
    </div>
  );
}
