/**
 * Схема SQLite «Субтитрум». Встроена строкой, чтобы миграции работали в standalone-сборке
 * (никаких чтений файлов из src/ в рантайме).
 *
 * Правила ТЗ:
 *  - никаких BLOB с медиа; полный текст субтитров в БД не хранится — только метаданные
 *    и ссылки на файлы в защищённом облаке (files.storage_url_enc зашифрован AES-256-GCM);
 *  - мягкое удаление пользователей и контента (deleted_at);
 *  - все списки читаются с LIMIT (индексы под пагинацию);
 *  - JSON — только небольшие метаданные.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS _migrations (
  name TEXT PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
  name TEXT PRIMARY KEY,
  level INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' REFERENCES roles(name),
  status TEXT NOT NULL DEFAULT 'active',            -- active | banned | frozen | deleted
  email_verified_at INTEGER,
  must_change_password INTEGER NOT NULL DEFAULT 0,  -- 1 = принудительная смена пароля
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  totp_secret_enc TEXT,                             -- AES-256-GCM
  totp_confirmed INTEGER NOT NULL DEFAULT 0,
  backup_codes_json TEXT,                           -- хэши неиспользованных резервных кодов
  failed_login_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  ban_reason TEXT,
  ban_until INTEGER,
  deletion_scheduled_at INTEGER,          -- запрос удаления аккаунта (задержка 7 дней)
  admin_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL REFERENCES roles(name),
  assigned_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, role)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent_hash TEXT,
  ip_hash TEXT,
  remember INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pwresets_user ON password_resets(user_id);

CREATE TABLE IF NOT EXISTS email_verifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  avatar_file_id TEXT,
  bio TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  show_email INTEGER NOT NULL DEFAULT 0,
  show_activity INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                    -- audio | subtitle | poster | avatar | export | result
  job_id TEXT,
  mime TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0,
  duration_seconds REAL,
  checksum_sha256 TEXT,
  storage_url_enc TEXT NOT NULL,         -- зашифрованный URL в облаке (никогда не отдаётся клиенту)
  storage_key TEXT NOT NULL DEFAULT '',  -- внутренний file id провайдера
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_files_kind ON files(kind);
CREATE INDEX IF NOT EXISTS idx_files_job ON files(job_id);
CREATE INDEX IF NOT EXISTS idx_files_checksum ON files(checksum_sha256);

CREATE TABLE IF NOT EXISTS titles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_ru TEXT NOT NULL,
  name_original TEXT,
  year INTEGER,
  type TEXT NOT NULL DEFAULT 'tv',       -- tv | movie | ona | ova | other
  description TEXT NOT NULL DEFAULT '',
  poster_file_id TEXT,
  created_by TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active | hidden | deleted
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_titles_slug ON titles(slug);
CREATE INDEX IF NOT EXISTS idx_titles_status ON titles(status);
CREATE INDEX IF NOT EXISTS idx_titles_created ON titles(created_at);

CREATE TABLE IF NOT EXISTS episodes (
  id TEXT PRIMARY KEY,
  title_id TEXT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  season INTEGER NOT NULL DEFAULT 1,
  episode_number INTEGER NOT NULL,
  name TEXT,
  duration_seconds REAL,
  language TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active | hidden
  created_at INTEGER NOT NULL,
  UNIQUE (title_id, season, episode_number)
);
CREATE INDEX IF NOT EXISTS idx_episodes_title ON episodes(title_id);

CREATE TABLE IF NOT EXISTS transcription_jobs (
  id TEXT PRIMARY KEY,
  public_id TEXT NOT NULL UNIQUE,        -- короткий публичный id для ссылок
  user_id TEXT NOT NULL REFERENCES users(id),
  title_id TEXT REFERENCES titles(id) ON DELETE SET NULL,
  episode_id TEXT REFERENCES episodes(id) ON DELETE SET NULL,
  title_name TEXT,                       -- свободное название тайтла из формы
  season INTEGER,
  episode_number INTEGER,
  source_type TEXT NOT NULL,             -- file | url
  source_url_enc TEXT,                   -- зашифрованная ссылка (для URL-задач)
  original_filename TEXT,
  file_size INTEGER,
  checksum_sha256 TEXT,
  duration_seconds REAL,
  container TEXT,
  has_audio INTEGER,
  audio_language_track TEXT,
  language_requested TEXT NOT NULL DEFAULT 'auto',
  language_detected TEXT,
  language_confidence REAL,
  status TEXT NOT NULL DEFAULT 'queued', -- queued|downloading|extracting|uploading|recognizing|assembling|pending_review|published|failed|canceled
  stage_text TEXT NOT NULL DEFAULT '',
  progress INTEGER NOT NULL DEFAULT 0,
  provider_job_id TEXT,
  provider_request_id TEXT,              -- для логов/диагностики, без секретов
  audio_file_id TEXT,
  error_code TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at INTEGER,
  idempotency_key TEXT UNIQUE,
  glossary_json TEXT,                    -- [{term, replacement}]
  visibility TEXT NOT NULL DEFAULT 'link', -- public | unlisted | link
  rights_confirmed INTEGER NOT NULL DEFAULT 0,
  memory_guard_skips INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON transcription_jobs(status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON transcription_jobs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_checksum ON transcription_jobs(checksum_sha256);
CREATE INDEX IF NOT EXISTS idx_jobs_created ON transcription_jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_title ON transcription_jobs(title_id);
CREATE INDEX IF NOT EXISTS idx_jobs_episode ON transcription_jobs(episode_id);

CREATE TABLE IF NOT EXISTS job_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL REFERENCES transcription_jobs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT,
  progress INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_events_job ON job_events(job_id, id);

CREATE TABLE IF NOT EXISTS subtitles (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES transcription_jobs(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  format TEXT NOT NULL,                  -- srt | vtt | ass | txt | json
  file_id TEXT NOT NULL REFERENCES files(id),
  cue_count INTEGER,
  is_original INTEGER NOT NULL DEFAULT 1,
  checksum_sha256 TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subtitles_job ON subtitles(job_id);

CREATE TABLE IF NOT EXISTS subtitle_assets (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES transcription_jobs(id),
  subtitle_id TEXT NOT NULL REFERENCES subtitles(id), -- «канонический» файл (srt)
  title_id TEXT REFERENCES titles(id) ON DELETE CASCADE,
  episode_id TEXT REFERENCES episodes(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  cue_count INTEGER,
  status TEXT NOT NULL DEFAULT 'pending_review', -- pending_review | approved | rejected | hidden
  download_count INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assets_status ON subtitle_assets(status, created_at);
CREATE INDEX IF NOT EXISTS idx_assets_title ON subtitle_assets(title_id);
CREATE INDEX IF NOT EXISTS idx_assets_episode ON subtitle_assets(episode_id);

CREATE TABLE IF NOT EXISTS moderation_queue (
  id TEXT PRIMARY KEY,
  job_id TEXT REFERENCES transcription_jobs(id) ON DELETE CASCADE,
  subtitle_id TEXT REFERENCES subtitles(id) ON DELETE SET NULL,
  reporter_id TEXT,
  reason TEXT NOT NULL,                  -- auto | report | manual
  reason_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | in_review | approved | rejected
  priority INTEGER NOT NULL DEFAULT 5,   -- 1 = выше всего
  assigned_to TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_moderation_status ON moderation_queue(status, priority, created_at);
CREATE INDEX IF NOT EXISTS idx_moderation_assigned ON moderation_queue(assigned_to);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  queue_id TEXT REFERENCES moderation_queue(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,                  -- approve | reject | hide | request_changes | ban_author | note
  reason TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mod_actions_queue ON moderation_actions(queue_id);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT,
  target_type TEXT NOT NULL,             -- subtitle | title | user
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,                  -- copyright | offensive | spam | wrong_language | quality | other
  comment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',   -- open | in_review | resolved | rejected
  resolution TEXT,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                    -- moderation | system | report | job
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  ip_hash TEXT,
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS provider_credentials (
  provider TEXT PRIMARY KEY,             -- deepgram | onlysq
  encrypted_key TEXT NOT NULL,           -- AES-256-GCM
  key_mask TEXT NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL,
  last_test_at INTEGER,
  last_test_ok INTEGER,
  last_test_message TEXT
);

CREATE TABLE IF NOT EXISTS api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'token',
  token_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL DEFAULT 'read',   -- read,upload,download (разделены запятой)
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_flags (
  key TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT 'info',    -- info | warn | danger
  active INTEGER NOT NULL DEFAULT 1,
  starts_at INTEGER,
  ends_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  job_id TEXT,
  request_hash TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_idem_created ON idempotency_keys(created_at);
`;

/** Ключевые дефолтные настройки приложения (app_settings). */
export const DEFAULT_SETTINGS: Record<string, string> = {
  registration_open: '1',
  require_email_verification: '0',
  premoderation: '1',
  maintenance_mode: '0',
  banner_text: '',
  banner_level: 'info',
  daily_job_limit: '10',
  concurrent_job_limit: '2',
  upload_interval_seconds: '60',
  public_api_enabled: '0',
  admin_2fa_required: '0',
  seo_title: 'Субтитрум — субтитры на языке оригинала',
  seo_description:
    'Автоматическая AI-транскрипция аниме и видео в субтитры на языке оригинала. Оригинальная речь. Точные тайминги. Без перевода.',
  rules_text: '',
};

/** Роли и их уровни (level — чем больше, тем выше права). */
export const ROLES_SEED: Array<{ name: string; level: number; description: string }> = [
  { name: 'guest', level: 0, description: 'Гость: просмотр опубликованных субтитров и документации' },
  { name: 'user', level: 10, description: 'Загрузка, свои задачи, жалобы' },
  { name: 'trusted', level: 20, description: 'Проверенный загрузчик: публикация без предмодерации' },
  { name: 'moderator', level: 30, description: 'Очередь модерации, жалобы, скрытие/одобрение' },
  { name: 'admin', level: 40, description: 'Пользователи, ключи, лимиты, настройки, аудит' },
  { name: 'owner', level: 50, description: 'Управление администраторами' },
];
