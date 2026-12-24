import type { Cue, DGUtterance } from './cue-builder';

/**
 * Сериализаторы экспорта: SRT, VTT, ASS, TXT, JSON (ТЗ §11 шаг 7).
 * UTF-8 без BOM. Имена файлов: [slug]-[episode].[lang].[format].
 */

function hms(sec: number, comma: boolean): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  const base = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return comma ? `${base},${String(ms).padStart(3, '0')}` : `${base}.${String(ms).padStart(3, '0')}`;
}

function assTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function toSRT(cues: Cue[]): string {
  const out: string[] = [];
  cues.forEach((cue, i) => {
    out.push(String(i + 1));
    out.push(`${hms(cue.start, true)} --> ${hms(cue.end, true)}`);
    out.push(...cue.lines);
    out.push('');
  });
  return out.join('\n');
}

export function toVTT(cues: Cue[]): string {
  const out: string[] = ['WEBVTT', ''];
  cues.forEach((cue, i) => {
    out.push(String(i + 1));
    out.push(`${hms(cue.start, false)} --> ${hms(cue.end, false)}`);
    out.push(...cue.lines);
    out.push('');
  });
  return out.join('\n');
}

const ASS_HEADER = (title: string) => `[Script Info]
; Субтитрум — оригинальная транскрипция (без перевода)
Title: ${title}
ScriptType: v4.00+
WrapStyle: 0
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans CJK JP,54,&H00FFFFFF,&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,2.4,0,2,60,60,46,1
`;

export function toASS(cues: Cue[], title = 'Subtitrum'): string {
  const head = ASS_HEADER(title);
  const events = cues
    .map((cue) => {
      const text = cue.lines.join('\\N');
      return `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},Default,,0,0,0,,${text}`;
    })
    .join('\n');
  return `${head}[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events}
`;
}

export function toTXT(cues: Cue[]): string {
  return cues.map((c) => c.lines.join('\n')).join('\n\n') + '\n';
}

/** JSON с исходными таймингами слов (ТЗ: сохранять исходные тайминги слов). */
export function toTimingJSON(utterances: DGUtterance[]): string {
  return JSON.stringify(
    {
      generator: 'subtitrum',
      is_original: true,
      utterances: utterances.map((u) => ({
        start: u.start,
        end: u.end,
        confidence: u.confidence,
        transcript: u.transcript,
        words: u.words.map((w) => ({
          word: w.word,
          punctuated_word: w.punctuated_word ?? null,
          start: w.start,
          end: w.end,
          confidence: w.confidence,
        })),
      })),
    },
    null,
    1,
  );
}

export const SUBTITLE_FORMATS = ['srt', 'vtt', 'ass', 'txt', 'json'] as const;
export type SubtitleFormat = (typeof SUBTITLE_FORMATS)[number];

export function serialize(format: SubtitleFormat, cues: Cue[], utterances: DGUtterance[], title: string): string {
  switch (format) {
    case 'srt': return toSRT(cues);
    case 'vtt': return toVTT(cues);
    case 'ass': return toASS(cues, title);
    case 'txt': return toTXT(cues);
    case 'json': return toTimingJSON(utterances);
  }
}

/** Имя файла: [slug]-[episode].[lang].[format], например tsuihou-s1e01.ja.srt */
export function outputFilename(slug: string, season: number | null, episode: number | null, lang: string, format: string): string {
  const ep =
    season != null && episode != null
      ? `s${String(season).padStart(2, '0')}e${String(episode).padStart(2, '0')}`
      : episode != null
        ? `ep${String(episode).padStart(2, '0')}`
        : 'x';
  return `${slug}-${ep}.${lang}.${format}`;
}

export function mimeFor(format: string): string {
  switch (format) {
    case 'srt': return 'application/x-subrip';
    case 'vtt': return 'text/vtt';
    case 'ass': return 'text/x-ssa';
    case 'txt': return 'text/plain';
    case 'json': return 'application/json';
    default: return 'application/octet-stream';
  }
}
