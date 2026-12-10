import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { Badge, Card, ProgressBar } from '@/components/ui';
import type { SkillResult } from '@/services/levels';
import { SKILL_LABEL } from './utils';

const CRITERION_LABEL: Record<string, string> = {
  task: 'Task achievement', coherence: 'Coherence & organisation', fluency: 'Fluency & pronunciation', lexical: 'Vocabulary', grammar: 'Grammar',
};

function tone(pct: number): 'success' | 'warning' {
  return pct >= 60 ? 'success' : 'warning';
}

export function SkillResultView({ result }: { result: SkillResult }) {
  const d = result.detail;
  const isAuto = result.skill === 'listening' || result.skill === 'reading';
  const expired = result.status === 'expired';
  const passed = Boolean(result.passed);
  const score = result.score ?? 0;
  const pct = (score / result.maxScore) * 100;

  return (
    <div className="space-y-5">
      <Card className="text-center">
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${passed ? 'bg-emerald-50 text-emerald-600' : expired ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'}`}>
          {passed ? <CheckCircle2 className="h-7 w-7" /> : expired ? <Clock className="h-7 w-7" /> : <XCircle className="h-7 w-7" />}
        </div>
        <h2 className="mt-3 text-xl font-extrabold text-navy-800">
          {SKILL_LABEL[result.skill]}: {passed ? 'passed' : expired ? 'time expired' : 'not passed yet'}
        </h2>
        <p className="mt-1 text-5xl font-extrabold text-navy-800" data-testid="skill-score">
          {score}<span className="text-2xl text-navy-400">/{result.maxScore}</span>
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-navy-500">
          <span>Pass mark for level {result.level} ({result.levelCefr}): <b className="text-navy-800">{result.passMark}/{result.maxScore}</b></span>
          {result.cefr && <Badge>CEFR {result.cefr}</Badge>}
          <Badge tone="neutral">Try {result.number}</Badge>
        </div>
        {!passed && !expired && (
          <p className="mt-2 text-sm text-navy-500">
            You need {result.passMark - score} more {isAuto ? `correct answer${result.passMark - score === 1 ? '' : 's'}` : 'points'}. You can retake this skill; skills you passed are kept.
          </p>
        )}
        {expired && <p className="mt-2 text-sm text-navy-500">The time limit ran out before the answers were sent. You can retake this skill.</p>}
        <div className="mx-auto mt-4 max-w-sm"><ProgressBar value={pct} tone={passed ? 'success' : 'warning'} /></div>
      </Card>

      {d?.parts && (
        <Card>
          <h3 className="section-title mb-3">Score by part</h3>
          <div className="space-y-3">
            {d.parts.map((p) => (
              <div key={p.id}>
                <div className="mb-1 flex justify-between text-xs font-semibold text-navy-600"><span>{p.title}</span><span>{p.correct}/{p.total}</span></div>
                <ProgressBar value={(p.correct / p.total) * 100} tone={tone((p.correct / p.total) * 100)} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {d?.mistakes && d.mistakes.length > 0 && (
        <Card>
          <h3 className="section-title mb-1">Mistakes ({d.mistakes.length})</h3>
          {!d.answersRevealed && <p className="mb-3 text-xs text-navy-500">Correct answers are shown after you pass this skill, so a retake still tests you.</p>}
          <ul className="grid gap-2 sm:grid-cols-2">
            {d.mistakes.map((m) => (
              <li key={m.n} className="rounded-lg border border-rose-100 bg-rose-50/60 px-3 py-2 text-sm text-navy-700">
                <span className="font-bold text-navy-800">Q{m.n}</span> · you: <span className="font-semibold">{m.yourAnswer ?? '—'}</span>
                {m.correctAnswer && <> · correct: <span className="font-semibold text-emerald-700">{m.correctAnswer}</span></>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {d?.criteria && (
        <Card>
          <h3 className="section-title mb-3">CEFR criteria</h3>
          <div className="space-y-4">
            {Object.entries(d.criteria).map(([k, c]) => (
              <div key={k}>
                <div className="mb-1 flex justify-between text-xs font-semibold text-navy-600"><span>{CRITERION_LABEL[k] ?? k}</span><span>{c.score}/100</span></div>
                <ProgressBar value={c.score} tone={tone(c.score)} />
                {c.comment && <p className="mt-1 text-xs text-navy-500">{c.comment}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {d?.tasks && (
        <Card>
          <h3 className="section-title mb-3">Task by task</h3>
          <div className="space-y-4">
            {d.tasks.map((t) => (
              <div key={t.id} className="rounded-xl border border-navy-100 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-navy-800">{t.title ?? t.id}</p>
                  <Badge tone={t.score >= result.passMark ? 'success' : 'warning'}>{t.score}/100</Badge>
                </div>
                {t.words !== undefined && <p className="mt-1 text-xs text-navy-400">{t.words} words (target {t.targetWords}){t.tooShort ? ' · too short' : ''}</p>}
                {t.recorded === false && <p className="mt-1 text-xs text-amber-700">No recording was submitted for this question.</p>}
                {t.comment && <p className="mt-2 text-sm text-navy-600">{t.comment}</p>}
                {t.transcript && <p className="mt-2 rounded-lg bg-navy-50 p-2 text-xs italic text-navy-600">“{t.transcript}”</p>}
                {t.errors.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {t.errors.map((e, i) => (
                      <li key={i} className="text-xs text-navy-600">
                        <span className="rounded bg-rose-50 px-1 text-rose-700 line-through">{e.quote}</span> → <span className="rounded bg-emerald-50 px-1 font-semibold text-emerald-700">{e.fix}</span>
                        {e.note && <span className="text-navy-400"> · {e.note}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {((d?.strengths?.length ?? 0) > 0 || (d?.recommendations?.length ?? 0) > 0 || d?.summaryUz) && (
        <Card>
          {d?.strengths && d.strengths.length > 0 && (
            <>
              <h3 className="section-title mb-2">Strengths</h3>
              <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-navy-700">{d.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
            </>
          )}
          {d?.recommendations && d.recommendations.length > 0 && (
            <>
              <h3 className="section-title mb-2">What to improve</h3>
              <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-navy-700">{d.recommendations.map((s) => <li key={s}>{s}</li>)}</ul>
            </>
          )}
          {d?.summaryUz && <p className="rounded-xl bg-brand-50 p-3 text-sm text-brand-800">🇺🇿 {d.summaryUz}</p>}
        </Card>
      )}

      {d?.modelAnswers && (
        <Card>
          <h3 className="section-title mb-2">Model answers</h3>
          <div className="space-y-2">
            {Object.entries(d.modelAnswers).map(([id, text]) => (
              <details key={id} className="rounded-xl border border-navy-100 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-navy-800">{id}</summary>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-navy-600">{text}</p>
              </details>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
