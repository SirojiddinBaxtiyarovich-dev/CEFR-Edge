import { useMemo, useState } from 'react';
import { Spinner } from '@/components/ui';
import { CheckCircle2, Lightbulb, RotateCcw, Sparkles, XCircle } from 'lucide-react';
import { initialResponse, isAnswered } from '../check';
import { EXERCISE_LABELS, type Exercise, type OrderExercise, type Response, type Verdict } from '../types';

// ---------------------------------------------------------------------------
// Input for one exercise (shared by practice and the final assessment)
// ---------------------------------------------------------------------------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Stable shuffle of the server's word bank (same order on every render, new order on a retry). */
function shuffled(ex: OrderExercise, salt: string): { word: string; key: number }[] {
  const items = ex.words.map((word, key) => ({ word, key }));
  let seed = hash(ex.id + salt + ex.words.join(' '));
  for (let i = items.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

interface InputProps {
  ex: Exercise;
  value: Response;
  onChange: (v: Response) => void;
  onSubmit?: () => void;
  disabled?: boolean;
  /** Mark the chosen option right / wrong after checking */
  verdict?: Verdict | null;
  salt: string;
}

export function ExerciseInput({ ex, value, onChange, onSubmit, disabled, verdict, salt }: InputProps) {
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  };
  const text = typeof value === 'string' ? value : '';

  switch (ex.type) {
    case 'mc':
      return (
        <div>
          <p className="text-[15px] font-medium leading-relaxed text-navy-800">{ex.prompt}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {ex.options.map((o, i) => {
              const chosen = value === i;
              const state = verdict ? (i === verdict.answerIndex ? 'right' : chosen ? 'wrong' : 'idle') : chosen ? 'chosen' : 'idle';
              const cls = {
                right: 'border-emerald-400 bg-emerald-50 text-emerald-800',
                wrong: 'border-rose-400 bg-rose-50 text-rose-800',
                chosen: 'border-brand-500 bg-brand-50 text-brand-800',
                idle: 'border-navy-100 text-navy-700 hover:bg-navy-50',
              }[state];
              return (
                <button
                  key={i}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(i)}
                  aria-pressed={chosen}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-sm transition disabled:cursor-default ${cls}`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-bold opacity-70">
                    {String.fromCharCode(65 + i)}
                  </span>
                  {o.text}
                </button>
              );
            })}
          </div>
        </div>
      );

    case 'gap': {
      const [before, after] = ex.prompt.split('___');
      return (
        <div>
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[15px] font-medium leading-relaxed text-navy-800">
            <span>{before}</span>
            <input
              value={text}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={enter}
              disabled={disabled}
              aria-label="Your answer"
              autoComplete="off"
              spellCheck={false}
              className="input w-40 !px-3 !py-1.5 text-center font-semibold"
              placeholder="…"
            />
            <span>{after}</span>
          </p>
          {ex.hint && <p className="mt-2 text-xs text-navy-500">Hint: {ex.hint}</p>}
        </div>
      );
    }

    case 'correct':
    case 'build':
    case 'translate':
      return (
        <div>
          {ex.type === 'correct' && (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">This sentence has a mistake. Write it correctly:</p>
              <p className="mt-1.5 text-[15px] font-medium text-navy-800">{ex.prompt}</p>
            </>
          )}
          {ex.type === 'build' && (
            <>
              <p className="text-[15px] font-medium text-navy-800">{ex.prompt}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ex.cue.split('/').map((w, i) => (
                  <span key={i} className="rounded-lg bg-navy-50 px-2.5 py-1 text-sm font-medium text-navy-700">{w.trim()}</span>
                ))}
              </div>
            </>
          )}
          {ex.type === 'translate' && (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">Translate into English:</p>
              <p className="mt-1.5 text-[15px] font-medium text-navy-800">🇺🇿 {ex.uz}</p>
              {ex.hint && <p className="mt-1 text-xs text-navy-500">Hint: {ex.hint}</p>}
            </>
          )}
          <input
            value={text}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={enter}
            disabled={disabled}
            aria-label="Your answer"
            autoComplete="off"
            spellCheck={false}
            className="input mt-3"
            placeholder="Type your sentence…"
          />
        </div>
      );

    case 'order':
      return <OrderInput ex={ex} value={Array.isArray(value) ? value : []} onChange={onChange} disabled={disabled} salt={salt} />;

    case 'error':
      return (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">Tap the wrong word or phrase:</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {ex.parts.map((p, i) => {
              const chosen = value === i;
              const state = verdict ? (i === verdict.answerIndex ? 'right' : chosen ? 'wrong' : 'idle') : chosen ? 'chosen' : 'idle';
              const cls = {
                right: 'border-emerald-400 bg-emerald-50 text-emerald-800',
                wrong: 'border-rose-400 bg-rose-50 text-rose-800 line-through',
                chosen: 'border-brand-500 bg-brand-50 text-brand-800',
                idle: 'border-navy-100 text-navy-800 hover:border-brand-300',
              }[state];
              return (
                <button
                  key={i}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(i)}
                  aria-pressed={chosen}
                  className={`rounded-lg border px-2.5 py-1.5 text-[15px] font-medium transition disabled:cursor-default ${cls}`}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      );
  }
}

function OrderInput({ ex, value, onChange, disabled, salt }: { ex: OrderExercise; value: string[]; onChange: (v: Response) => void; disabled?: boolean; salt: string }) {
  const bank = useMemo(() => shuffled(ex, salt), [ex, salt]);
  // `value` holds the chosen words; track which bank tiles are used by key
  const [used, setUsed] = useState<number[]>([]);
  const placed = used.length === value.length ? used : [];

  const add = (key: number, word: string) => {
    setUsed([...placed, key]);
    onChange([...value, word]);
  };
  const remove = (pos: number) => {
    setUsed(placed.filter((_, i) => i !== pos));
    onChange(value.filter((_, i) => i !== pos));
  };

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">Put the words in the correct order:</p>
      <div className="mt-2.5 flex min-h-[46px] flex-wrap items-center gap-1.5 rounded-xl border border-dashed border-navy-200 bg-navy-50/50 p-2">
        {value.length === 0 && <span className="px-1 text-sm text-navy-400">Tap the words below…</span>}
        {value.map((w, i) => (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={() => remove(i)}
            className="rounded-lg bg-brand-600 px-2.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-default disabled:hover:bg-brand-600"
          >
            {w}
          </button>
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {bank.map(({ word, key }) => {
          const taken = placed.includes(key);
          return (
            <button
              key={key}
              type="button"
              disabled={disabled || taken}
              onClick={() => add(key, word)}
              className={`rounded-lg border px-2.5 py-1.5 text-sm font-medium transition ${
                taken ? 'border-transparent bg-navy-50 text-transparent' : 'border-navy-100 bg-surface text-navy-800 hover:border-brand-300 hover:bg-brand-50'
              }`}
            >
              {word}
            </button>
          );
        })}
      </div>
      {value.length > 0 && !disabled && (
        <button type="button" onClick={() => { setUsed([]); onChange([]); }} className="mt-2 text-xs font-semibold text-navy-500 hover:text-navy-700">
          Clear
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Feedback: why an answer is right or wrong
// ---------------------------------------------------------------------------

export function Feedback({ verdict, onAskWhy }: { verdict: Verdict; onAskWhy?: () => void }) {
  if (verdict.correct) {
    return (
      <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-sm animate-fade-in">
        <p className="flex items-center gap-2 font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Correct!</p>
        <p className="mt-1.5 leading-relaxed text-emerald-900/80">{verdict.explainUz}</p>
      </div>
    );
  }
  return (
    <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-sm animate-fade-in">
      <p className="flex items-center gap-2 font-semibold text-rose-800"><XCircle className="h-4 w-4" /> Not quite</p>
      {verdict.diff && verdict.diff.length > 0 && (
        <p className="mt-2 leading-relaxed text-navy-700">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-navy-400">Your answer:</span>
          {verdict.diff.map((d, i) => (
            <span key={i} className={d.ok ? '' : 'rounded bg-rose-200/70 px-0.5 text-rose-900 underline decoration-rose-500 decoration-wavy underline-offset-4'}>
              {d.word}{' '}
            </span>
          ))}
        </p>
      )}
      <p className="mt-2 text-navy-700">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-navy-400">Correct:</span>
        <span className="font-semibold text-emerald-800">{verdict.expected}</span>
      </p>
      <div className="mt-2.5 space-y-1.5 border-t border-rose-200/70 pt-2.5 leading-relaxed">
        {verdict.reason && <p className="text-rose-900"><span className="font-semibold">Nega xato: </span>{verdict.reason}</p>}
        <p className="text-navy-700"><span className="font-semibold">Qoida: </span>{verdict.explainUz}</p>
      </div>
      {onAskWhy && (
        <button type="button" onClick={onAskWhy} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-semibold text-brand-700 shadow-sm ring-1 ring-brand-200 transition hover:bg-brand-50">
          <Sparkles className="h-3.5 w-3.5" /> Ask the AI tutor why
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One practice exercise: answer, check, feedback, try again
// ---------------------------------------------------------------------------

export function PracticeExercise({
  ex,
  index,
  onCheck,
  onAskWhy,
}: {
  ex: Exercise;
  index: number;
  /** Mark an answer on the server; `first` is true for the first check only (that is what accuracy counts) */
  onCheck: (exerciseId: string, response: Response, first: boolean) => Promise<Verdict>;
  onAskWhy: (ex: Exercise, verdict: Verdict) => void;
}) {
  const initial = initialResponse(ex);
  const [value, setValue] = useState<Response>(initial);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [counted, setCounted] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const check = async () => {
    if (!isAnswered(ex, value) || verdict || checking) return;
    setChecking(true);
    setError(null);
    try {
      const v = await onCheck(ex.id, value, !counted);
      setVerdict(v);
      setCounted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check your answer.');
    } finally {
      setChecking(false);
    }
  };
  const retry = () => {
    setVerdict(null);
    setValue(initial);
    setRound((r) => r + 1);
  };

  return (
    <div data-exercise={ex.id} className={`rounded-2xl border bg-surface/80 p-4 transition sm:p-5 ${verdict ? (verdict.correct ? 'border-emerald-200' : 'border-rose-200') : 'border-navy-100'}`}>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{index + 1}</span>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-navy-400">{EXERCISE_LABELS[ex.type]}</span>
        {counted && !verdict && <span className="ml-auto text-[11px] text-navy-400">Second try (not counted)</span>}
      </div>
      <ExerciseInput key={round} ex={ex} value={value} onChange={setValue} onSubmit={() => void check()} disabled={!!verdict || checking} verdict={verdict} salt={String(round)} />
      {verdict ? (
        <>
          <Feedback verdict={verdict} onAskWhy={verdict.correct ? undefined : () => onAskWhy(ex, verdict)} />
          {!verdict.correct && (
            <button type="button" onClick={retry} className="btn-ghost mt-3 !px-3 !py-1.5 text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Try again
            </button>
          )}
        </>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void check()} disabled={!isAnswered(ex, value) || checking} className="btn-primary !py-2">
            {checking && <Spinner className="!border-white/40 !border-t-white" />} Check
          </button>
          {!isAnswered(ex, value) && (
            <span className="flex items-center gap-1 text-xs text-navy-400"><Lightbulb className="h-3.5 w-3.5" /> Answer first, then check</span>
          )}
          {error && <span className="text-xs text-rose-700">{error}</span>}
        </div>
      )}
    </div>
  );
}
