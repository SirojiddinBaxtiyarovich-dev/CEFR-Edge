// Grammar tutor: one call to the backend, which holds the Gemini key. When AI is not
// available we say so; we never make up an answer.
import { apiRequest, ApiError } from '@/services/api';
import type { CefrLevel } from '@/types';
import type { Lesson } from './types';

export type TutorMode = 'ask' | 'simpler' | 'examples' | 'why' | 'practice';

export interface TutorTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface TutorExercise {
  prompt: string;
  studentAnswer: string;
  correctAnswer: string;
  /** The lesson's own explanation for this question (and this wrong answer, if it has one) */
  explanation?: string;
}

/** The lesson's own rules travel with every question, so the AI stays consistent with the lesson. */
export function lessonContext(lesson: Lesson) {
  const rules = [
    ...lesson.rules.map((r) => `- ${r}`),
    ...lesson.formulas.map((f) => `- ${f.label}: ${f.pattern}`),
  ].join('\n');
  return { title: lesson.meta.title, level: lesson.meta.level, rules };
}

export async function askTutor(args: {
  mode: TutorMode;
  lesson: Lesson;
  level: CefrLevel;
  question?: string;
  history: TutorTurn[];
  exercise?: TutorExercise;
}): Promise<string> {
  try {
    const res = await apiRequest<{ reply: string }>('/api/ai/grammar', {
      method: 'POST',
      timeoutMs: 60000,
      body: {
        mode: args.mode,
        level: args.level,
        lesson: lessonContext(args.lesson),
        question: args.question ?? '',
        history: args.history.slice(-6),
        exercise: args.exercise,
      },
    });
    return res.reply;
  } catch (err) {
    if (err instanceof ApiError && err.status === 429) throw new Error("Too many questions in a short time. Wait a minute and ask again.");
    throw err instanceof ApiError ? new Error(err.message) : err;
  }
}
