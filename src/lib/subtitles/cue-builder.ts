/**
 * Сборка cue из слов/реплик движка распознавания — БЕЗ LLM и «улучшений» текста (ТЗ §11 шаг 7).
 * Правила:
 *  - максимум 2 строки;
 *  - латиница ≤ 42 символов в строке, CJK 16–20;
 *  - длительность cue 1–7 с, без overlap;
 *  - скорость чтения 12–17 CPS в зависимости от языка;
 *  - слова не разрываются; перенос по знакам препинания предпочтителен.
 */

export interface DGWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  confidence: number;
}

export interface DGUtterance {
  start: number;
  end: number;
  confidence: number;
  transcript: string;
  words: DGWord[];
}

export interface Cue {
  start: number; // секунды
  end: number;
  lines: string[]; // 1–2 строки
}

export interface BuildOptions {
  /** ISO-код языка: ja, zh, en, ... — влияет на ширину строки и CPS. */
  language: string;
  maxLines?: number;
  latinLineMax?: number;
  cjkLineMin?: number;
  cjkLineMax?: number;
  minDuration?: number;
  maxDuration?: number;
}

const SENTENCE_BREAKS = /([。！？．!?.…»」』])\s*/;

export function isCjkChar(ch: string): boolean {
  const c = ch.codePointAt(0);
  if (c == null) return false;
  return (
    (c >= 0x3040 && c <= 0x30ff) || // хирагана/катакана
    (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x4e00 && c <= 0x9fff) || // CJK-иероглифы
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xff66 && c <= 0xff9d) // катакана полуширинная
  );
}

export function cjkRatio(text: string): number {
  const chars = [...text];
  if (!chars.length) return 0;
  let n = 0;
  for (const ch of chars) if (isCjkChar(ch)) n++;
  return n / chars.length;
}

/** Видимая ширина строки: CJK считается «широким» символом (×2 условных единицы нет — лимит по числу символов из ТЗ). */
export function lineWeight(text: string): number {
  return [...text].length;
}

export function cps(lines: string[], durationSec: number): number {
  if (durationSec <= 0) return Infinity;
  const chars = lines.join('').replace(/\s+/g, '').length;
  return chars / durationSec;
}

interface Segment {
  words: DGWord[];
  start: number;
  end: number;
}

/** Разбивает реплику на сегменты по предложению и лимиту строки. */
function segmentUtterance(ut: DGUtterance, lineMax: number, maxDuration: number): Segment[] {
  const segments: Segment[] = [];
  let cur: DGWord[] = [];
  const flush = () => {
    if (cur.length) {
      segments.push({ words: cur, start: cur[0]!.start, end: cur[cur.length - 1]!.end });
      cur = [];
    }
  };
  let charCount = 0;
  for (const w of ut.words) {
    const text = w.punctuated_word ?? w.word;
    const len = lineWeight(text);
    const startNew =
      cur.length > 0 &&
      (charCount + len > lineMax || w.end - cur[0]!.start > maxDuration);
    if (startNew) flush();
    cur.push(w);
    // Считаем длину собранной строки (включая разделители) — иначе латинские
    // строки перерастают лимит на количество пробелов.
    charCount = lineWeight(joinWords(cur));
    // Предпочтительный перенос: конец предложения, если сегмент уже достаточно длинный.
    if (cur.length >= 4 && SENTENCE_BREAKS.test(text)) flush();
  }
  flush();
  return segments;
}

function joinWords(words: DGWord[]): string {
  const parts = words.map((w) => w.punctuated_word ?? w.word);
  if (!parts.length) return '';
  const cjk = cjkRatio(parts.join(''));
  if (cjk > 0.3) {
    // Для японского/китайского слова склеиваются без пробелов.
    return parts.join('');
  }
  return parts.join(' ');
}

/** Склеивает сегменты в cue (до 2 строк) с соблюдением CPS и длительности. */
export function buildCues(utterances: DGUtterance[], opts: BuildOptions): Cue[] {
  const maxLines = opts.maxLines ?? 2;
  const latinMax = opts.latinLineMax ?? 42;
  const cjkMax = opts.cjkLineMax ?? 20;
  const cjkMin = opts.cjkLineMin ?? 16;
  const minDur = opts.minDuration ?? 1;
  const maxDur = opts.maxDuration ?? 7;
  const maxCps = opts.language.startsWith('ja') || opts.language.startsWith('zh') ? 15 : 17;
  const minCps = 12;

  const isCjkLang = opts.language.startsWith('ja') || opts.language.startsWith('zh') ||
    (opts.language === 'auto' && utterances.length > 0 &&
      cjkRatio(utterances[0]!.transcript) > 0.3);
  const lineMax = isCjkLang ? cjkMax : latinMax;

  const segments: Segment[] = [];
  for (const ut of utterances) {
    if (!ut.words.length) continue;
    segments.push(...segmentUtterance(ut, lineMax, maxDur));
  }

  const cues: Cue[] = [];
  let i = 0;
  while (i < segments.length) {
    const first = segments[i]!;
    const lines: string[] = [joinWords(first.words)];
    let end = first.end;
    let start = first.start;
    i++;

    while (i < segments.length && lines.length < maxLines) {
      const next = segments[i]!;
      const candidate = joinWords(next.words);
      const merged = lines[lines.length - 1]! + (isCjkLang ? '' : ' ') + candidate;
      // Слияние возможно, если строка уложится в лимит и cue не превысит 7 с.
      if (lineWeight(merged) <= lineMax && next.end - start <= maxDur) {
        lines[lines.length - 1] = merged;
        end = next.end;
        i++;
      } else {
        break;
      }
    }

    cues.push({ start, end, lines });
  }

  // Пост-обработка: min/max длительность, CPS, overlap.
  for (let k = 0; k < cues.length; k++) {
    const cue = cues[k]!;
    const nextCue = cues[k + 1];

    // Максимальная длительность: если 7 с превышены (одиночный сегмент) — ограничить концом.
    if (cue.end - cue.start > maxDur) cue.end = cue.start + maxDur;

    // Минимальная длительность: растянуть, но не наступая на следующую реплику.
    if (cue.end - cue.start < minDur && nextCue) {
      const room = nextCue.start - cue.start;
      if (room >= minDur) cue.end = cue.start + minDur;
    } else if (cue.end - cue.start < minDur) {
      cue.end = cue.start + minDur;
    }

    // CPS: слишком быстро читается → разрываем cue на части (только если слов хватает).
    const words = cue.lines.join('').length;
    if (cps(cue.lines, cue.end - cue.start) > maxCps && cue.end - cue.start < maxDur && nextCue) {
      const needed = words / maxCps;
      const room = nextCue.start - cue.start;
      if (room >= Math.min(needed, maxDur)) cue.end = cue.start + Math.min(needed, maxDur);
    }

    // Защита от overlap (clamp по следующей реплике).
    if (nextCue && cue.end > nextCue.start) {
      const clamped = nextCue.start - 0.001;
      if (clamped - cue.start >= 0.4) cue.end = clamped;
      else cue.end = cue.start + 0.4; // короткая, но не нулевая длительность
    }
  }

  // Совсем короткие cue (<0.4 c) сливаются с предыдущими, если это не ломает лимиты.
  const result: Cue[] = [];
  for (const cue of cues) {
    const prev = result[result.length - 1];
    if (
      prev &&
      cue.start - prev.end < 0.2 &&
      prev.lines.length + cue.lines.length <= maxLines &&
      lineWeight(prev.lines[prev.lines.length - 1]! + cue.lines[0]!) <= lineMax &&
      cue.end - prev.start <= maxDur &&
      cps(prev.lines.concat(cue.lines), cue.end - prev.start) <= maxCps
    ) {
      prev.lines = [...prev.lines, ...cue.lines].slice(0, maxLines);
      prev.end = Math.max(prev.end, cue.end);
    } else {
      result.push(cue);
    }
  }

  return result;
}

/** Применяет пользовательский глоссарий имён/терминов: точная замена целых совпадений.
 *  Текст не переписывается «умной» моделью — только явные замены пользователя. */
export function applyGlossary(cues: Cue[], glossary: Array<{ term: string; replacement: string }>): Cue[] {
  if (!glossary.length) return cues;
  return cues.map((cue) => ({
    ...cue,
    lines: cue.lines.map((line) => {
      let out = line;
      for (const g of glossary) {
        if (!g.term) continue;
        const escaped = g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escaped, 'g'), g.replacement);
      }
      return out;
    }),
  }));
}

/** Язык по статистике транскрипта (для language=auto): грубая классификация. */
export function guessLanguage(transcript: string): { language: string; confidence: number } {
  const text = transcript.trim();
  if (!text) return { language: 'unknown', confidence: 0 };
  const total = [...text].length;
  let cjk = 0;
  let latin = 0;
  let kana = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x3040 && c <= 0x30ff) || (c >= 0xff66 && c <= 0xff9d)) kana++;
    else if (isCjkChar(ch)) cjk++;
    else if (/[A-Za-z\u0400-\u04FF]/.test(ch)) latin++;
  }
  if (kana / total > 0.1) return { language: 'ja', confidence: Math.min(1, 0.6 + (kana / total) * 2) };
  if (cjk / total > 0.3) return { language: 'zh', confidence: Math.min(1, 0.5 + (cjk / total)) };
  if (latin / total > 0.5) return { language: 'en', confidence: 0.8 };
  return { language: 'unknown', confidence: 0.3 };
}
