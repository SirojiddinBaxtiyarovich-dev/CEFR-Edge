import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Headphones } from 'lucide-react';
import { Card, Spinner } from '@/components/ui';
import { levels as levelsApi, type Part, type Question } from '@/services/levels';

export type Answers = Record<string, string>;

const GAP = /\{(\d+)\}/g;

/** A text with {n} markers rendered with a text box in place of each marker. */
function GapText({ text, answers, onChange }: { text: string; answers: Answers; onChange: (n: number, v: string) => void }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1 text-sm leading-8 text-navy-700">
      {lines.map((line, li) => {
        if (!line.trim()) return <div key={li} className="h-2" />;
        const pieces = line.split(GAP);
        return (
          <p key={li}>
            {pieces.map((piece, i) =>
              i % 2 === 0 ? (
                <Fragment key={i}>{piece}</Fragment>
              ) : (
                <input
                  key={i}
                  aria-label={`Question ${piece}`}
                  placeholder={piece}
                  value={answers[piece] ?? ''}
                  maxLength={60}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => onChange(Number(piece), e.target.value)}
                  className="mx-1 inline-block w-32 rounded-lg border border-navy-200 bg-surface px-2 py-0.5 text-center text-sm font-semibold text-navy-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
                />
              ),
            )}
          </p>
        );
      })}
    </div>
  );
}

function PassageBlock({ text, title }: { text: string; title?: string }) {
  return (
    <div className="max-h-[28rem] overflow-y-auto rounded-xl border border-navy-100 bg-navy-50/50 p-4 text-sm leading-relaxed text-navy-700">
      {title && <p className="mb-2 font-bold text-navy-800">{title}</p>}
      {text.split('\n\n').map((p, i) => (
        <p key={i} className="mb-3 whitespace-pre-line last:mb-0">{p}</p>
      ))}
    </div>
  );
}

function ChoiceQuestion({ q, value, onChange }: { q: Question; value?: string; onChange: (v: string) => void }) {
  return (
    <div className="rounded-xl border border-navy-100 p-4">
      {q.context && <p className="mb-2 text-xs font-semibold text-brand-700">{q.context}</p>}
      <p className="text-sm font-semibold text-navy-800"><span className="mr-2 text-navy-400">{q.n}.</span>{q.prompt}</p>
      <div role="radiogroup" aria-label={`Question ${q.n}`} className="mt-2 space-y-1.5">
        {q.options?.map((o) => {
          const selected = value === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(o.key)}
              className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition ${selected ? 'border-brand-500 bg-brand-50 text-navy-800' : 'border-navy-100 bg-surface text-navy-700 hover:border-brand-300'}`}
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${selected ? 'bg-brand-600 text-white' : 'bg-navy-50 text-navy-500'}`}>{o.key}</span>
              <span>{o.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MatchQuestion({ q, part, value, onChange }: { q: Question; part: Part; value?: string; onChange: (v: string) => void }) {
  return (
    <div className="rounded-xl border border-navy-100 p-4">
      {q.context && <p className="mb-3 text-sm leading-relaxed text-navy-700">{q.context}</p>}
      <label className="flex flex-wrap items-center gap-3 text-sm font-semibold text-navy-800">
        <span><span className="mr-2 text-navy-400">{q.n}.</span>{q.prompt}</span>
        <select
          aria-label={`Question ${q.n}`}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          className="rounded-lg border border-navy-200 bg-surface px-2 py-1.5 text-sm font-semibold text-navy-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
        >
          <option value="">Choose…</option>
          {part.sharedOptions?.map((o) => (
            <option key={o.key} value={o.key}>
              {o.key}{part.image ? '' : ` – ${o.text.length > 70 ? `${o.text.slice(0, 70)}…` : o.text}`}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Streams a protected recording through the JWT and plays it; the server only serves it during the paper. */
export function PartAudio({ part }: { part: Part }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setSrc(null);
    setError(null);
    if (part.audioUrl) {
      levelsApi
        .audio(part.audioUrl)
        .then((blob) => {
          if (cancelled) return;
          url = URL.createObjectURL(blob);
          setSrc(url);
        })
        .catch(() => !cancelled && setError('The recording could not be loaded. Check your connection and reload the page.'));
    }
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [part.audioUrl]);

  return (
    <div className="mb-4 rounded-xl border border-brand-200 bg-brand-50 p-3">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-brand-800"><Headphones className="h-4 w-4" /> Recording · {part.title.split(' · ')[0]}</p>
      {error ? (
        <p role="alert" className="flex items-center gap-2 text-sm text-rose-700"><AlertTriangle className="h-4 w-4" />{error}</p>
      ) : src ? (
        <audio controls src={src} className="w-full" aria-label={`Recording for ${part.title}`} />
      ) : (
        <div className="flex items-center gap-2 text-sm text-navy-500"><Spinner /> Loading recording…</div>
      )}
    </div>
  );
}

export function PartView({ part, answers, onAnswer }: { part: Part; answers: Answers; onAnswer: (n: number, v: string) => void }) {
  const gapQuestions = part.questions.filter((q) => q.type === 'gap');
  const others = part.questions.filter((q) => q.type !== 'gap');
  const set = (n: number) => (v: string) => onAnswer(n, v);
  const gapOnly = part.passage && gapQuestions.length === part.questions.length;

  let body: ReactNode;
  if (gapOnly) {
    body = <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-4"><GapText text={part.passage ?? ''} answers={answers} onChange={onAnswer} /></div>;
  } else {
    body = (
      <>
        {part.passage && <PassageBlock text={part.passage} />}
        {part.passageTitle && <p className="mb-2 text-sm font-bold text-navy-800">{part.passageTitle}</p>}
        {part.summary && (
          <div className="mt-4 rounded-xl border border-navy-100 bg-navy-50/50 p-4"><GapText text={part.summary} answers={answers} onChange={onAnswer} /></div>
        )}
      </>
    );
  }

  return (
    <Card>
      <h2 className="text-lg font-bold text-navy-800">{part.title}</h2>
      <p className="mt-1 mb-4 text-sm text-navy-500">{part.instruction}</p>
      {part.audioUrl && (part.audioAvailable === false ? (
        <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">The recording for this part is not available.</p>
      ) : (
        <PartAudio part={part} />
      ))}
      {part.imageUrl && (
        <img src={levelsApi.assetUrl(part.imageUrl)} alt={`Map for ${part.title}`} className="mb-4 max-h-96 rounded-xl border border-navy-100" />
      )}
      {part.sharedOptions && !part.image && (
        <ul className="mb-4 space-y-1 rounded-xl border border-navy-100 bg-navy-50/50 p-3 text-sm text-navy-700">
          {part.sharedOptions.map((o) => (
            <li key={o.key}><span className="mr-2 font-bold text-brand-700">{o.key}</span>{o.text}</li>
          ))}
        </ul>
      )}
      {part.sharedOptions && part.image && (
        <p className="mb-4 text-sm text-navy-600">Choose one letter ({part.sharedOptions[0].key}–{part.sharedOptions[part.sharedOptions.length - 1].key}) from the map for each place.</p>
      )}
      {body}
      {others.length > 0 && (
        <div className="mt-4 space-y-3">
          {others.map((q) =>
            q.type === 'match' ? (
              <MatchQuestion key={q.n} q={q} part={part} value={answers[String(q.n)]} onChange={set(q.n)} />
            ) : (
              <ChoiceQuestion key={q.n} q={q} value={answers[String(q.n)]} onChange={set(q.n)} />
            ),
          )}
        </div>
      )}
    </Card>
  );
}
