import { useState } from 'react';
import { ArrowLeft, ArrowRight, Award, CheckCircle2, ClipboardCheck, RotateCcw, XCircle } from 'lucide-react';
import { Confetti } from '@/components/Confetti';
import { Spinner } from '@/components/ui';
import { initialResponse, isAnswered } from '../check';
import type { AssessmentResult } from '../progress';
import { EXERCISE_LABELS, type Exercise, type LessonMeta, type Response, type Verdict } from '../types';
import { ExerciseInput, Feedback } from './Exercise';

type Phase = 'intro' | 'taking' | 'saving' | 'done';

export function Assessment({
  items,
  passMark,
  bestScore,
  completed,
  next,
  onSubmit,
  onAskWhy,
  onOpenLesson,
}: {
  items: Exercise[];
  passMark: number;
  bestScore: number | null;
  completed: boolean;
  next: LessonMeta | null;
  /** Send every answer (question id → response) to be marked by the server */
  onSubmit: (answers: Record<string, Response>) => Promise<AssessmentResult>;
  onAskWhy: (ex: Exercise, v: Verdict) => void;
  onOpenLesson: (id: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [round, setRound] = useState(0);
  const [answers, setAnswers] = useState<Response[]>(() => items.map(initialResponse));
  const [current, setCurrent] = useState(0);
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answered = answers.filter((a, i) => isAnswered(items[i], a)).length;
  const all = answered === items.length;

  const start = () => {
    setAnswers(items.map(initialResponse));
    setCurrent(0);
    setResult(null);
    setError(null);
    setRound((r) => r + 1);
    setPhase('taking');
  };

  const submit = async () => {
    setPhase('saving');
    setError(null);
    try {
      setResult(await onSubmit(Object.fromEntries(items.map((ex, i) => [ex.id, answers[i]]))));
      setPhase('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your result.');
      setPhase('taking');
    }
  };

  if (phase === 'intro') {
    return (
      <div className="rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50/80 to-transparent p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white">
            <ClipboardCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-bold text-navy-800">Final lesson assessment</p>
            <p className="mt-1 text-sm leading-relaxed text-navy-600">
              {items.length} questions, no hints and no feedback until you finish. The answers are shown once you pass. Score <span className="font-semibold">{passMark}%</span> or more to complete the lesson.
              You can retake it as many times as you like; your best score is kept.
            </p>
            {bestScore !== null && (
              <p className="mt-2 text-sm text-navy-600">
                Best score so far: <span className={`font-bold ${bestScore >= passMark ? 'text-emerald-700' : 'text-amber-700'}`}>{bestScore}%</span>
                {completed && ' · lesson completed ✓'}
              </p>
            )}
            <button type="button" onClick={start} className="btn-primary mt-4">
              {bestScore === null ? 'Start the assessment' : 'Retake the assessment'} <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'done' && result) {
    const passed = result.passed;
    const review = new Map((result.review ?? []).map((r) => [r.id, r.verdict]));
    return (
      <div className="space-y-4">
        <Confetti fire={result.newlyCompleted} />
        <div className={`rounded-2xl border p-5 text-center sm:p-6 ${passed ? 'border-emerald-200 bg-emerald-50/70' : 'border-amber-200 bg-amber-50/70'}`}>
          <div className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full text-2xl font-extrabold text-white ${passed ? 'bg-emerald-500' : 'bg-amber-500'}`}>
            {result.score}%
          </div>
          <p className="mt-3 text-lg font-bold text-navy-800">
            {passed ? (result.newlyCompleted ? 'Lesson completed! 🎉' : 'Passed again — well done!') : 'Not yet — you need ' + passMark + '%'}
          </p>
          <p className="mt-1 text-sm text-navy-600">
            {result.correct} of {result.total} correct.{' '}
            {passed ? 'Review any mistakes below, then move on.' : "The answers are shown once you pass. Review the lesson's rules and practice, then try again."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={start} className="btn-ghost">
              <RotateCcw className="h-4 w-4" /> Retake
            </button>
            {passed && next && (
              <button type="button" onClick={() => onOpenLesson(next.id)} className="btn-primary">
                Next lesson: {next.title} <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {result.review ? (
          <div className="space-y-3">
            {items.map((ex, i) => {
              const v = review.get(ex.id);
              if (!v) return null;
              return (
                <div key={ex.id} className={`rounded-2xl border bg-surface/80 p-4 ${v.correct ? 'border-emerald-200' : 'border-rose-200'}`}>
                  <div className="mb-2 flex items-center gap-2">
                    {v.correct ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-rose-600" />}
                    <span className="text-xs font-semibold text-navy-500">Question {i + 1} · {EXERCISE_LABELS[ex.type]}</span>
                  </div>
                  <ExerciseInput ex={ex} value={answers[i]} onChange={() => {}} disabled verdict={v} salt={`t${round}`} />
                  <Feedback verdict={v} onAskWhy={v.correct ? undefined : () => onAskWhy(ex, v)} />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-navy-100 bg-surface/80 p-4 sm:p-5">
            <p className="text-sm font-semibold text-navy-800">Your score by question type</p>
            <ul className="mt-3 space-y-2">
              {result.parts.map((p) => (
                <li key={p.type} className="flex items-center gap-3 text-sm">
                  <span className="w-44 shrink-0 text-navy-700">{p.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-navy-100">
                    <span
                      className={`block h-full rounded-full ${p.correct === p.total ? 'bg-emerald-500' : p.correct === 0 ? 'bg-rose-500' : 'bg-amber-500'}`}
                      style={{ width: `${(100 * p.correct) / p.total}%` }}
                    />
                  </span>
                  <span className="w-10 shrink-0 text-right font-semibold tabular-nums text-navy-700">{p.correct}/{p.total}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  const ex = items[current];
  return (
    <div className="rounded-2xl border border-navy-100 bg-surface/80 p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-navy-700">
          <Award className="h-4 w-4 text-brand-600" /> Question {current + 1} of {items.length}
        </span>
        <span className="text-xs text-navy-400">{EXERCISE_LABELS[ex.type]}</span>
      </div>
      <div className="mb-4 flex gap-1" aria-hidden>
        {items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            tabIndex={-1}
            onClick={() => setCurrent(i)}
            className={`h-1.5 flex-1 rounded-full transition ${i === current ? 'bg-brand-600' : isAnswered(it, answers[i]) ? 'bg-brand-300' : 'bg-navy-100'}`}
          />
        ))}
      </div>

      <ExerciseInput
        key={`${round}-${current}`}
        ex={ex}
        value={answers[current]}
        onChange={(v) => setAnswers((a) => a.map((x, i) => (i === current ? v : x)))}
        onSubmit={() => current < items.length - 1 && setCurrent(current + 1)}
        salt={`t${round}`}
      />

      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="mt-5 flex items-center justify-between gap-2">
        <button type="button" onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={current === 0} className="btn-ghost !px-3.5 disabled:opacity-40">
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Previous</span>
        </button>
        <span className="text-xs text-navy-400">{answered}/{items.length} answered</span>
        {current < items.length - 1 ? (
          <button type="button" onClick={() => setCurrent((c) => c + 1)} className="btn-primary !px-3.5">
            <span className="hidden sm:inline">Next</span> <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button type="button" onClick={() => void submit()} disabled={!all || phase === 'saving'} className="btn-primary !px-3.5">
            {phase === 'saving' ? <Spinner className="!border-white/40 !border-t-white" /> : <CheckCircle2 className="h-4 w-4" />} Finish
          </button>
        )}
      </div>
      {!all && current === items.length - 1 && <p className="mt-2 text-right text-xs text-navy-400">Answer every question to finish.</p>}
    </div>
  );
}
