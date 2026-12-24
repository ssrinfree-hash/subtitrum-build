# Деплой

## Вариант 1: VPS + Docker + Nginx (рекомендуется для продакшена)

```bash
# на сервере (Debian/Ubuntu), нужен Docker
git clone <repo> subtitrum && cd subtitrum
cp .env.example .env
nano .env   # секреты: APP_ENCRYPTION_KEY, SESSION_SECRET, DEEPGRAM_CALLBACK_SECRET, ключи провайдеров, ADMIN_*
docker compose -f deploy/docker-compose.yml up -d --build
```

Состав (`deploy/`):

- `Dockerfile` — node:22-alpine, `output: standalone`, apt-установка `ffmpeg`, `NODE_OPTIONS=--max-old-space-size=320`, volume `/app/data` для БД и бэкапов;
- `docker-compose.yml` — сервис `app` (внутренний порт 3000) + `nginx` (80/443, конфиг `nginx.conf`);
- `nginx.conf` — статика, `proxy_cache` 45 с для `/` и `/catalog` (анонимы), `limit_req` на `/api/auth/` и `/api/uploads`, `client_max_body_size 2g`, `proxy_buffering off` для SSE (`/api/jobs/*/stream`), gzip.

HTTPS: certbot по классической схеме (`certbot certonly --webroot -w /var/www/certbot -d домен`), затем включить 443-блок в nginx.conf. После HTTPS задать `APP_URL=https://домен` — cookie автоматически станут `Secure`.

systemd (без Docker): `deploy/subtitrum.service` — `npm run build && npm run start`, `Restart=always`, `MemoryMax=512M`, `Environment=NODE_OPTIONS=--max-old-space-size=320`.

## Вариант 2: Render (быстрое тестирование)

1. Подключить репозиторий (Web Service, Node).
2. Build: `npm ci && npm run build`; Start: `npm run start`.
3. Env: всё из `.env.example`; `APP_URL=https://<имя>.onrender.com`.
4. Health Check Path: `/api/health`.
5. **Ограничение free-плана**: диск эфемерный — БД и бэкапы сбрасываются при деплое/сне; воркер засыпает вместе с инстансом. Для реальной работы — платный инстанс с persistent disk или VPS.
6. Callback движка требует публичного URL — на Render это работает автоматически (`APP_URL` публичный). Локально — sync-режим.

## Обновления

```bash
git pull
npm ci && npm run typecheck && npm test && npm run build
pm2 restart subtitrum   # или docker compose up -d --build
```

Миграции применяются автоматически при старте (новые записи в `_migrations`).

## Бэкапы

- Автоматически раз в сутки: WAL checkpoint + копия `data/backups/subtitrum-YYYY-MM-DD.db` (7 копий) — см. `src/lib/maintenance.ts`.
- Ручной: админка → «Бэкапы» → «Сделать backup сейчас».
- Восстановление: остановить сервис → положить копию в `DATABASE_URL` → запустить; `_migrations` гарантирует совместимость схемы.
- Рекомендуется дополнительно off-site: `rsync`/S3 cron-задачей на каталог `data/backups/`.

## Проверка после деплоя

1. `GET /api/health` → `ok:true`, worker `running`.
2. Зарегистрироваться, загрузить короткий файл (или ссылку на 30-сек аудио).
3. Убедиться, что задача прошла до `pending_review`/`published`, файлы скачиваются.
4. `curl -s https://домен | grep -ci onlysq` → 0 (провайдер не упоминается).
5. Проверить `/api/webhooks/deepgram` без секрета → 401.
