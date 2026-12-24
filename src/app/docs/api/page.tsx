import Link from 'next/link';
import DocLayout, { Section, Note } from '@/components/docs/DocLayout';
import { getSettingBool } from '@/lib/settings';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Публичный API',
  description: 'Асинхронный API: задачи, статусы, скачивание субтитров. Токены, лимиты, примеры запросов.',
};

export default function ApiDocsPage() {
  const enabled = getSettingBool('public_api_enabled', false);

  return (
    <DocLayout
      title="Публичный API"
      lead="Для интеграций и автоматизации: создать задачу, следить за статусом, скачать результат. Асинхронная модель — как в интерфейсе."
    >
      {!enabled ? (
        <Note>
          <strong className="text-txt">API временно недоступен.</strong> Функция управляется переключателем в панели администрирования. Проверьте позже или напишите нам, если интеграция нужна срочно.
        </Note>
      ) : null}

      <Section title="Токены">
        <p>Токены создаются в кабинете: «Настройки» → раздел API. Токен показывается один раз — сохраните его сразу. Скоупы: <span className="mono">read</span> (статусы и метаданные), <span className="mono">upload</span> (создание задач по ссылке), <span className="mono">download</span> (скачивание результатов).</p>
        <p>Передавайте токен в заголовке: <span className="mono">Authorization: Bearer st_…</span></p>
      </Section>

      <Section title="Лимиты">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>60 запросов в минуту на токен;</li>
          <li>10 задач в час на токен;</li>
          <li>повторное создание задачи с тем же заголовком <span className="mono">Idempotency-Key</span> (10 минут) не создаёт дубликат.</li>
        </ul>
      </Section>

      <Section title="Эндпоинты">
        <pre className="mono text-sm rounded-btn p-4 overflow-x-auto" style={{ background: 'rgba(255,255,255,0.04)' }}>{`POST /api/v1/jobs            создать задачу (scope: upload)
GET  /api/v1/jobs/:id        статус задачи (scope: read)
GET  /api/v1/subtitles/:id   метаданные субтитра (scope: read)
GET  /api/v1/subtitles/:id/download?format=srt   файл (scope: download)`}</pre>
        <p>Пример создания задачи:</p>
        <pre className="mono text-sm rounded-btn p-4 overflow-x-auto" style={{ background: 'rgba(255,255,255,0.04)' }}>{`curl -X POST https://<host>/api/v1/jobs \\
  -H "Authorization: Bearer st_ВАШ_ТОКЕН" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: my-task-42" \\
  -d '{"url":"https://example.com/episode09.mkv","language":"ja","titleName":"Пример тайтла"}'`}</pre>
        <p>Ответ: <span className="mono">{'{ "ok": true, "job": { "id": "…", "status": "queued" }, "poll_url": "/api/v1/jobs/…" }'}</span>. Опрашивайте <span className="mono">poll_url</span>, пока статус не станет <span className="mono">published</span> или <span className="mono">failed</span>.</p>
      </Section>

      <Section title="Ошибки">
        <p>Все ошибки в едином формате:</p>
        <pre className="mono text-sm rounded-btn p-4 overflow-x-auto" style={{ background: 'rgba(255,255,255,0.04)' }}>{`{
  "ok": false,
  "error": {
    "code": "rate_limited",
    "message": "Слишком много запросов. Повторите через 12 c.",
    "details": null,
    "request_id": "uuid"
  }
}`}</pre>
        <p>Основные коды: <span className="mono">validation</span>, <span className="mono">unauthorized</span>, <span className="mono">forbidden</span>, <span className="mono">rate_limited</span>, <span className="mono">daily_limit</span>, <span className="mono">bad_url</span>, <span className="mono">not_found</span>, <span className="mono">api_disabled</span>.</p>
      </Section>

      <Note>
        OpenAPI-спецификация: <Link className="link" href="/docs/openapi.yaml">/docs/openapi.yaml</Link>. Внутренние адреса хранилища и движка распознавания через API не раскрываются никогда.
      </Note>
    </DocLayout>
  );
}
