import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Badge, Button, Card, ProgressBar } from '@/components/ui';
import { ApiError } from '@/services/api';
import { levels as levelsApi, isPending, type PaperContent, type SkillResult, type StartedSkill } from '@/services/levels';
import { PartView, type Answers } from './QuestionPaper';
import { ConfirmDialog, ErrorBox, TimerBadge } from './shared';
import { useCountdown, useDraft } from './utils';

/** Listening and Reading: parts with questions, one countdown, answers marked on the server. */
export function PaperRunner({
  skill,
  started,
  onFinished,
  onLeave,
}: {
  skill: 'listening' | 'reading';
  started: StartedSkill<PaperContent>;
  onFinished: (r: SkillResult) => void;
  onLeave: () => void;
}) {
  const { result, content } = started;
  const [answers, setAnswers, clearDraft] = useDraft<Answers>(`cefr-edge-mock-${result.id}`, {});
  const [partIndex, setPartIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);
  const remaining = useCountdown(result.expiresAt);

  const part = content.parts[partIndex];
  const total = content.parts.reduce((n, p) => n + p.questions.length, 0);
  const answered = Object.values(answers).filter((v) => v.trim()).length;
  const answeredIn = (i: number) => content.parts[i].questions.filter((q) => (answers[String(q.n)] ?? '').trim()).length;

  const setAnswer = (n: number, v: string) => setAnswers((a) => ({ ...a, [String(n)]: v }));

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await levelsApi.submitAnswers(skill, answers);
      clearDraft();
      if (!isPending(res)) onFinished(res);
    } catch (e) {
      submittedRef.current = false;
      setSubmitting(false);
      setConfirming(false);
      if (e instanceof ApiError && (e.status === 410 || e.status === 409)) {
        setError(e.message);
        window.setTimeout(onLeave, 2500);
      } else {
        setError(e instanceof ApiError ? e.message : 'Could not submit. Check your connection and try again.');
      }
    }
  }, [answers, clearDraft, onFinished, onLeave, skill]);

  useEffect(() => {
    if (remaining <= 0) void submit(); // time is up: send what we have
  }, [remaining, submit]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">{content.title} · Level {result.level} ({result.levelCefr})</p>
          <p className="text-sm text-navy-500">Pass mark {result.passMark}/{result.maxScore} · {answered}/{total} answered</p>
        </div>
        <TimerBadge remaining={remaining} />
      </div>
      <ProgressBar value={(answered / total) * 100} />
      {error && <div className="mt-4"><ErrorBox>{error}</ErrorBox></div>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_14rem]">
        <div>
          <PartView key={part.id} part={part} answers={answers} onAnswer={setAnswer} />
          <div className="mt-4 flex items-center justify-between">
            <Button variant="ghost" onClick={() => setPartIndex((i) => Math.max(0, i - 1))} disabled={partIndex === 0}>
              <ArrowLeft className="h-4 w-4" /> Previous part
            </Button>
            {partIndex < content.parts.length - 1 ? (
              <Button onClick={() => setPartIndex((i) => i + 1)}>Next part <ArrowRight className="h-4 w-4" /></Button>
            ) : (
              <Button onClick={() => setConfirming(true)} disabled={submitting}>Finish {content.title}</Button>
            )}
          </div>
        </div>
        <Card className="h-fit">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-navy-400">Parts</p>
          <div className="space-y-2">
            {content.parts.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPartIndex(i)}
                aria-current={i === partIndex ? 'true' : undefined}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${i === partIndex ? 'bg-brand-600 text-white' : 'bg-navy-50 text-navy-600 hover:bg-navy-100'}`}
              >
                <span>Part {i + 1}</span>
                <span className={i === partIndex ? 'text-white/80' : 'text-navy-400'}>{answeredIn(i)}/{p.questions.length}</span>
              </button>
            ))}
          </div>
          <Button variant="soft" className="mt-4 w-full" onClick={() => setConfirming(true)} disabled={submitting}>Submit {content.title}</Button>
          <div className="mt-3"><Badge tone="neutral">{content.minutes} min</Badge></div>
        </Card>
      </div>

      {confirming && (
        <ConfirmDialog
          title={`Submit ${content.title}?`}
          confirmLabel="Submit"
          busy={submitting}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void submit()}
          body={
            <>
              {answered < total ? `${total - answered} question${total - answered === 1 ? ' is' : 's are'} unanswered and will count as wrong.` : 'You answered every question.'}{' '}
              You cannot change your answers after submitting.
            </>
          }
        />
      )}
    </div>
  );
}
