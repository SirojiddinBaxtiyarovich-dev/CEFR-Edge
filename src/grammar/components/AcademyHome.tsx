import { useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowRight, BookOpen, CheckCircle2, CircleDashed, Clock, GraduationCap, History, Layers, Mic, PlayCircle, Search,
  Target, TrendingUp, X,
} from 'lucide-react';
import { Card, EmptyState, ProgressBar } from '@/components/ui';
import type { CefrLevel } from '@/types';
import { CATALOG, metaById, searchLessons } from '../catalog';
import type { Activity, LessonProgress, ProgressData } from '../progress';
import { accuracyOf, stateOf, summarize, type LessonState, type Summary } from '../stats';
import { speakingLessonIds } from '../tracks';
import { LEVEL_NAMES, LEVELS, type LessonMeta } from '../types';
import { SpeakingTrack } from './SpeakingTrack';

type Tab = 'lessons' | 'speaking' | 'progress';
const TABS: { id: Tab; label: string }[] = [
  { id: 'lessons', label: 'Lessons' },
  { id: 'speaking', label: 'For speaking' },
  { id: 'progress', label: 'My progress' },
];
// The chosen tab survives opening a lesson and coming back
const TAB_KEY = 'cefr-edge-grammar-tab';
function savedTab(): Tab {
  try {
    const t = sessionStorage.getItem(TAB_KEY);
    return TABS.some((x) => x.id === t) ? (t as Tab) : 'lessons';
  } catch {
    return 'lessons';
  }
}

type Filter = 'all' | 'in_progress' | 'completed' | 'needs_work' | 'new';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'Not started' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'needs_work', label: 'Needs work' },
  { id: 'completed', label: 'Completed' },
];

const STATE_UI: Record<LessonState, { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  new: { label: 'New', cls: 'bg-navy-50 text-navy-500', icon: CircleDashed },
  in_progress: { label: 'In progress', cls: 'bg-brand-50 text-brand-700', icon: PlayCircle },
  needs_work: { label: 'Needs work', cls: 'bg-amber-50 text-amber-700', icon: AlertTriangle },
  completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700', icon: CheckCircle2 },
};

function Ring({ value, size = 64, stroke = 6, children }: { value: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-navy-100" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(100, value)) / 100)}
          className="stroke-brand-500 transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

function LessonCard({ meta, p, onOpen }: { meta: LessonMeta; p?: LessonProgress; onOpen: () => void }) {
  const state = stateOf(p);
  const ui = STATE_UI[state];
  const Icon = ui.icon;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="card group flex h-full flex-col p-4 text-left transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700">{meta.order}</span>
        <span className="flex flex-wrap justify-end gap-1">
          {speakingLessonIds.has(meta.id) && (
            <span className="badge !px-2 !py-0.5 text-[11px] bg-sky-50 text-sky-700" title="Important for speaking">
              <Mic className="h-3 w-3" /> Speaking
            </span>
          )}
          <span className={`badge !px-2 !py-0.5 text-[11px] ${ui.cls}`}><Icon className="h-3 w-3" /> {ui.label}</span>
        </span>
      </div>
      <p className="mt-3 font-semibold leading-snug text-navy-800 group-hover:text-brand-700">{meta.title}</p>
      <p className="mt-0.5 text-xs text-navy-500">{meta.titleUz}</p>
      <p className="mt-2 line-clamp-2 flex-1 text-[13px] leading-relaxed text-navy-500">{meta.summary}</p>
      <div className="mt-3 flex items-center justify-between border-t border-navy-100 pt-2.5 text-[11px] text-navy-400">
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {meta.minutes} min</span>
        {p?.bestScore != null ? (
          <span className={`font-semibold ${p.bestScore >= 70 ? 'text-emerald-600' : 'text-amber-600'}`}>Best {p.bestScore}%</span>
        ) : (
          <span className="flex items-center gap-1 font-semibold text-brand-600 opacity-0 transition group-hover:opacity-100">Open <ArrowRight className="h-3 w-3" /></span>
        )}
      </div>
    </button>
  );
}

const SECTION_NAMES: Record<string, string> = {
  intro: 'Introduction', explanation: 'Explanation', rules: 'Rules', formulas: 'Formulas', forms: 'Forms', examples: 'Examples',
  translations: 'Translation drill', mistakes: 'Common mistakes', practice: 'Practice', assessment: 'Final assessment',
};

function ContinueCard({ summary, byId, onOpen }: { summary: Summary; byId: Map<string, LessonProgress>; onOpen: (id: string) => void }) {
  const meta = summary.continueLesson;
  if (!meta) {
    return (
      <Card className="flex items-center gap-4">
        <GraduationCap className="h-10 w-10 text-brand-600" />
        <div>
          <p className="font-bold text-navy-800">Every lesson is completed!</p>
          <p className="text-sm text-navy-500">Review any topic from the list below whenever you like.</p>
        </div>
      </Card>
    );
  }
  const p = byId.get(meta.id);
  return (
    <div className="card relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand-400/15 blur-2xl" />
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-600">{p ? 'Continue learning' : 'Start here'}</p>
      <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-xl font-extrabold text-navy-900">{meta.title}</p>
          <p className="mt-0.5 text-sm text-navy-500">{meta.level} · {LEVEL_NAMES[meta.level].en} · {meta.titleUz}</p>
          {p?.lastSection && <p className="mt-1.5 text-xs text-navy-400">Last time you were at: {SECTION_NAMES[p.lastSection] ?? p.lastSection}</p>}
        </div>
        <button type="button" onClick={() => onOpen(meta.id)} className="btn-primary shrink-0 self-start sm:self-auto">
          <PlayCircle className="h-4 w-4" /> {p ? 'Continue lesson' : 'Start lesson'}
        </button>
      </div>
    </div>
  );
}

function when(iso: string): string {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return `Today ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString();
}

function activityText(a: Activity): { text: string; tone: string } {
  if (a.kind === 'started') return { text: 'Started the lesson', tone: 'bg-brand-500' };
  if (a.kind === 'practice') return { text: `Practice: ${a.correct}/${a.total} correct`, tone: 'bg-sky-500' };
  return a.passed
    ? { text: `Final assessment passed: ${a.score}%`, tone: 'bg-emerald-500' }
    : { text: `Final assessment: ${a.score}% (not passed)`, tone: 'bg-amber-500' };
}

function Dashboard({ data, summary, byId, onOpen }: { data: ProgressData; summary: Summary; byId: Map<string, LessonProgress>; onOpen: (id: string) => void }) {
  const completedList = data.lessons
    .filter((l) => l.status === 'completed' && metaById.has(l.lessonId))
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  const history = data.history.filter((a) => metaById.has(a.lessonId));

  if (!data.lessons.length) {
    return (
      <EmptyState
        title="No grammar progress yet"
        hint="Open any lesson: your completed lessons, accuracy, weak topics and history will appear here as you learn."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Lessons completed', value: `${summary.completed}/${summary.total}`, icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50' },
          { label: 'Exercise accuracy', value: summary.accuracy === null ? '—' : `${summary.accuracy}%`, sub: `${summary.practiceAnswered} answers`, icon: Target, tone: 'text-brand-600 bg-brand-50' },
          { label: 'Avg. best test score', value: summary.avgBest === null ? '—' : `${summary.avgBest}%`, icon: TrendingUp, tone: 'text-sky-600 bg-sky-50' },
          { label: 'Working level', value: summary.current, sub: summary.mastered ? `Mastered up to ${summary.mastered}` : 'No level fully mastered yet', icon: Layers, tone: 'text-amber-600 bg-amber-50' },
        ].map((s) => (
          <Card key={s.label} className="!p-4">
            <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${s.tone}`}><s.icon className="h-4 w-4" /></div>
            <p className="mt-3 text-2xl font-extrabold text-navy-900">{s.value}</p>
            <p className="text-xs font-medium text-navy-500">{s.label}</p>
            {s.sub && <p className="mt-0.5 text-[11px] text-navy-400">{s.sub}</p>}
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <h3 className="section-title">Progress by level</h3>
          <div className="mt-4 space-y-3.5">
            {LEVELS.map((l) => {
              const s = summary.perLevel[l];
              const pct = s.total ? (100 * s.completed) / s.total : 0;
              return (
                <div key={l}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-navy-700">{l} <span className="font-normal text-navy-400">· {LEVEL_NAMES[l].en}</span></span>
                    <span className="text-navy-500">{s.completed}/{s.total} completed{s.started > s.completed ? ` · ${s.started - s.completed} in progress` : ''}</span>
                  </div>
                  <ProgressBar value={pct} tone={pct === 100 ? 'success' : 'brand'} />
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <h3 className="section-title flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" /> Topics to improve</h3>
          {summary.weak.length === 0 ? (
            <p className="mt-3 text-sm text-navy-500">
              No weak topics right now. A topic shows up here when your practice accuracy is under 70% (after at least 4 answers) or you have not yet passed its final assessment.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {summary.weak.slice(0, 6).map((w) => (
                <li key={w.meta.id}>
                  <button type="button" onClick={() => onOpen(w.meta.id)} className="flex w-full items-center gap-3 rounded-xl border border-amber-100 bg-amber-50/50 px-3 py-2.5 text-left transition hover:border-amber-300">
                    <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{w.meta.level}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-navy-800">{w.meta.title}</span>
                      <span className="text-xs text-amber-700">{w.reason}</span>
                    </span>
                    <span className="text-xs font-semibold text-brand-700">Review</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="section-title flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Completed lessons</h3>
          {completedList.length === 0 ? (
            <p className="mt-3 text-sm text-navy-500">Pass a lesson's final assessment ({data.passMark}% or more) to complete it.</p>
          ) : (
            <ul className="mt-3 divide-y divide-navy-100">
              {completedList.map((l) => {
                const m = metaById.get(l.lessonId)!;
                const acc = accuracyOf(byId.get(l.lessonId));
                return (
                  <li key={l.lessonId} className="flex items-center gap-3 py-2.5">
                    <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">{m.level}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-navy-800">{m.title}</span>
                      <span className="text-[11px] text-navy-400">Best {l.bestScore}%{acc !== null ? ` · practice ${acc}%` : ''}</span>
                    </span>
                    <button type="button" onClick={() => onOpen(l.lessonId)} className="text-xs font-semibold text-brand-700 hover:underline">Review</button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="section-title flex items-center gap-2"><History className="h-4 w-4 text-navy-400" /> Learning history</h3>
          <ol className="mt-3 space-y-0">
            {history.slice(0, 12).map((a) => {
              const m = metaById.get(a.lessonId)!;
              const t = activityText(a);
              return (
                <li key={a.id} className="relative flex gap-3 pb-3 pl-1 last:pb-0">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${t.tone}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-navy-700">{t.text}</p>
                    <p className="truncate text-[11px] text-navy-400">{m.level} · {m.title} · {when(a.at)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>
    </div>
  );
}

export function AcademyHome({
  data,
  profileLevel,
  isDemo,
  onOpen,
}: {
  data: ProgressData;
  profileLevel: CefrLevel;
  isDemo: boolean;
  onOpen: (id: string) => void;
}) {
  const [tab, setTabState] = useState<Tab>(savedTab);
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      sessionStorage.setItem(TAB_KEY, t);
    } catch {
      /* private mode: the tab just isn't remembered */
    }
  };
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<CefrLevel | 'all'>('all');
  const [filter, setFilter] = useState<Filter>('all');

  const byId = useMemo(() => new Map(data.lessons.map((l) => [l.lessonId, l])), [data.lessons]);
  const summary = useMemo(() => summarize(data.lessons, profileLevel), [data.lessons, profileLevel]);

  const shown = useMemo(() => {
    const found = new Set(searchLessons(query).map((m) => m.id));
    return CATALOG.filter((m) => found.has(m.id) && (level === 'all' || m.level === level) && (filter === 'all' || stateOf(byId.get(m.id)) === filter));
  }, [query, level, filter, byId]);

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-sm">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-navy-800">Grammar Academy</h1>
            <p className="mt-1 text-sm text-navy-500">
              {CATALOG.length} complete lessons from A1 to C2, explained in Uzbek, with practice, a final test and an AI tutor.
            </p>
          </div>
        </div>
        <div className="flex rounded-xl border border-navy-100 bg-surface p-1 text-sm font-semibold" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[13px] transition sm:flex-none sm:px-4 sm:text-sm ${tab === t.id ? 'bg-brand-600 text-white shadow-sm' : 'text-navy-500 hover:text-navy-800'}`}
            >
              {t.id === 'speaking' && <Mic className="hidden h-3.5 w-3.5 sm:block" />}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {isDemo && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Demo mode: your grammar progress is saved in this browser only. Create an account to keep it on every device.
        </p>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <ContinueCard summary={summary} byId={byId} onOpen={onOpen} />
        <div className="card flex items-center gap-4 p-5">
          <Ring value={summary.percent} size={76} stroke={7}>
            <span className="text-lg font-extrabold text-navy-900">{summary.percent}%</span>
          </Ring>
          <div className="text-sm">
            <p className="font-bold text-navy-800">Overall progress</p>
            <p className="text-navy-500">{summary.completed} of {summary.total} lessons</p>
            <p className="mt-1 text-xs text-navy-400">Accuracy {summary.accuracy === null ? '—' : `${summary.accuracy}%`}</p>
          </div>
        </div>
      </div>

      {tab === 'progress' ? (
        <Dashboard data={data} summary={summary} byId={byId} onOpen={onOpen} />
      ) : tab === 'speaking' ? (
        <SpeakingTrack byId={byId} onOpen={onOpen} />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a topic: present perfect, passive, artikllar…"
                className="input !pl-10"
                aria-label="Search grammar topics"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-navy-400 hover:text-navy-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:pb-0">
              {(['all', ...LEVELS] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLevel(l)}
                  aria-pressed={level === l}
                  className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold transition ${level === l ? 'bg-brand-600 text-white' : 'bg-surface text-navy-600 ring-1 ring-navy-100 hover:bg-navy-50'}`}
                >
                  {l === 'all' ? 'All levels' : l}
                </button>
              ))}
            </div>
          </div>
          <div className="-mx-1 mb-6 flex gap-1.5 overflow-x-auto px-1">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${filter === f.id ? 'bg-navy-800 text-white dark:bg-navy-200 dark:text-navy-900' : 'text-navy-500 hover:bg-navy-50'}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <EmptyState title="No lessons match" hint="Try another word, level or filter." />
          ) : (
            <div className="space-y-8">
              {LEVELS.filter((l) => shown.some((m) => m.level === l)).map((l) => {
                const s = summary.perLevel[l];
                return (
                  <section key={l} aria-labelledby={`lvl-${l}`}>
                    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <h2 id={`lvl-${l}`} className="flex items-center gap-2 text-lg font-bold text-navy-800">
                        <span className="rounded-lg bg-brand-600 px-2 py-0.5 text-sm text-white">{l}</span>
                        {LEVEL_NAMES[l].en}
                        <span className="text-sm font-normal text-navy-400">· {LEVEL_NAMES[l].uz}</span>
                      </h2>
                      <div className="flex min-w-[10rem] flex-1 items-center gap-2 sm:max-w-xs">
                        <ProgressBar value={s.total ? (100 * s.completed) / s.total : 0} tone={s.completed === s.total ? 'success' : 'brand'} />
                        <span className="shrink-0 text-xs text-navy-500">{s.completed}/{s.total}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {shown.filter((m) => m.level === l).map((m) => (
                        <LessonCard key={m.id} meta={m} p={byId.get(m.id)} onOpen={() => onOpen(m.id)} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
