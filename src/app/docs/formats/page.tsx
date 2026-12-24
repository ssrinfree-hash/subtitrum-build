import DocLayout, { Section, Note } from '@/components/docs/DocLayout';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Форматы и тайминги',
  description: 'SRT, VTT, ASS, TXT, JSON: отличия, кодировка, как открыть в плеере, пример имени файла.',
};

const TABLE = [
  ['SRT', 'Самый совместимый. Открывается почти всеми плеерами: VLC, MPC-HC, PotPlayer, mpv.', 'Нумерация + таймкод с запятой'],
  ['VTT (WebVTT)', 'Для веб-плееров: тег <track> в HTML5-видео.', 'Таймкод с точкой, заголовок WEBVTT'],
  ['ASS', 'Стили: шрифт, размер, позиция. Для «тяжёлых» плееров и рендера.', 'Секции [Script Info], [V4+ Styles], [Events]'],
  ['TXT', 'Просто текст реплик без таймингов — для чтения или редактуры.', 'Реплики, разделённые пустой строкой'],
  ['JSON', 'Исходные данные: реплики и тайминги каждого слова. Для скриптов и доработки.', 'utterances[] с words[] и секундами'],
];

export default function FormatsDocsPage() {
  return (
    <DocLayout
      title="Форматы и тайминги"
      lead="Каждая задача собирает сразу пять файлов. Все — в UTF-8 без BOM, так что иероглифы откроются корректно везде."
    >
      <Section title="Чем отличаются форматы">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="table-row border-b">
                <th className="th">Формат</th>
                <th className="th">Когда использовать</th>
                <th className="th">Особенность</th>
              </tr>
            </thead>
            <tbody>
              {TABLE.map((row) => (
                <tr key={row[0]} className="table-row border-b">
                  <td className="td mono text-accent">{row[0]}</td>
                  <td className="td">{row[1]}</td>
                  <td className="td text-muted">{row[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Как открыть в плеере">
        <p>Положите файл субтитров рядом с видео и дайте ему то же имя, что у видеофайла (например, <span className="mono">series-s01e09.mkv</span> и <span className="mono">series-s01e09.ja.srt</span>) — VLC и mpv подхватят субтитры автоматически.</p>
        <p>В VLC можно добавить субтитры вручную: меню «Субтитры» → «Добавить файл субтитров…». В mpv — <span className="mono">mpv video.mkv --sub-file=subs.ja.srt</span>.</p>
        <p>Если вместо японских или китайских символов вы видите «кракозябры», плеер открыл файл не в UTF-8. Все наши файлы в UTF-8 без BOM — проверьте кодировку в настройках плеера или конвертер.</p>
      </Section>

      <Section title="Правила таймингов">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>максимум 2 строки в реплике;</li>
          <li>латиница — до 42 символов в строке, CJK — 16–20;</li>
          <li>длительность реплики от 1 до 7 секунд;</li>
          <li>реплики не перекрываются;</li>
          <li>скорость чтения 12–17 знаков в секунду в зависимости от языка;</li>
          <li>слова не разрываются, перенос — по знакам препинания, где возможно.</li>
        </ul>
      </Section>

      <Section title="Пример имени файла">
        <p>Имя строится по схеме <span className="mono">[тайтл]-[эпизод].[язык].[формат]</span>:</p>
        <pre className="mono text-sm rounded-btn p-4 overflow-x-auto" style={{ background: 'rgba(255,255,255,0.04)' }}>{`tsuihou-sareta-tensei-s01e01.ja.srt
tsuihou-sareta-tensei-s01e01.ja.vtt
tsuihou-sareta-tensei-s01e01.ja.ass
tsuihou-sareta-tensei-s01e01.ja.txt
tsuihou-sareta-tensei-s01e01.ja.json`}</pre>
        <p>Если эпизод не указан, в имени будет <span className="mono">x</span> вместо эпизода.</p>
      </Section>

      <Note>
        JSON-файл — не «субтитры для плеера», а исходные тайминги слов. Он нужен для доработки в редакторах и скриптах: в нём каждое слово с началом, концом и уверенностью распознавания.
      </Note>
    </DocLayout>
  );
}
