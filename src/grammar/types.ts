// Grammar Academy content schema. Lessons are plain JSON files in ./content/<level>/<id>.json:
// edit or add a file and it appears in the Academy (run `npm run validate:grammar` to check it).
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

/** A typical wrong answer and why it is wrong (Uzbek). Matched after normalisation. */
export interface Trap {
  answer: string;
  why: string;
}

interface ExerciseBase {
  id: string;
  /** Uzbek: the rule that makes the right answer right. Always shown after checking. */
  explainUz: string;
}

export interface McExercise extends ExerciseBase {
  type: 'mc';
  prompt: string;
  /** Every wrong option carries `why`: the reason it is wrong. */
  options: { text: string; why?: string }[];
  answer: number;
}

export interface GapExercise extends ExerciseBase {
  type: 'gap';
  /** Contains exactly one "___" */
  prompt: string;
  answers: string[];
  hint?: string;
  traps?: Trap[];
}

export interface CorrectExercise extends ExerciseBase {
  type: 'correct';
  /** A sentence with one grammar mistake */
  prompt: string;
  answers: string[];
  traps?: Trap[];
}

export interface BuildExercise extends ExerciseBase {
  type: 'build';
  /** What to make, e.g. "Make a negative sentence." */
  prompt: string;
  /** The words to use, e.g. "she / like / coffee" */
  cue: string;
  answers: string[];
  traps?: Trap[];
}

export interface OrderExercise extends ExerciseBase {
  type: 'order';
  /** The words in the correct order (shown shuffled). Punctuation stays attached to its word. */
  words: string[];
  /** Extra accepted orders (the `words` order is always accepted) */
  alternatives?: string[];
}

export interface TranslateExercise extends ExerciseBase {
  type: 'translate';
  uz: string;
  answers: string[];
  hint?: string;
  traps?: Trap[];
}

export interface ErrorExercise extends ExerciseBase {
  type: 'error';
  /** The sentence split into clickable parts; exactly one part is wrong */
  parts: string[];
  wrong: number;
  /** The corrected form of the wrong part */
  fix: string;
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
  practice: Exercise[];
  assessment: Exercise[];
}

/** What the learner gave for one exercise */
export type Response = number | string | string[] | null;
