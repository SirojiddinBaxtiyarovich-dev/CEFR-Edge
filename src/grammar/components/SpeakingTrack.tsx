import { ArrowRight, CheckCircle2, Lightbulb, Mic, PlayCircle, RotateCcw, Sparkles } from 'lucide-react';
import { ProgressBar } from '@/components/ui';
import { metaById } from '../catalog';
import type { LessonProgress } from '../progress';
import { stateOf } from '../stats';
import { SPEAKING_TRACK, speakingSteps, type TrackStep } from '../tracks';

const STATE_TEXT = {
  new: { label: 'Not started', cls: 'bg-navy-50 text-navy-500' },
  in_progress: { label: 'In progress', cls: 'bg-brand-50 text-brand-700' },
  needs_work: { label: 'Needs work', cls: 'bg-amber-50 text-amber-700' },
  completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700' },
} as const;

function goSpeaking() {
  window.location.hash = '/speaking';
}

function StepCard({ step, n, p, isNext, onOpen }: { step: TrackStep; n: number; p?: LessonProgress; isNext: boolean; onOpen: () => void }) {
  const meta = metaById.get(step.lessonId);
  if (!meta) return null;
  const state = stateOf(p);
  const st = STATE_TEXT[state];
  const done = state === 'completed';
  return (
    <article
      data-step={step.lessonId}
      className={`card p-4 sm:p-5 ${isNext ? 'ring-2 ring-brand-400' : ''}`}
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <span
          className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold sm:flex ${done ? 'bg-emerald-500 text-white' : 'bg-brand-50 text-brand-700'}`}
          aria-hidden
        >
          {done ? <CheckCircle2 className="h-5 w-5" /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-xs font-extrabold sm:hidden ${done ? 'bg-emerald-500 text-white' : 'bg-brand-50 text-brand-700'}`}
              aria-hidden
            >
              {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : n}
            </span>
            <span className="rounded-md bg-brand-600 px-1.5 py-0.5 text-[11px] font-bold text-white">{meta.level}</span>
            <span className={`badge !px-2 !py-0.5 text-[11px] ${st.cls}`}>{st.label}</span>
            {isNext && <span className="badge !px-2 !py-0.5 text-[11px] bg-brand-600 text-white">Next up</span>}
          </div>
          <h3 className="mt-2 font-bold leading-snug text-navy-800">{meta.title}</h3>
          <p className="text-xs text-navy-500">{meta.titleUz}</p>
          <p className="mt-2.5 text-sm leading-relaxed text-navy-700">
            <span className="font-semibold text-navy-800">Nega muhim: </span>
            {step.whyUz}
          </p>

          <div className="mt-3 rounded-xl bg-navy-50/70 p-3">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-navy-400">Ready-made phrases · tayyor iboralar</p>
            <ul className="space-y-1.5">
              {step.phrases.map((ph) => (
                <li key={ph.en} className="text-sm">
                  <span className="font-semibold text-navy-800">{ph.en}</span>
                  <span className="block text-xs text-navy-500">{ph.uz}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-3 flex gap-2 rounded-xl border border-brand-100 bg-brand-50/60 p-3 text-sm text-brand-900">
            <Mic className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            <span><span className="font-semibold">Og'zaki topshiriq: </span>{step.taskUz}</span>
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onOpen} className={done ? 'btn-ghost !py-2 text-sm' : 'btn-primary !py-2 text-sm'}>
              {done ? <RotateCcw className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
              {done ? 'Review lesson' : state === 'new' ? 'Start lesson' : 'Continue lesson'}
            </button>
            <button type="button" onClick={goSpeaking} className="btn-soft !py-2 text-sm">
              <Sparkles className="h-4 w-4" /> Practise with AI Speaking Tutor
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function SpeakingTrack({ byId, onOpen }: { byId: Map<string, LessonProgress>; onOpen: (id: string) => void }) {
  const steps = speakingSteps.filter((s) => metaById.has(s.lessonId));
  const completed = steps.filter((s) => stateOf(byId.get(s.lessonId)) === 'completed').length;
  const next = steps.find((s) => stateOf(byId.get(s.lessonId)) !== 'completed');
  const numberOf = new Map(steps.map((s, i) => [s.lessonId, i + 1]));

  return (
    <div className="space-y-8">
      <div className="card p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-sm">
              <Mic className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-navy-800">{SPEAKING_TRACK.title}</h2>
              <p className="text-sm font-medium text-brand-700">{SPEAKING_TRACK.titleUz}</p>
              <p className="mt-2 text-sm leading-relaxed text-navy-600">{SPEAKING_TRACK.introUz}</p>
            </div>
          </div>
          <div className="w-full shrink-0 rounded-xl bg-navy-50/70 p-4 md:w-64">
            <p className="text-sm font-bold text-navy-800">{completed} of {steps.length} topics completed</p>
            <div className="mt-2"><ProgressBar value={steps.length ? (100 * completed) / steps.length : 0} tone={completed === steps.length ? 'success' : 'brand'} /></div>
            {next ? (
              <button type="button" onClick={() => onOpen(next.lessonId)} className="btn-primary mt-3 w-full !py-2 text-sm">
                Next: {metaById.get(next.lessonId)?.title.split(':')[0]} <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <p className="mt-3 text-sm font-semibold text-emerald-700">All speaking topics completed 🎉</p>
            )}
          </div>
        </div>
      </div>

      {SPEAKING_TRACK.stages.map((stage, si) => {
        const list = stage.steps.filter((s) => metaById.has(s.lessonId));
        const done = list.filter((s) => stateOf(byId.get(s.lessonId)) === 'completed').length;
        return (
          <section key={stage.id} aria-labelledby={`stage-${stage.id}`}>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 id={`stage-${stage.id}`} className="flex items-center gap-2 text-lg font-bold text-navy-800">
                <span className="rounded-lg bg-navy-800 px-2 py-0.5 text-sm text-white dark:bg-navy-200 dark:text-navy-900">{si + 1}</span>
                {stage.title}
                <span className="text-sm font-normal text-navy-400">· {stage.titleUz}</span>
              </h2>
              <span className="text-xs text-navy-500">{done}/{list.length}</span>
            </div>
            <div className="space-y-3">
              {list.map((step) => (
                <StepCard
                  key={step.lessonId}
                  step={step}
                  n={numberOf.get(step.lessonId) ?? 0}
                  p={byId.get(step.lessonId)}
                  isNext={next?.lessonId === step.lessonId}
                  onOpen={() => onOpen(step.lessonId)}
                />
              ))}
            </div>
          </section>
        );
      })}

      <div className="card p-5">
        <h3 className="flex items-center gap-2 font-bold text-navy-800"><Lightbulb className="h-4 w-4 text-amber-500" /> Maslahatlar</h3>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-navy-600">
          {SPEAKING_TRACK.tipsUz.map((t) => (
            <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />{t}</li>
          ))}
        </ul>
        <button type="button" onClick={goSpeaking} className="btn-primary mt-4 !py-2 text-sm">
          <Sparkles className="h-4 w-4" /> Open AI Speaking Tutor
        </button>
      </div>
    </div>
  );
}
