import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, FileText, Headphones, Layers, Lock, Mic, PenLine, RotateCcw, Trophy, XCircle } from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, ProgressBar, Spinner } from '@/components/ui';
import { Confetti } from '@/components/Confetti';
import { PaperRunner } from '@/components/mock/PaperRunner';
import { SkillResultView } from '@/components/mock/SkillResultView';
import { SKILL_LABEL } from '@/components/mock/utils';
import { SpeakingRunner } from '@/components/mock/SpeakingRunner';
import { WritingRunner } from '@/components/mock/WritingRunner';
import { useAuth } from '@/context/AuthContext';
import { useExamFocus } from '@/seasons';
import { ApiError } from '@/services/api';
import {
  isPending,
  levels as levelsApi,
  SKILLS,
  type Attempt,
  type LevelOverview,
  type PaperContent,
  type Skill,
  type SkillOverview,
  type SkillResult,
  type SpeakingContent,
  type StartedSkill,
  type WritingContent,
} from '@/services/levels';

type View =
  | { name: 'overview' }
  | { name: 'run'; skill: Skill; started: StartedSkill<unknown> }
  | { name: 'result'; result: SkillResult; unlockedLevel: number | null }
  | { name: 'pending'; result: SkillResult; message: string };

const ICONS = { listening: Headphones, reading: FileText, writing: PenLine, speaking: Mic } as const;

export function LevelsPage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<LevelOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ name: 'overview' });
  useExamFocus(view.name === 'run'); // seasonal motion pauses while a level exam is running
  const [busy, setBusy] = useState<Skill | null>(null);
  const levelRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await levelsApi.me();
      setOverview(data);
      levelRef.current = data.currentLevel;
      return data;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your level.');
      return null;
    }
  }, []);

  useEffect(() => {
    if (user && !user.isDemo) void load();
  }, [user, load]);

  const backToOverview = useCallback(() => {
    setView({ name: 'overview' });
    void load();
  }, [load]);

  const startSkill = async (skill: Skill) => {
    setBusy(skill);
    setError(null);
    try {
      setView({ name: 'run', skill, started: await levelsApi.start<unknown>(skill) });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start this skill.');
      void load();
    } finally {
      setBusy(null);
    }
  };

  const finished = useCallback(
    async (result: SkillResult) => {
      const before = levelRef.current;
      const data = await load();
      const unlocked = data && before !== null && data.currentLevel > before ? data.currentLevel : null;
      setView({ name: 'result', result, unlockedLevel: unlocked });
    },
    [load],
  );

  const pending = useCallback((result: SkillResult, message: string) => setView({ name: 'pending', result, message }), []);

  const openResult = async (id: number) => {
    setError(null);
    try {
      setView({ name: 'result', result: await levelsApi.result(id), unlockedLevel: null });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the result.');
    }
  };

  const regrade = async (skill: 'writing' | 'speaking') => {
    setBusy(skill);
    setError(null);
    try {
      const res = await levelsApi.regrade(skill);
      if (isPending(res)) pending(res.result, res.error);
      else await finished(res);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Grading failed. Try again in a minute.');
    } finally {
      setBusy(null);
    }
  };

  if (!user || user.isDemo) {
    return (
      <div>
        <PageHeader title="Level Path" subtitle="Pass the four-skill CEFR mock exam to unlock the next level." icon={Layers} />
        <EmptyState
          title="Create a free account to take the level exams"
          hint="Your level and every exam result are saved to your account, so demo mode cannot take them."
        />
      </div>
    );
  }

  if (view.name === 'run') {
    const props = { onLeave: backToOverview, onFinished: (r: SkillResult) => void finished(r) };
    return (
      <div>
        {(view.skill === 'listening' || view.skill === 'reading') && (
          <PaperRunner skill={view.skill} started={view.started as StartedSkill<PaperContent>} {...props} />
        )}
        {view.skill === 'writing' && <WritingRunner started={view.started as StartedSkill<WritingContent>} onPending={pending} {...props} />}
        {view.skill === 'speaking' && <SpeakingRunner started={view.started as StartedSkill<SpeakingContent>} onPending={pending} {...props} />}
      </div>
    );
  }

  if (view.name === 'pending') {
    const skill = view.result.skill as 'writing' | 'speaking';
    return (
      <div className="mx-auto max-w-xl">
        <Card className="text-center">
          <Clock className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-3 text-xl font-extrabold text-navy-800">Your {SKILL_LABEL[skill]} is saved</h1>
          <p className="mt-2 text-sm text-navy-500">{view.message}. Nothing is lost: press the button to have it marked again.</p>
          {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="ghost" onClick={backToOverview}>Back to level path</Button>
            <Button onClick={() => void regrade(skill)} disabled={busy === skill}>
              {busy === skill ? <Spinner /> : <><RotateCcw className="h-4 w-4" /> Mark it again</>}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (view.name === 'result') {
    return (
      <ResultPage
        result={view.result}
        unlockedLevel={view.unlockedLevel}
        overview={overview}
        onBack={backToOverview}
        onRetake={(s) => {
          setView({ name: 'overview' });
          void startSkill(s);
        }}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Level Path"
        subtitle="Take the four-skill CEFR mock exam. To unlock the next level you must pass Listening, Reading, Writing and Speaking: a high total is not enough."
        icon={Layers}
      />
      {error && (
        <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>
      )}
      {!overview ? (
        error ? <Button onClick={() => void load()} variant="soft">Try again</Button> : <div className="flex justify-center py-16"><Spinner /></div>
      ) : (
        <Overview
          overview={overview}
          busy={busy}
          onStart={(s) => void startSkill(s)}
          onView={(id) => void openResult(id)}
          onRegrade={(s) => void regrade(s)}
        />
      )}
    </div>
  );
}

function ResultPage({
  result,
  unlockedLevel,
  overview,
  onBack,
  onRetake,
}: {
  result: SkillResult;
  unlockedLevel: number | null;
  overview: LevelOverview | null;
  onBack: () => void;
  onRetake: (s: Skill) => void;
}) {
  const unlockedLabel = unlockedLevel && overview ? overview.levels.find((l) => l.level === unlockedLevel)?.cefr : null;
  const canRetake = result.passed === false && result.level === overview?.currentLevel;
  return (
    <div className="mx-auto max-w-2xl">
      <Confetti fire={Boolean(unlockedLevel)} />
      {unlockedLevel && (
        <Card className="mb-5 border-emerald-200 bg-emerald-50 text-center">
          <Trophy className="mx-auto h-9 w-9 text-amber-500" />
          <h1 className="mt-2 text-2xl font-extrabold text-navy-800">Level {unlockedLevel} unlocked!</h1>
          <p className="mt-1 text-sm text-navy-600">You passed all four skills. Welcome to {unlockedLabel}.</p>
        </Card>
      )}
      <SkillResultView result={result} />
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Button variant={result.passed ? 'primary' : 'soft'} onClick={onBack}>Back to level path</Button>
        {canRetake && (
          <Button onClick={() => onRetake(result.skill)}>
            <RotateCcw className="h-4 w-4" /> Retake {SKILL_LABEL[result.skill]}
          </Button>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-navy-400">
        Scores come from the mock exam and CEFR criteria in this app. They are not an official CEFR certificate.
      </p>
    </div>
  );
}

function Overview({
  overview,
  busy,
  onStart,
  onView,
  onRegrade,
}: {
  overview: LevelOverview;
  busy: Skill | null;
  onStart: (s: Skill) => void;
  onView: (id: number) => void;
  onRegrade: (s: 'writing' | 'speaking') => void;
}) {
  const o = overview;
  const attempt = o.attempt;
  const passedCount = attempt?.passedCount ?? 0;
  const skillOverview = (s: Skill): SkillOverview | null => attempt?.skills[s] ?? null;

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand-600">Your level</p>
            <p className="mt-1 text-4xl font-extrabold text-navy-800">
              Level {o.currentLevel} <span className="text-brand-500">· {o.cefr}</span>
            </p>
            {o.atTopLevel ? (
              <p className="mt-2 flex items-center gap-2 text-sm text-navy-500"><Trophy className="h-4 w-4 text-amber-500" /> You have reached the top level. Well done!</p>
            ) : (
              <p className="mt-2 max-w-xl text-sm text-navy-500">
                Pass <span className="font-bold text-navy-800">all four skills</span> of the {o.mock.title} to unlock Level {o.currentLevel + 1}.
                Each skill is judged on its own: you can retake only the skills you did not pass.
              </p>
            )}
          </div>
          {!o.atTopLevel && (
            <div className="sm:text-right" data-testid="skills-passed">
              <p className="text-3xl font-extrabold text-navy-800">{passedCount}<span className="text-lg text-navy-400">/4</span></p>
              <p className="text-xs text-navy-500">skills passed</p>
            </div>
          )}
        </div>
      </Card>

      {!o.atTopLevel && (
        <section aria-label="Mock exam skills">
          <h2 className="section-title mb-3">Mock exam · {o.mock.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {SKILLS.map((s) => (
              <SkillCard
                key={s}
                skill={s}
                info={skillOverview(s)}
                fallback={o.thresholds?.[s] ?? null}
                unavailable={o.unavailable[s]}
                busy={busy === s}
                onStart={() => onStart(s)}
                onView={onView}
                onRegrade={onRegrade}
              />
            ))}
          </div>
          {!o.mock.listeningAvailable && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              The Listening recordings for this mock have not been added to the server yet, so Listening cannot be taken and the next level cannot be unlocked until they are.
            </p>
          )}
        </section>
      )}

      <section aria-label="Level ladder">
        <h2 className="section-title mb-3">The ladder</h2>
        <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {o.levels.map((l) => (
            <li
              key={l.level}
              aria-current={l.status === 'current' ? 'step' : undefined}
              className={`rounded-2xl border p-4 ${l.status === 'current' ? 'border-brand-400 bg-brand-50 shadow-soft' : l.status === 'passed' ? 'border-emerald-200 bg-emerald-50/60' : 'border-navy-100 bg-surface opacity-80'}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-navy-500">Level {l.level}</span>
                {l.status === 'passed' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Passed" /> : l.status === 'locked' ? <Lock className="h-4 w-4 text-navy-300" aria-label="Locked" /> : <Badge>Current</Badge>}
              </div>
              <p className="mt-1 text-2xl font-extrabold text-navy-800">{l.cefr}</p>
              {l.thresholds ? (
                <p className="mt-2 text-[11px] leading-4 text-navy-500">
                  L/R {l.thresholds.listening.passMark}/{l.thresholds.listening.max}<br />W/S {l.thresholds.writing.passMark}/{l.thresholds.writing.max}
                </p>
              ) : (
                <p className="mt-2 text-xs text-navy-500">Top level</p>
              )}
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Exam history">
        <h2 className="section-title mb-3">Your mock exams</h2>
        {o.history.length === 0 && !attempt ? (
          <EmptyState title="No exams yet" hint="Every skill result is saved here, passed or not." />
        ) : (
          <ul className="space-y-2">
            {[...(attempt ? [attempt] : []), ...o.history].map((a) => <AttemptRow key={a.id} attempt={a} onView={onView} />)}
          </ul>
        )}
      </section>
    </div>
  );
}

const STATE_BADGE: Record<string, { tone: 'brand' | 'success' | 'warning' | 'error' | 'neutral'; label: string }> = {
  not_started: { tone: 'neutral', label: 'Not started' },
  in_progress: { tone: 'brand', label: 'In progress' },
  grading: { tone: 'warning', label: 'Waiting for marking' },
  passed: { tone: 'success', label: 'Passed' },
  failed: { tone: 'error', label: 'Not passed' },
};

function SkillCard({
  skill,
  info,
  fallback,
  unavailable: unavailableNow,
  busy,
  onStart,
  onView,
  onRegrade,
}: {
  skill: Skill;
  info: SkillOverview | null;
  fallback: { passMark: number; max: number } | null;
  unavailable: string | null;
  busy: boolean;
  onStart: () => void;
  onView: (id: number) => void;
  onRegrade: (s: 'writing' | 'speaking') => void;
}) {
  const Icon = ICONS[skill];
  const state = info?.state ?? 'not_started';
  const passMark = info?.passMark ?? fallback?.passMark ?? 0;
  const max = info?.max ?? fallback?.max ?? 100;
  const latest = info?.latest ?? null;
  const badge = STATE_BADGE[state];
  const unavailable = info?.unavailableReason ?? unavailableNow;

  return (
    <Card className={state === 'passed' ? 'border-emerald-200 bg-emerald-50/50' : ''}>
      <div data-testid={`skill-${skill}`} data-state={state}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon className="h-5 w-5" /></div>
            <div>
              <h3 className="font-bold text-navy-800">{SKILL_LABEL[skill]}</h3>
              <p className="text-xs text-navy-500">
                {skill === 'listening' || skill === 'reading' ? 'Auto-marked' : 'AI-marked on CEFR criteria'} · pass mark {passMark}/{max}
                {info ? ` · ${info.minutes} min` : ''}
              </p>
            </div>
          </div>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>

        {latest && latest.score !== null && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs font-semibold text-navy-600">
              <span>Latest score{info && info.tries > 1 ? ` (try ${latest.number})` : ''}</span>
              <span>{latest.score}/{latest.maxScore}{latest.cefr ? ` · ${latest.cefr}` : ''}</span>
            </div>
            <ProgressBar value={(latest.score / latest.maxScore) * 100} tone={latest.passed ? 'success' : 'warning'} />
          </div>
        )}
        {unavailable && state !== 'passed' && <p className="mt-3 text-xs text-amber-700">{unavailable}</p>}

        <div className="mt-4 flex flex-wrap gap-2">
          {state === 'passed' && latest && (
            <Button variant="soft" onClick={() => onView(latest.id)}><CheckCircle2 className="h-4 w-4" /> View result</Button>
          )}
          {state === 'failed' && latest && (
            <>
              <Button variant="ghost" onClick={() => onView(latest.id)}>View feedback</Button>
              <Button onClick={onStart} disabled={busy || Boolean(unavailable)}>{busy ? <Spinner /> : <><RotateCcw className="h-4 w-4" /> Retake {SKILL_LABEL[skill]}</>}</Button>
            </>
          )}
          {state === 'grading' && (skill === 'writing' || skill === 'speaking') && (
            <Button onClick={() => onRegrade(skill)} disabled={busy}>{busy ? <Spinner /> : 'Get my result'}</Button>
          )}
          {(state === 'not_started' || state === 'in_progress') && (
            <Button onClick={onStart} disabled={busy || Boolean(unavailable)}>
              {busy ? <Spinner /> : <>{state === 'in_progress' ? 'Resume' : 'Start'} {SKILL_LABEL[skill]} <ArrowRight className="h-4 w-4" /></>}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function AttemptRow({ attempt, onView }: { attempt: Attempt; onView: (id: number) => void }) {
  return (
    <li className="rounded-xl border border-navy-100 bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-sm font-semibold text-navy-800">Level {attempt.level} · {attempt.cefr}</span>
        <span className="flex-1 text-xs text-navy-400">{new Date(attempt.finishedAt ?? attempt.startedAt).toLocaleString()}</span>
        {attempt.status === 'passed' ? (
          <Badge tone="success">{attempt.advanced ? `Passed · Level ${attempt.levelAfter} unlocked` : 'Passed'}</Badge>
        ) : attempt.status === 'void' ? (
          <Badge tone="neutral">Closed</Badge>
        ) : (
          <Badge tone="brand">In progress · {attempt.passedCount}/4</Badge>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {SKILLS.map((s) => {
          const info = attempt.skills[s];
          const r = info.latest;
          return (
            <button
              key={s}
              type="button"
              disabled={!r}
              onClick={() => r && onView(r.id)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${info.state === 'passed' ? 'bg-emerald-50 text-emerald-700' : info.state === 'failed' ? 'bg-rose-50 text-rose-700' : 'bg-navy-50 text-navy-500'}`}
            >
              {info.state === 'passed' ? <CheckCircle2 className="h-3 w-3" /> : info.state === 'failed' ? <XCircle className="h-3 w-3" /> : null}
              {SKILL_LABEL[s]}{r?.score !== null && r?.score !== undefined ? ` ${r.score}/${r.maxScore}` : ''}
            </button>
          );
        })}
      </div>
    </li>
  );
}
