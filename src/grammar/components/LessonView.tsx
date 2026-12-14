import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowLeft, BookOpenText, Check, CheckCircle2, ChevronRight, Clock, Eye, EyeOff, Focus, Languages,
  ListChecks, PenTool, Sigma, Sparkles, Target, X,
} from 'lucide-react';
import type { CefrLevel } from '@/types';
import { nextLesson } from '../catalog';
import { promptText } from '../check';
import type { AssessmentResult, LessonProgress } from '../progress';
import { Spinner } from '@/components/ui';
import { accuracyOf } from '../stats';
import { LEVEL_NAMES, type Exercise, type FormBlock, type Lesson, type LessonExercises, type Response, type Verdict } from '../types';
import { Assessment } from './Assessment';
import { PracticeExercise } from './Exercise';
import { TutorPanel, type TutorRequest } from './TutorPanel';

interface SectionDef {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FORM_TONE: Record<FormBlock['kind'], string> = {
  positive: 'border-emerald-200 bg-emerald-50/60 text-emerald-800',
  negative: 'border-rose-200 bg-rose-50/60 text-rose-800',
  question: 'border-brand-200 bg-brand-50/60 text-brand-800',
  'short-answer': 'border-amber-200 bg-amber-50/60 text-amber-800',
  other: 'border-navy-100 bg-navy-50/60 text-navy-700',
};

function Section({ id, n, title, icon: Icon, children }: { id: string; n: number; title: string; icon: SectionDef['icon']; children: ReactNode }) {
  return (
    <section id={`g-${id}`} data-section={id} className="scroll-mt-24">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Icon className="h-4 w-4" />
        </span>
        <h2 className="text-lg font-bold text-navy-800 sm:text-xl">
          <span className="mr-2 text-sm font-semibold text-navy-400">{n}.</span>
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

export function LessonView({
  lesson,
  exercises,
  exercisesError,
  progress,
  passMark,
  level,
  onBack,
  onOpenLesson,
  onSection,
  onCheck,
  onAssessment,
}: {
  lesson: Lesson;
  /** The practice and assessment questions (from the server, without answers); null while loading */
  exercises: LessonExercises | null;
  exercisesError: string | null;
  progress: LessonProgress | undefined;
  passMark: number;
  /** The learner's level: the AI tutor explains at this level */
  level: CefrLevel;
  onBack: () => void;
  onOpenLesson: (id: string) => void;
  onSection: (section: string) => void;
  onCheck: (exerciseId: string, response: Response, first: boolean) => Promise<Verdict>;
  onAssessment: (answers: Record<string, Response>) => Promise<AssessmentResult>;
}) {
  const { meta } = lesson;
  const sections: SectionDef[] = useMemo(
    () => [
      { id: 'intro', title: 'Introduction', icon: BookOpenText },
      { id: 'explanation', title: "Tushuntirish (o'zbekcha)", icon: Languages },
      { id: 'rules', title: 'Grammar rules', icon: ListChecks },
      { id: 'formulas', title: 'Formulas & structures', icon: Sigma },
      ...(lesson.forms.length ? [{ id: 'forms', title: 'Positive, negative & question forms', icon: PenTool }] : []),
      { id: 'examples', title: 'Examples', icon: Eye },
      { id: 'translations', title: 'Translation drill', icon: Languages },
      { id: 'mistakes', title: 'Common mistakes', icon: AlertTriangle },
      { id: 'practice', title: 'Practice', icon: Target },
      { id: 'assessment', title: 'Final assessment', icon: CheckCircle2 },
    ],
    [lesson.forms.length],
  );

  const [active, setActive] = useState('intro');
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['intro']));
  const [showUz, setShowUz] = useState(true);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [focus, setFocus] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorRequest, setTutorRequest] = useState<TutorRequest | null>(null);
  const [practiceScore, setPracticeScore] = useState({ correct: 0, total: 0 });
  const [resumeFrom] = useState(() => (progress?.lastSection && progress.lastSection !== 'intro' ? progress.lastSection : null));
  const [showResume, setShowResume] = useState(true);
  const lastSent = useRef<string | null>(progress?.lastSection ?? null);

  // Distraction-free reading: hide the app chrome while this lesson is open in focus mode
  useEffect(() => {
    document.documentElement.dataset.reading = focus ? 'on' : 'off';
    return () => {
      delete document.documentElement.dataset.reading;
    };
  }, [focus]);

  // Which section is on screen
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-section]')];
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          const id = (visible[0].target as HTMLElement).dataset.section!;
          setActive(id);
          setVisited((v) => (v.has(id) ? v : new Set(v).add(id)));
        }
      },
      { rootMargin: '-15% 0px -60% 0px' },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sections]);

  // Remember where the learner is (debounced), so "Continue" can bring them back
  useEffect(() => {
    if (active === lastSent.current) return;
    const t = setTimeout(() => {
      lastSent.current = active;
      onSection(active);
    }, 1500);
    return () => clearTimeout(t);
  }, [active, onSection]);

  const jump = (id: string) => document.getElementById(`g-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const openTutor = useCallback(() => setTutorOpen(true), []);
  const askWhy = useCallback((ex: Exercise, v: Verdict) => {
    setTutorOpen(true);
    setTutorRequest({
      mode: 'why',
      label: `Nega mening javobim xato? "${v.given || '—'}"`,
      exercise: { prompt: promptText(ex), studentAnswer: v.given, correctAnswer: v.expected, explanation: [v.reason, v.explainUz].filter(Boolean).join(' ') },
      nonce: Date.now(),
    });
  }, []);

  const check = async (exerciseId: string, response: Response, first: boolean) => {
    const v = await onCheck(exerciseId, response, first);
    if (first) setPracticeScore((s) => ({ correct: s.correct + Number(v.correct), total: s.total + 1 }));
    return v;
  };
  const exercisesNote = exercisesError ? (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <AlertTriangle className="mr-1.5 inline h-4 w-4" /> {exercisesError}
    </p>
  ) : (
    <div className="flex justify-center py-8"><Spinner className="h-5 w-5" /></div>
  );

  const next = nextLesson(meta.id);
  const done = progress?.status === 'completed';
  const acc = accuracyOf(progress);
  const readPct = Math.round((100 * visited.size) / sections.length);
  const n = (id: string) => sections.findIndex((s) => s.id === id) + 1;
  const resumeTitle = sections.find((s) => s.id === resumeFrom)?.title;

  return (
    <div className="grammar-lesson animate-fade-in">
      {/* Top bar */}
      <div className="season-glass sticky top-0 z-20 -mx-4 mb-6 border-b border-navy-100 bg-surface/90 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <div className="flex items-center gap-2 sm:gap-3">
          <button type="button" onClick={onBack} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-navy-600 transition hover:bg-navy-50">
            <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Academy</span>
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-navy-800">{meta.title}</p>
            <div className="mt-1 h-1 w-full max-w-xs overflow-hidden rounded-full bg-navy-100" title={`${readPct}% of the lesson viewed`}>
              <div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${readPct}%` }} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFocus((f) => !f)}
            aria-pressed={focus}
            title="Focus mode: hide the menu"
            className={`hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition lg:flex ${focus ? 'bg-brand-600 text-white' : 'text-navy-600 hover:bg-navy-50'}`}
          >
            {focus ? <X className="h-3.5 w-3.5" /> : <Focus className="h-3.5 w-3.5" />} Focus
          </button>
          <button type="button" onClick={openTutor} className="btn-primary !px-3 !py-1.5 text-xs">
            <Sparkles className="h-3.5 w-3.5" /> <span className="hidden sm:inline">AI tutor</span>
          </button>
        </div>
        {/* Mobile section chips */}
        <div className="-mx-1 mt-2 flex gap-1 overflow-x-auto pb-0.5 lg:hidden">
          {sections.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => jump(s.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${active === s.id ? 'bg-brand-600 text-white' : 'bg-navy-50 text-navy-500'}`}
            >
              {i + 1}. {s.title.split(' (')[0]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)]">
        {/* Table of contents */}
        <nav className="hidden lg:block" aria-label="Lesson sections">
          <div className="sticky top-20 space-y-0.5">
            {sections.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => jump(s.id)}
                aria-current={active === s.id ? 'true' : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
                  active === s.id ? 'bg-brand-50 font-semibold text-brand-700' : 'text-navy-500 hover:bg-navy-50 hover:text-navy-700'
                }`}
              >
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${visited.has(s.id) ? 'bg-brand-600 text-white' : 'bg-navy-100 text-navy-500'}`}>
                  {visited.has(s.id) ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className="leading-tight">{s.title}</span>
              </button>
            ))}
            <div className="mt-4 space-y-2 rounded-xl border border-navy-100 p-3 text-xs text-navy-500">
              <p className="flex justify-between"><span>Status</span><span className={`font-semibold ${done ? 'text-emerald-700' : 'text-navy-700'}`}>{done ? 'Completed' : progress ? 'In progress' : 'New'}</span></p>
              <p className="flex justify-between"><span>Best test score</span><span className="font-semibold text-navy-700">{progress?.bestScore ?? '—'}{progress?.bestScore != null && '%'}</span></p>
              <p className="flex justify-between"><span>Practice accuracy</span><span className="font-semibold text-navy-700">{acc === null ? '—' : `${acc}%`}</span></p>
            </div>
          </div>
        </nav>

        {/* Reading column */}
        <article className="grammar-reading mx-auto w-full min-w-0 max-w-3xl space-y-12 [overflow-wrap:anywhere]">
          <header>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-brand-600 px-2.5 py-1 text-white">{meta.level}</span>
              <span className="text-navy-500">{LEVEL_NAMES[meta.level].en} · Lesson {meta.order}</span>
              <span className="flex items-center gap-1 text-navy-400"><Clock className="h-3.5 w-3.5" /> ~{meta.minutes} min</span>
              {done && <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Completed</span>}
            </div>
            <h1 className="mt-3 text-2xl font-extrabold leading-tight text-navy-900 sm:text-3xl">{meta.title}</h1>
            <p className="mt-1 text-base text-navy-500">{meta.titleUz}</p>

            {resumeFrom && showResume && resumeTitle && (
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-sm">
                <span className="text-brand-900">You stopped at <span className="font-semibold">{resumeTitle}</span>.</span>
                <button type="button" onClick={() => { jump(resumeFrom); setShowResume(false); }} className="btn-soft !py-1.5 text-xs">
                  Continue there <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => setShowResume(false)} className="ml-auto text-xs text-brand-700/70 hover:text-brand-800">Start from the top</button>
              </div>
            )}
          </header>

          <Section id="intro" n={n('intro')} title="Introduction" icon={BookOpenText}>
            <p className="text-[17px] leading-relaxed text-navy-800">{lesson.intro.en}</p>
            <p className="mt-3 border-l-4 border-brand-200 pl-4 text-[15px] leading-relaxed text-navy-600">🇺🇿 {lesson.intro.uz}</p>
          </Section>

          <Section id="explanation" n={n('explanation')} title="Tushuntirish (o'zbekcha)" icon={Languages}>
            <div className="space-y-3.5 text-[16px] leading-[1.75] text-navy-700">
              {lesson.explanationUz.map((p, i) => <p key={i}>{p}</p>)}
            </div>
          </Section>

          <Section id="rules" n={n('rules')} title="Grammar rules" icon={ListChecks}>
            <ol className="space-y-2.5">
              {lesson.rules.map((r, i) => (
                <li key={i} className="flex gap-3 rounded-xl border border-navy-100 bg-surface/70 px-4 py-3 text-[15px] leading-relaxed text-navy-800">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">{i + 1}</span>
                  <span>{r}</span>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="formulas" n={n('formulas')} title="Formulas & structures" icon={Sigma}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {lesson.formulas.map((f, i) => (
                <div key={i} className="rounded-xl border border-navy-100 bg-surface/70 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand-600">{f.label}</p>
                  <p className="mt-2 font-mono text-[14px] font-semibold leading-relaxed text-navy-900">{f.pattern}</p>
                  {f.example && <p className="mt-2 text-sm italic text-navy-500">{f.example}</p>}
                </div>
              ))}
            </div>
          </Section>

          {lesson.forms.length > 0 && (
            <Section id="forms" n={n('forms')} title="Positive, negative & question forms" icon={PenTool}>
              <div className="space-y-3">
                {lesson.forms.map((f, i) => (
                  <div key={i} className={`rounded-xl border p-4 ${FORM_TONE[f.kind]}`}>
                    <p className="text-sm font-bold">{f.label}</p>
                    <p className="mt-1 font-mono text-[13px] font-semibold text-navy-800">{f.pattern}</p>
                    <ul className="mt-3 space-y-2">
                      {f.examples.map((e, j) => (
                        <li key={j} className="text-[15px] text-navy-800">
                          {e.en}
                          <span className="block text-sm text-navy-500">{e.uz}</span>
                          {e.note && <span className="mt-0.5 block text-xs text-navy-500">💡 {e.note}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section id="examples" n={n('examples')} title="Examples" icon={Eye}>
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => setShowUz((s) => !s)} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 hover:text-navy-700">
                {showUz ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {showUz ? 'Hide' : 'Show'} Uzbek translations
              </button>
            </div>
            <ul className="divide-y divide-navy-100 overflow-hidden rounded-xl border border-navy-100 bg-surface/70">
              {lesson.examples.map((e, i) => (
                <li key={i} className="px-4 py-3">
                  <p className="text-[16px] font-medium text-navy-900">{e.en}</p>
                  {showUz && <p className="mt-0.5 text-sm text-navy-500">{e.uz}</p>}
                  {e.note && <p className="mt-1 text-xs text-brand-700">💡 {e.note}</p>}
                </li>
              ))}
            </ul>
          </Section>

          <Section id="translations" n={n('translations')} title="Translation drill" icon={Languages}>
            <p className="mb-3 text-sm text-navy-600">Read the Uzbek sentence, say it in English, then tap to check.</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {lesson.examples.map((e, i) => {
                const open = revealed.has(i);
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setRevealed((r) => { const s = new Set(r); if (s.has(i)) s.delete(i); else s.add(i); return s; })}
                    className={`rounded-xl border p-3 text-left transition ${open ? 'border-brand-200 bg-brand-50/60' : 'border-navy-100 bg-surface/70 hover:border-brand-200'}`}
                  >
                    <p className="text-sm text-navy-700">🇺🇿 {e.uz}</p>
                    <p className={`mt-1.5 text-[15px] font-semibold ${open ? 'text-brand-800' : 'select-none text-transparent [text-shadow:0_0_8px_rgb(var(--navy-400))]'}`}>
                      {e.en}
                    </p>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section id="mistakes" n={n('mistakes')} title="Common mistakes" icon={AlertTriangle}>
            <div className="space-y-3">
              {lesson.mistakes.map((m, i) => (
                <div key={i} className="rounded-xl border border-navy-100 bg-surface/70 p-4">
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                    <p className="flex items-center gap-2 text-[15px] text-rose-700"><X className="h-4 w-4 shrink-0" /><span className="line-through decoration-rose-400">{m.wrong}</span></p>
                    <ChevronRight className="hidden h-4 w-4 text-navy-300 sm:block" />
                    <p className="flex items-center gap-2 text-[15px] font-semibold text-emerald-700"><Check className="h-4 w-4 shrink-0" />{m.right}</p>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-navy-600">{m.whyUz}</p>
                </div>
              ))}
            </div>
          </Section>

          <Section id="practice" n={n('practice')} title="Practice" icon={Target}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-navy-600">
              <p>Check each answer. Only your first try counts towards accuracy.</p>
              {practiceScore.total > 0 && (
                <span className="rounded-full bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-700">
                  This session: {practiceScore.correct}/{practiceScore.total} correct
                </span>
              )}
            </div>
            {exercises ? (
              <div className="space-y-4">
                {exercises.practice.map((ex, i) => (
                  <PracticeExercise key={ex.id} ex={ex} index={i} onCheck={check} onAskWhy={askWhy} />
                ))}
              </div>
            ) : exercisesNote}
          </Section>

          <Section id="assessment" n={n('assessment')} title="Final assessment" icon={CheckCircle2}>
            {exercises ? (
              <Assessment
                items={exercises.assessment}
                passMark={passMark}
                bestScore={progress?.bestScore ?? null}
                completed={done}
                next={next}
                onSubmit={onAssessment}
                onAskWhy={askWhy}
                onOpenLesson={onOpenLesson}
              />
            ) : exercisesNote}
          </Section>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-navy-100 pt-6">
            <button type="button" onClick={onBack} className="btn-ghost"><ArrowLeft className="h-4 w-4" /> All lessons</button>
            {next && (
              <button type="button" onClick={() => onOpenLesson(next.id)} className="btn-soft">
                Next: {next.title} <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </footer>
        </article>
      </div>

      {!tutorOpen && (
        <button
          type="button"
          onClick={openTutor}
          aria-label="Open the AI grammar tutor"
          className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/30 transition hover:scale-105 print:hidden"
        >
          <Sparkles className="h-6 w-6" />
        </button>
      )}
      <TutorPanel lesson={lesson} level={level} open={tutorOpen} onClose={() => setTutorOpen(false)} request={tutorRequest} />
    </div>
  );
}
