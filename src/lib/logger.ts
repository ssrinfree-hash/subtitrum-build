import { getEnv } from '@/config/env';

/**
 * Лёгкий JSON-логгер (без зависимостей). Одна строка JSON на запись в stdout.
 * Никогда не логирует секреты: значения, похожие на ключи/токены, маскируются.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function currentLevel(): number {
  try {
    return ORDER[(process.env.LOG_LEVEL as Level) || getEnv().LOG_LEVEL] ?? 20;
  } catch {
    return 20;
  }
}

/** Маскирует ключи/токены/пароли в тексте лога. */
export function scrub(s: string): string {
  return s
    .replace(/(dg_[a-z]+_[A-Za-z0-9]{6})[A-Za-z0-9]+/g, '$1••••••••')
    .replace(/(Bearer\s+|Token\s+)[A-Za-z0-9._-]{10,}/gi, '$1••••')
    .replace(/(password|secret|api[_-]?key|owner[_-]?key)("[\s:=]+")?[^,\s"']+/gi, '$1=••••');
}

function emit(level: Level, ctx: string, msg: string, fields?: Record<string, unknown>) {
  if (ORDER[level] < currentLevel()) return;
  const line: Record<string, unknown> = {
    t: new Date().toISOString(),
    level,
    ctx,
    msg: scrub(msg),
  };
  if (fields) {
    for (const [k, v] of Object.entries(fields)) {
      if (typeof v === 'string') line[k] = scrub(v);
      else line[k] = v;
    }
  }
  const text = JSON.stringify(line);
  if (level === 'error') process.stderr.write(text + '\n');
  else process.stdout.write(text + '\n');
}

export interface Logger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  child(ctx: string): Logger;
}

export function log(ctx: string): Logger {
  return {
    debug: (m, f) => emit('debug', ctx, m, f),
    info: (m, f) => emit('info', ctx, m, f),
    warn: (m, f) => emit('warn', ctx, m, f),
    error: (m, f) => emit('error', ctx, m, f),
    child: (sub) => log(`${ctx}:${sub}`),
  };
}
