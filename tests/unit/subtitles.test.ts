import { describe, it, expect } from 'vitest';
import { buildCues, applyGlossary, guessLanguage, cjkRatio, cps } from '@/lib/subtitles/cue-builder';
import { toSRT, toVTT, toASS, toTXT, outputFilename } from '@/lib/subtitles/formats';

const w = (word: string, start: number, end: number, punctuated?: string) => ({
  word,
  punctuated_word: punctuated ?? word,
  start,
  end,
  confidence: 0.9,
});

describe('cue-builder: базовые правила ТЗ §11', () => {
  it('не создаёт cue длиннее 7 секунд', () => {
    const cues = buildCues(
      [{ start: 0, end: 12, confidence: 1, transcript: '', words: Array.from({ length: 20 }, (_, i) => w(`слово${i}`, i * 0.6, i * 0.6 + 0.5)) }],
      { language: 'ja' },
    );
    for (const c of cues) expect(c.end - c.start).toBeLessThanOrEqual(7.01);
  });

  it('латинская строка не длиннее 42 символов', () => {
    const cues = buildCues(
      [{ start: 0, end: 10, confidence: 1, transcript: '', words: Array.from({ length: 30 }, (_, i) => w(`word${i}`, i * 0.3, i * 0.3 + 0.25)) }],
      { language: 'en' },
    );
    for (const c of cues) {
      for (const line of c.lines) expect([...line].length).toBeLessThanOrEqual(42);
    }
  });

  it('CJK строка не длиннее 20 символов', () => {
    const text = 'これはテスト用の日本語のセリフです今日も良い天気ですね';
    const words = [...text].map((ch, i) => w(ch, i * 0.2, i * 0.2 + 0.18));
    const cues = buildCues([{ start: 0, end: words.length * 0.2, confidence: 1, transcript: text, words }], { language: 'ja' });
    for (const c of cues) {
      for (const line of c.lines) expect([...line].length).toBeLessThanOrEqual(20);
      expect(c.lines.length).toBeLessThanOrEqual(2);
    }
  });

  it('минимальная длительность cue — 1 секунда', () => {
    const cues = buildCues(
      [{ start: 0, end: 0.3, confidence: 1, transcript: '', words: [w('はい', 0, 0.3)] }],
      { language: 'ja' },
    );
    expect(cues.length).toBeGreaterThan(0);
    expect(cues[0]!.end - cues[0]!.start).toBeGreaterThanOrEqual(0.99);
  });

  it('cue не перекрываются', () => {
    const cues = buildCues(
      [
        { start: 0, end: 2, confidence: 1, transcript: '', words: [w('あ', 0, 2)] },
        { start: 2, end: 4, confidence: 1, transcript: '', words: [w('い', 2, 4)] },
      ],
      { language: 'ja' },
    );
    for (let i = 1; i < cues.length; i++) {
      expect(cues[i - 1]!.end).toBeLessThanOrEqual(cues[i]!.start + 0.01);
    }
  });
});

describe('cue-builder: глоссарий и язык', () => {
  it('глоссарий заменяет точные совпадения, не трогая остальной текст', () => {
    const cues = [{ start: 0, end: 1, lines: ['リムルは強い'] }];
    const out = applyGlossary(cues, [{ term: 'リムル', replacement: 'リムル=テンペスト' }]);
    expect(out[0]!.lines[0]).toBe('リムル=テンペストは強い');
  });

  it('guessLanguage определяет японский по канe', () => {
    expect(guessLanguage('みんな無事どうした').language).toBe('ja');
    expect(guessLanguage('hello world this is english').language).toBe('en');
    expect(guessLanguage('这是中文测试文本的句子').language).toBe('zh');
  });

  it('cjkRatio считает долю CJK', () => {
    expect(cjkRatio('あいうえお')).toBe(1);
    expect(cjkRatio('hello')).toBe(0);
  });

  it('cps считает скорость чтения', () => {
    expect(cps(['12345'], 5)).toBe(1);
    expect(cps([''], 0)).toBe(Infinity);
  });
});

describe('форматы экспорта', () => {
  const cues = [
    { start: 3.12, end: 5.279, lines: ['全員無事。', 'どうした'] },
    { start: 61.5, end: 63, lines: ['次のシーンへ'] },
  ];

  it('SRT: таймкод с запятой, нумерация', () => {
    const srt = toSRT(cues);
    expect(srt).toContain('00:00:03,120 --> 00:00:05,279');
    expect(srt.startsWith('1\n')).toBe(true);
    expect(srt).toContain('全員無事。');
    expect(Buffer.byteLength(srt, 'utf8')).toBeGreaterThan(0);
    expect(srt.charCodeAt(0)).not.toBe(0xfeff); // без BOM
  });

  it('VTT: таймкод с точкой, заголовок WEBVTT', () => {
    const vtt = toVTT(cues);
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:03.120 --> 00:00:05.279');
  });

  it('ASS: Dialogue со стилем Default', () => {
    const ass = toASS(cues, 'Тест');
    expect(ass).toContain('[Script Info]');
    expect(ass).toContain('Dialogue: 0,0:00:03.12,0:00:05.28,Default');
    expect(ass).toContain('\\N');
  });

  it('TXT: только текст', () => {
    const txt = toTXT(cues);
    expect(txt).not.toContain('-->');
    expect(txt).toContain('次のシーンへ');
  });

  it('имя файла: [slug]-[episode].[lang].[format]', () => {
    expect(outputFilename('tsuihou', 1, 9, 'ja', 'srt')).toBe('tsuihou-s01e09.ja.srt');
    expect(outputFilename('tsuihou', null, 3, 'zh', 'vtt')).toBe('tsuihou-ep03.zh.vtt');
    expect(outputFilename('tsuihou', null, null, 'en', 'json')).toBe('tsuihou-x.en.json');
  });
});
