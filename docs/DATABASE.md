# База данных (SQLite)

Файл: `DATABASE_URL` (по умолчанию `./data/subtitrum.db`). Схема встроена в `src/db/schema.ts` (строкой — чтобы миграции работали в standalone-сборке). Миграции: таблица `_migrations`, при старте применяется `001_init`, затем `PRAGMA integrity_check`.

Прагмы: `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`, `cache_size=-16000`, `mmap_size=0`, `foreign_keys=ON`.

## Таблицы

| Таблица | Назначение |
| --- | --- |
| `users` | аккаунты: email (unique nocase), username, role, status, `must_change_password`, 2FA (секрет зашифрован), блокировки, `deletion_scheduled_at`, мягкое удаление |
| `user_roles` | история/присвоение ролей (primary — колонка `users.role`) |
| `roles` | справочник ролей и уровней |
| `sessions` | сессии: `token_hash` (HMAC токена с SESSION_SECRET), `ip_hash`, `user_agent_hash`, ротация при логине |
| `password_resets`, `email_verifications` | одноразовые токены (30 мин / 24 ч), хранятся хэшами |
| `profiles` | bio, сайт, страна, приватность (show_email/show_activity) |
| `titles`, `episodes` | каталог; `unique(title_id, season, episode_number)` |
| `transcription_jobs` | задачи: публичный `public_id`, зашифрованный источник (`source_url_enc`), статусы, `provider_request_id` (без секретов), `idempotency_key` (unique), глоссарий, видимость, `rights_confirmed` |
| `job_events` | журнал этапов задачи (для SSE и админ-логов) |
| `subtitles` | строка на формат (srt/vtt/ass/txt/json), `file_id` → files, cue_count, checksum |
| `subtitle_assets` | публикация: язык, статус (`pending_review/approved/rejected/hidden`), download_count |
| `files` | объекты облака: kind, mime, size, checksum, **`storage_url_enc` — зашифрованный URL провайдера**, storage_key |
| `moderation_queue`, `moderation_actions` | очередь модерации (приоритет, назначение) и история решений |
| `reports` | жалобы (copyright/offensive/spam/wrong_language/quality/other) |
| `notifications` | уведомления пользователя |
| `audit_log` | неизменяемый журнал действий персонала (actor, action, entity, ip_hash, metadata) |
| `app_settings` | ключ-значение настройки (кэш 5 с) |
| `provider_credentials` | ключи deepgram/onlysq зашифрованные + маска + история тестов |
| `api_tokens` | токены публичного API (хэши, скоупы) |
| `rate_limits` | окна rate limit (`key, window_start, count`) |
| `feature_flags`, `announcements` | флаги и баннеры |
| `idempotency_keys` | ключи идемпотентности загрузок (TTL 10 мин) |

## Чего в БД нет намеренно

- BLOB медиа (видео/аудио/субтитры — только в облаке);
- полного текста субтитров (только cue_count и ссылки на файлы);
- больших JSON (глоссарий ≤ 50 пар, метаданные — маленькие).

## Индексы (пагинация 100k+ строк)

`users(email, username, role, status, created_at)`, `sessions(token_hash unique, user_id, expires_at)`, `transcription_jobs(status+next_retry_at, user_id+created_at, checksum, created_at, title_id, episode_id)`, `subtitles(job_id)`, `subtitle_assets(status+created_at, title_id, episode_id)`, `moderation_queue(status+priority+created_at)`, `reports(status+created_at)`, `audit_log(created_at, actor_id, entity)`, `notifications(user_id+created_at, unread)`.

## Backup

Суточно: `PRAGMA wal_checkpoint(TRUNCATE)` + копия файла БД в `data/backups/` (хранится 7 копий) + чистка (сессии, токены, rate limits, `/tmp/subtitrum`). См. `src/lib/maintenance.ts`.
