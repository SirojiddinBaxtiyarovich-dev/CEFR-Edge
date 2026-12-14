// Grammar Academy content schema. Lessons are plain JSON files in ./content/<level>/<id>.json:
// edit or add a file and it appears in the Academy (run `npm run validate:grammar` to check it).
// The exercises are not here: they live on the server (backend/apps/grammar/content and the admin).
import type { CefrLevel } from '@/types';

export const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const LEVEL_NAMES: Record<CefrLevel, { en: string; uz: string }> = {
  A1: { en: 'Beginner', uz: "Boshlang'ich" },
  A2: { en: 'Elementary', uz: 'Elementar' },
  B1: { en: 'Intermediate', uz: "O'rta" },
  B2: { en: 'Upper Intermediate', uz: "O'rtadan yuqori" },
  C1: { en: 'Advanced', uz: 'Ilg\'or' },
  C2: { en: 'Proficiency', uz: 'Mukammal' },
};

export interface LessonMeta {
  id: string;
  level: CefrLevel;
  order: number;
  title: string;
  titleUz: string;
  /** One-sentence description in Uzbek */
  summary: string;
  minutes: number;
  tags: string[];
}

export interface Example {
  en: string;
  uz: string;
  note?: string;
}

export interface Formula {
  label: string;
  pattern: string;
  example?: string;
}

export interface FormBlock {
  kind: 'positive' | 'negative' | 'question' | 'short-answer' | 'other';
  label: string;
  pattern: string;
  examples: Example[];
}

export interface Mistake {
  wrong: string;
  right: string;
  whyUz: string;
}

// Exercises come from the server without their answers (backend/apps/grammar): the server
// marks every answer, so nothing here could tell the browser what is right.

interface ExerciseBase {
  id: string;
}

export interface McExercise extends ExerciseBase {
  type: 'mc';
  prompt: string;
  options: { text: string }[];
}

export interface GapExercise extends ExerciseBase {
  type: 'gap';
  /** Contains exactly one "___" */
  prompt: string;
  hint?: string;
}

export interface CorrectExercise extends ExerciseBase {
  type: 'correct';
  /** A sentence with one grammar mistake */
  prompt: string;
}

export interface BuildExercise extends ExerciseBase {
  type: 'build';
  /** What to make, e.g. "Make a negative sentence." */
  prompt: string;
  /** The words to use, e.g. "she / like / coffee" */
  cue: string;
}

export interface OrderExercise extends ExerciseBase {
  type: 'order';
  /** The word bank, already shuffled by the server */
  words: string[];
}

export interface TranslateExercise extends ExerciseBase {
  type: 'translate';
  uz: string;
  hint?: string;
}

export interface ErrorExercise extends ExerciseBase {
  type: 'error';
  /** The sentence split into clickable parts; exactly one part is wrong */
  parts: string[];
}

export type Exercise = McExercise | GapExercise | CorrectExercise | BuildExercise | OrderExercise | TranslateExercise | ErrorExercise;
export type ExerciseType = Exercise['type'];

export const EXERCISE_LABELS: Record<ExerciseType, string> = {
  mc: 'Multiple choice',
  gap: 'Fill in the blank',
  correct: 'Sentence correction',
  build: 'Sentence construction',
  order: 'Word order',
  translate: 'Translation',
  error: 'Find the error',
};

export interface Lesson {
  meta: LessonMeta;
  intro: { en: string; uz: string };
  /** Paragraphs in Uzbek */
  explanationUz: string[];
  /** Rules in English */
  rules: string[];
  formulas: Formula[];
  /** Positive / negative / question forms. Empty when the topic has no such forms. */
  forms: FormBlock[];
  examples: Example[];
  mistakes: Mistake[];
}

/** A lesson's exercises, as the server sends them */
export interface LessonExercises {
  lessonId: string;
  practice: Exercise[];
  assessment: Exercise[];
}

/** The server's mark for one answer */
export interface Verdict {
  correct: boolean;
  /** The right answer, written out for display */
  expected: string;
  /** The learner's answer, written out (for the AI tutor) */
  given: string;
  /** Specific reason this answer is wrong (Uzbek), when known */
  reason?: string;
  /** For typed answers: which words of the learner's answer differ from the expected one */
  diff?: { word: string; ok: boolean }[];
  /** The rule that makes the right answer right (Uzbek) */
  explainUz: string;
  /** Multiple choice and find-the-error: the index of the right option or part */
  answerIndex?: number;
}

/** What the learner gave for one exercise */
export type Response = number | string | string[] | null;
