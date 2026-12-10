import { useCallback, useEffect, useRef, useState } from 'react';
import { PenLine } from 'lucide-react';
import { Badge, Button, Card, Spinner } from '@/components/ui';
import { ApiError } from '@/services/api';
import { levels as levelsApi, isPending, type SkillResult, type StartedSkill, type WritingContent } from '@/services/levels';
import { ConfirmDialog, ErrorBox, TimerBadge } from './shared';
import { useCountdown, useDraft } from './utils';

const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export function WritingRunner({
  started,
  onFinished,
  onPending,
  onLeave,
}: {
  started: StartedSkill<WritingContent>;
  onFinished: (r: SkillResult) => void;
  onPending: (r: SkillResult, message: string) => void;
  onLeave: () => void;
}) {
  const { result, content } = started;
  const [texts, setTexts, clearDraft] = useDraft<Record<string, string>>(`cefr-edge-mock-${result.id}`, {});
  const [taskIndex, setTaskIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);
  const remaining = useCountdown(result.expiresAt);
  const task = content.tasks[taskIndex];
  const text = texts[task.id] ?? '';
  const words = wordCount(text);

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await levelsApi.submitAnswers('writing', texts);
      clearDraft();
      if (isPending(res)) onPending(res.result, res.error);
      else onFinished(res);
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
  }, [clearDraft, onFinished, onLeave, onPending, texts]);

  useEffect(() => {
    if (remaining <= 0) void submit();
  }, [remaining, submit]);

  if (submitting) {
    return (
      <Card className="flex flex-col items-center gap-4 py-16 text-center">
        <Spinner className="h-8 w-8" />
        <p className="text-lg font-bold text-navy-800">The AI examiner is marking your Writing…</p>
        <p className="max-w-sm text-sm text-navy-500">It checks every task against the CEFR criteria. This can take up to a minute. Please do not close this page.</p>
      </Card>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">Writing · Level {result.level} ({result.levelCefr})</p>
          <p className="text-sm text-navy-500">Pass mark {result.passMark}/{result.maxScore} · marked by AI against CEFR criteria</p>
        </div>
        <TimerBadge remaining={remaining} />
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}

      <div role="tablist" aria-label="Writing tasks" className="mb-4 flex flex-wrap gap-2">
        {content.tasks.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={i === taskIndex}
            onClick={() => setTaskIndex(i)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${i === taskIndex ? 'bg-brand-600 text-white' : 'bg-navy-50 text-navy-600 hover:bg-navy-100'}`}
          >
            {t.title} <span className="ml-1 text-xs opacity-80">{wordCount(texts[t.id] ?? '')} words</span>
          </button>
        ))}
      </div>

      <Card>
        {task.showBrief && (
          <div className="mb-4 rounded-xl border border-navy-100 bg-navy-50/50 p-4 text-sm leading-relaxed text-navy-700">
            <p className="mb-1 font-bold text-navy-800">{content.brief.title}</p>
            <p className="whitespace-pre-line">{content.brief.text}</p>
          </div>
        )}
        <h2 className="text-lg font-bold text-navy-800">{task.title}</h2>
        <p className="mt-1 text-sm text-navy-600">{task.prompt}</p>
        <textarea
          aria-label={`${task.title} answer`}
          value={text}
          onChange={(e) => setTexts((prev) => ({ ...prev, [task.id]: e.target.value }))}
          rows={task.id === 'W2' ? 14 : 9}
          maxLength={6000}
          spellCheck
          className="mt-4 w-full rounded-xl border border-navy-200 bg-surface p-3 text-sm leading-relaxed text-navy-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
          placeholder="Type your answer here…"
        />
        <div className="mt-2 flex items-center justify-between text-xs">
          <span className={words < task.minWords ? 'text-amber-700' : 'text-emerald-700'}>
            <PenLine className="mr-1 inline h-3.5 w-3.5" />{words} words · target {task.targetWords}
          </span>
          {words < task.minWords && <Badge tone="warning">Too short (min {task.minWords})</Badge>}
        </div>
      </Card>

      <div className="mt-4 flex justify-end">
        <Button onClick={() => setConfirming(true)}>Finish Writing</Button>
      </div>

      {confirming && (
        <ConfirmDialog
          title="Submit your Writing?"
          confirmLabel="Submit for marking"
          busy={submitting}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void submit()}
          body={<>An empty or very short task scores very low. You cannot change your answers after submitting.</>}
        />
      )}
    </div>
  );
}
