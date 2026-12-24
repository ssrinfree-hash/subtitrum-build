# Публичный API

Включается настройкой `public_api_enabled` в админке. Когда выключен — `/docs/api` честно сообщает «API временно недоступен», а эндпоинты возвращают `503 api_disabled`.

## Аутентификация

Bearer-токены из кабинета («Настройки» → API-токены). Токен показывается один раз, в БД — только SHA-256 хэш.

```
Authorization: Bearer st_…
```

Скоупы: `read` (статусы/метаданные), `upload` (создание задач), `download` (файлы).

## Лимиты

- 60 запросов/минуту на токен;
- 10 задач/час на токен;
- `Idempotency-Key` (10 минут) защищает от дублей.

## Эндпоинты

### POST /api/v1/jobs (scope: upload)

```json
{
  "url": "https://example.com/episode09.mkv",
  "language": "ja",
  "titleName": "Название тайтла",
  "visibility": "link",
  "glossary": [{ "term": "Limuru", "replacement": "リムル" }]
}
```

Ответ `202`:

```json
{ "ok": true, "job": { "id": "abc123def", "status": "queued", "created_at": 1766587200000 }, "poll_url": "/api/v1/jobs/abc123def", "duplicate": false }
```

Только прямые http/https ссылки на медиа; SSRF-фильтр отклоняет приватные/локальные адреса (`bad_url`).

### GET /api/v1/jobs (scope: read) — последние 50 своих задач.

### GET /api/v1/jobs/:id (scope: read)

Статус, прогресс, ошибка, список собранных форматов с `download_url`.

### GET /api/v1/subtitles/:id (scope: read) — метаданные субтитра.

### GET /api/v1/subtitles/:id/download?format=srt (scope: download)

Файл `slug-s01e09.ja.srt`, UTF-8 без BOM. Доступно владельцу задачи (публикация не требуется).

## Формат ошибок

```json
{
  "ok": false,
  "error": {
    "code": "validation",
    "message": "Проверьте поля формы",
    "details": null,
    "request_id": "uuid"
  }
}
```

Коды: `validation`, `unauthorized`, `forbidden`, `rate_limited`, `daily_limit`, `bad_url`, `not_found`, `bad_format`, `api_disabled`, `storage_error`.

OpenAPI-спецификация: `docs/openapi.yaml` (доступна по `/docs/openapi.yaml`).

## Что не раскрывается через API

Внутренние адреса облака и движка, ключи, provider request id чужих задач, чужие задачи и субтитры.
