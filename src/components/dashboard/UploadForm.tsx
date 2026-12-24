'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Форма новой задачи (ТЗ §10): drag-and-drop / файл / ссылка, язык, метаданные,
 * глоссарий, видимость, права на контент. Идемпотентность — заголовок Idempotency-Key.
 * Прогресс этапов после создания — на странице задачи (SSE).
 */

const LANGS = [
  { v: 'auto', label: 'Автоопределение' },
  { v: 'ja', label: 'Японский' },
  { v: 'zh', label: 'Китайский' },
  { v: 'en', label: 'Английский' },
];

interface GlossaryRow {
  term: string;
  replacement: string;
}

export default function UploadForm() {
  const router = useRouter();
  const [mode, setMode] = useState<'file' | 'url'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [dragging, setDragging] = useState(false);
  const [language, setLanguage] = useState('auto');
  const [titleName, setTitleName] = useState('');
  const [season, setSeason] = useState('');
  const [episode, setEpisode] = useState('');
  const [visibility, setVisibility] = useState('link');
  const [rights, setRights] = useState(false);
  const [glossary, setGlossary] = useState<GlossaryRow[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = '.mkv,.mp4,.avi,.mov,.webm,.m4v,.ts,.wmv,.flv,.mp3,.m4a,.wav,.flac,.ogg,.opus,.aac,video/*,audio/*';

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!rights) {
      setError('Подтвердите права на контент');
      return;
    }
    setBusy(true);
    setStage('Загрузка файла…');
    try {
      const idemKey = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const csrf = document.cookie.match(/st_csrf=([^;]+)/)?.[1] ?? '';
      let res: Response;

      if (mode === 'file') {
        if (!file) {
          setError('Выберите файл');
          setBusy(false);
          setStage('');
          return;
        }
        const form = new FormData();
        form.append('file', file);
        form.append('language', language);
        form.append('titleName', titleName);
        form.append('season', season);
        form.append('episode', episode);
        form.append('visibility', visibility);
        form.append('rightsConfirmed', '1');
        form.append('glossary', JSON.stringify(glossary.filter((g) => g.term.trim())));
        res = await fetch('/api/uploads', {
          method: 'POST',
          headers: { 'x-csrf-token': csrf, 'Idempotency-Key': idemKey },
          body: form,
        });
      } else {
        res = await fetch('/api/uploads/url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf, 'Idempotency-Key': idemKey },
          body: JSON.stringify({
            url, language, titleName,
            season: season ? parseInt(season, 10) : undefined,
            episode: episode ? parseInt(episode, 10) : undefined,
            visibility, rightsConfirmed: true,
            glossary: glossary.filter((g) => g.term.trim()),
          }),
        });
      }

      const json = await res.json();
      if (res.ok) {
        router.push(`/dashboard/uploads/${json.job.id}`);
        return;
      }
      setError(json?.error?.message ?? 'Не удалось создать задачу');
    } catch {
      setError('Сеть недоступна или загрузка прервалась. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
      setStage('');
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {/* режим */}
      <div className="flex gap-1 p-1 rounded-btn" style={{ background: 'rgba(255,255,255,0.04)', width: 'fit-content' }}>
        <button type="button" onClick={() => setMode('file')} className={`btn btn-sm ${mode === 'file' ? 'btn-primary' : 'btn-ghost'}`}>Файл</button>
        <button type="button" onClick={() => setMode('url')} className={`btn btn-sm ${mode === 'url' ? 'btn-primary' : 'btn-ghost'}`}>Прямая ссылка</button>
      </div>

      {mode === 'file' ? (
        <div
          className={`dropzone p-8 text-center ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          role="button"
          tabIndex={0}
          aria-label="Зона загрузки файла"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
        >
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className="font-head font-semibold mb-1">Перетащите файл сюда</p>
          <p className="text-muted text-sm mb-3">или нажмите, чтобы выбрать. До 2 GB, до 4 часов.</p>
          <p className="hint">MKV, MP4, AVI, MOV, WebM; аудио: MP3, M4A, WAV, FLAC, OGG…</p>
          {file ? (
            <div className="mt-4 inline-flex items-center gap-2 card px-4 py-2">
              <span className="text-sm">{file.name}</span>
              <span className="mono text-xs text-muted">{(file.size / 1048576).toFixed(1)} MB</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.stopPropagation(); setFile(null); }}>×</button>
            </div>
          ) : null}
        </div>
      ) : (
        <div>
          <label className="label" htmlFor="up-url">Прямая ссылка на медиафайл</label>
          <input id="up-url" type="url" className="field" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required />
          <p className="hint">Только http/https. Локальные и внутренние адреса отклоняются автоматически.</p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="up-lang">Язык речи</label>
          <select id="up-lang" className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}
          </select>
          <p className="hint">Язык субтитров = язык оригинала. Перевода не будет.</p>
        </div>
        <div>
          <label className="label" htmlFor="up-title">Название тайтла</label>
          <input id="up-title" className="field" value={titleName} onChange={(e) => setTitleName(e.target.value)} placeholder="Например: Hyouken no Majutsushi" />
        </div>
        <div>
          <label className="label" htmlFor="up-season">Сезон</label>
          <input id="up-season" className="field mono" inputMode="numeric" value={season} onChange={(e) => setSeason(e.target.value.replace(/\D/g, ''))} placeholder="1" />
        </div>
        <div>
          <label className="label" htmlFor="up-episode">Эпизод</label>
          <input id="up-episode" className="field mono" inputMode="numeric" value={episode} onChange={(e) => setEpisode(e.target.value.replace(/\D/g, ''))} placeholder="9" />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="up-visibility">Видимость</label>
        <select id="up-visibility" className="field" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
          <option value="public">Публичная — попадёт в каталог после одобрения</option>
          <option value="unlisted">Непубличная — только для меня</option>
          <option value="link">Доступна по ссылке</option>
        </select>
      </div>

      {/* глоссарий */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="label mb-0">Глоссарий имён и терминов</label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGlossary((g) => [...g, { term: '', replacement: '' }])}>
            + Добавить
          </button>
        </div>
        <p className="hint mb-2">Как движок должен записывать имена. Например: «Limuru» → «リムル». Применяется к распознаванию и постобработке, не меняя остальной текст.</p>
        {glossary.map((row, i) => (
          <div key={i} className="flex gap-2 mb-2">
            <input
              className="field"
              placeholder="Как звучит/как в аудио"
              value={row.term}
              onChange={(e) => setGlossary((g) => g.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))}
            />
            <input
              className="field"
              placeholder="Правильное написание"
              value={row.replacement}
              onChange={(e) => setGlossary((g) => g.map((x, j) => (j === i ? { ...x, replacement: e.target.value } : x)))}
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGlossary((g) => g.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
      </div>

      <label className="flex items-start gap-2 text-sm text-muted">
        <input type="checkbox" className="mt-1" checked={rights} onChange={(e) => setRights(e.target.checked)} />
        <span>
          Подтверждаю: у меня есть права или разрешение на этот контент, и я несу ответственность за его загрузку.{' '}
          <a className="link" href="/rules" target="_blank" rel="noreferrer">Правила</a>
        </span>
      </label>

      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {stage ? <p className="hint">{stage}</p> : null}

      <button type="submit" className="btn btn-primary w-full md:w-auto btn-lg" disabled={busy}>
        {busy ? 'Отправляем…' : 'Создать задачу'}
      </button>
    </form>
  );
}
