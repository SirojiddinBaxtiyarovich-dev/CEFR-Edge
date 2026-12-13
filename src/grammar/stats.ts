// Everything the dashboard shows is derived from real progress rows and the catalog.
import type { CefrLevel } from '@/types';
import { CATALOG, lessonsOf, metaById } from './catalog';
import type { LessonProgress } from './progress';
import { PASS_MARK } from './progress';
import { LEVELS, type LessonMeta } from './types';

export type LessonState = 'new' | 'in_progress' | 'completed' | 'needs_work';

export interface WeakTopic {
  meta: LessonMeta;
  reason: string;
  /** Lower is weaker */
  score: number;
}

export const MIN_PRACTICE_FOR_ACCURACY = 4;

export function accuracyOf(p?: LessonProgress): number | null {
  return p && p.practiceTotal ? Math.round((100 * p.practiceCorrect) / p.practiceTotal) : null;
}

export function weakness(p: LessonProgress | undefined): { reason: string; score: number } | null {
  if (!p) return null;
  const acc = accuracyOf(p);
  if (p.attempts > 0 && p.status !== 'completed' && (p.lastScore ?? 0) < PASS_MARK)
    return { reason: `Final test: ${p.lastScore}% (need ${PASS_MARK}%)`, score: p.lastScore ?? 0 };
  if (acc !== null && p.practiceTotal >= MIN_PRACTICE_FOR_ACCURACY && acc < PASS_MARK)
    return { reason: `Practice accuracy ${acc}%`, score: acc };
  return null;
}

export function stateOf(p?: LessonProgress): LessonState {
  if (!p) return 'new';
  if (p.status === 'completed') return 'completed';
  return weakness(p) ? 'needs_work' : 'in_progress';
}

export interface Summary {
  total: number;
  completed: number;
  started: number;
  percent: number;
  accuracy: number | null;
  practiceAnswered: number;
  avgBest: number | null;
  perLevel: Record<CefrLevel, { total: number; completed: number; started: number }>;
  /** Highest level with every lesson of it and below completed */
  mastered: CefrLevel | null;
  /** Level the learner is working at now */
  current: CefrLevel;
  weak: WeakTopic[];
  continueLesson: LessonMeta | null;
}

export function summarize(rows: LessonProgress[], profileLevel: CefrLevel): Summary {
  const byId = new Map(rows.filter((r) => metaById.has(r.lessonId)).map((r) => [r.lessonId, r]));
  const known = [...byId.values()];
  const completed = known.filter((r) => r.status === 'completed').length;
  const correct = known.reduce((s, r) => s + r.practiceCorrect, 0);
  const answered = known.reduce((s, r) => s + r.practiceTotal, 0);
  const bests = known.map((r) => r.bestScore).filter((b): b is number => b !== null);

  const perLevel = Object.fromEntries(
    LEVELS.map((l) => {
      const ls = lessonsOf(l);
      return [l, {
        total: ls.length,
        completed: ls.filter((m) => byId.get(m.id)?.status === 'completed').length,
        started: ls.filter((m) => byId.has(m.id)).length,
      }];
    }),
  ) as Summary['perLevel'];

  let mastered: CefrLevel | null = null;
  for (const l of LEVELS) {
    if (perLevel[l].total && perLevel[l].completed === perLevel[l].total) mastered = l;
    else break;
  }

  const recent = [...known].sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
  const current = (recent[0]?.level as CefrLevel | undefined) ?? profileLevel;

  const weak = known
    .map((r) => ({ r, w: weakness(r) }))
    .filter((x): x is { r: LessonProgress; w: { reason: string; score: number } } => x.w !== null)
    .map(({ r, w }) => ({ meta: metaById.get(r.lessonId)!, ...w }))
    .sort((a, b) => a.score - b.score);

  // Continue: the last lesson opened and not finished; otherwise the next new lesson at the working level
  const unfinished = recent.find((r) => r.status !== 'completed');
  const continueLesson = unfinished
    ? metaById.get(unfinished.lessonId)!
    : CATALOG.find((m) => m.level === current && !byId.has(m.id)) ?? CATALOG.find((m) => !byId.has(m.id)) ?? null;

  return {
    total: CATALOG.length,
    completed,
    started: known.length,
    percent: CATALOG.length ? Math.round((100 * completed) / CATALOG.length) : 0,
    accuracy: answered ? Math.round((100 * correct) / answered) : null,
    practiceAnswered: answered,
    avgBest: bests.length ? Math.round(bests.reduce((s, b) => s + b, 0) / bests.length) : null,
    perLevel,
    mastered,
    current,
    weak,
    continueLesson,
  };
}
