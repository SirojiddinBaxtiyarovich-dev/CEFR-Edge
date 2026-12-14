// Grammar progress: saved on the server for signed-in learners, in this browser for demo
// learners (who have no account). Both stores follow the same rules as backend/apps/grammar.
// Either way the server marks every answer: the browser never has the answers.
import { apiRequest } from '@/services/api';
import type { ExerciseType, LessonExercises, Response, Verdict } from './types';

export const PASS_MARK = 70;

export interface LessonProgress {
  lessonId: string;
  level: string;
  status: 'in_progress' | 'completed';
  practiceCorrect: number;
  practiceTotal: number;
  bestScore: number | null;
  lastScore: number | null;
  attempts: number;
  lastSection: string;
  startedAt: string;
  lastOpenedAt: string;
  completedAt: string | null;
}

export interface Activity {
  id: number;
  lessonId: string;
  level: string;
  kind: 'started' | 'practice' | 'assessment';
  correct: number;
  total: number;
  score: number | null;
  passed: boolean | null;
  at: string;
}

export interface ProgressData {
  passMark: number;
  lessons: LessonProgress[];
  history: Activity[];
}

/** Score for one kind of question in the final assessment */
export interface AssessmentPart {
  type: ExerciseType;
  label: string;
  correct: number;
  total: number;
}

/** The server's mark for a whole assessment, plus the saved progress */
interface GradedAssessment {
  score: number;
  passed: boolean;
  correct: number;
  total: number;
  parts: AssessmentPart[];
  /** Every question's verdict, sent only when the assessment is passed */
  review: { id: string; verdict: Verdict }[] | null;
  /** Present when signed in (the server saved the attempt) */
  newlyCompleted?: boolean;
  lesson?: LessonProgress;
}

export interface AssessmentResult extends GradedAssessment {
  newlyCompleted: boolean;
  lesson: LessonProgress;
}

export interface CheckResult {
  verdict: Verdict;
  /** Present when signed in and the try was counted */
  lesson?: LessonProgress;
}

export interface ProgressStore {
  load(): Promise<ProgressData>;
  open(id: string, section?: string): Promise<LessonProgress>;
  /** Mark one practice answer; `first` counts it towards practice accuracy */
  check(id: string, exerciseId: string, response: Response, first: boolean): Promise<CheckResult>;
  /** Mark the final assessment (question id → response) */
  assessment(id: string, answers: Record<string, Response>): Promise<AssessmentResult>;
}

const base = '/api/v1/grammar';

/** A lesson's exercises, without answers (works with or without an account) */
export const loadExercises = (id: string) => apiRequest<LessonExercises>(`${base}/lessons/${id}/exercises/`);

const checkOnServer = (id: string, exerciseId: string, response: Response, first: boolean) =>
  apiRequest<CheckResult>(`${base}/lessons/${id}/check/`, { method: 'POST', body: { exerciseId, response, first } });

const gradeOnServer = (id: string, answers: Record<string, Response>) =>
  apiRequest<GradedAssessment>(`${base}/lessons/${id}/assessment/`, { method: 'POST', body: { answers } });

export const serverStore: ProgressStore = {
  load: () => apiRequest<ProgressData>(`${base}/progress/`),
  open: (id, section) => apiRequest<LessonProgress>(`${base}/lessons/${id}/open/`, { method: 'POST', body: section ? { section } : {} }),
  check: checkOnServer,
  assessment: (id, answers) => gradeOnServer(id, answers) as Promise<AssessmentResult>,
};

// ---- browser store (demo) ----

const KEY = 'cefr-edge-grammar-demo';
const HISTORY_SIZE = 40;

function read(): ProgressData {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && Array.isArray(d.lessons) && Array.isArray(d.history)) return { passMark: PASS_MARK, lessons: d.lessons, history: d.history };
  } catch {
    /* corrupt or unavailable: start empty */
  }
  return { passMark: PASS_MARK, lessons: [], history: [] };
}

function write(d: ProgressData) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ lessons: d.lessons, history: d.history.slice(0, HISTORY_SIZE) }));
  } catch {
    /* storage full or blocked: progress lasts until reload */
  }
}

function levelOf(id: string) {
  return id.slice(0, 2).toUpperCase();
}

function touch(d: ProgressData, id: string): LessonProgress {
  let row = d.lessons.find((l) => l.lessonId === id);
  const now = new Date().toISOString();
  if (!row) {
    row = {
      lessonId: id, level: levelOf(id), status: 'in_progress', practiceCorrect: 0, practiceTotal: 0,
      bestScore: null, lastScore: null, attempts: 0, lastSection: '', startedAt: now, lastOpenedAt: now, completedAt: null,
    };
    d.lessons.push(row);
    log(d, { lessonId: id, level: row.level, kind: 'started', correct: 0, total: 0, score: null, passed: null });
  }
  row.lastOpenedAt = now;
  return row;
}

function log(d: ProgressData, a: Omit<Activity, 'id' | 'at'>) {
  d.history.unshift({ ...a, id: Date.now() + Math.random(), at: new Date().toISOString() });
}

export const localStore: ProgressStore = {
  async load() {
    return read();
  },
  async open(id, section) {
    const d = read();
    const row = touch(d, id);
    if (section) row.lastSection = section;
    write(d);
    return { ...row };
  },
  async check(id, exerciseId, response, first) {
    // Demo learners have no account: the server marks the answer, the browser keeps the count
    const { verdict } = await checkOnServer(id, exerciseId, response, first);
    if (!first) return { verdict };
    const correct = verdict.correct;
    const d = read();
    const row = touch(d, id);
    row.practiceTotal += 1;
    row.practiceCorrect += Number(correct);
    const today = new Date().toDateString();
    let day = d.history.find((a) => a.kind === 'practice' && a.lessonId === id && new Date(a.at).toDateString() === today);
    if (!day) {
      log(d, { lessonId: id, level: row.level, kind: 'practice', correct: 0, total: 0, score: null, passed: null });
      day = d.history[0];
    }
    day.total += 1;
    day.correct += Number(correct);
    day.score = Math.round((100 * day.correct) / day.total);
    write(d);
    return { verdict, lesson: { ...row } };
  },
  async assessment(id, answers) {
    const graded = await gradeOnServer(id, answers);
    const { score, passed, correct, total } = graded;
    const d = read();
    const row = touch(d, id);
    const newlyCompleted = passed && row.status !== 'completed';
    row.attempts += 1;
    row.lastScore = score;
    row.bestScore = row.bestScore === null ? score : Math.max(row.bestScore, score);
    if (newlyCompleted) {
      row.status = 'completed';
      row.completedAt = new Date().toISOString();
    }
    log(d, { lessonId: id, level: row.level, kind: 'assessment', correct, total, score, passed });
    write(d);
    return { ...graded, newlyCompleted, lesson: { ...row } };
  },
};
