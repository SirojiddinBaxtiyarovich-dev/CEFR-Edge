import { apiBlob, apiRequest, BACKEND_BASE_URL } from '@/services/api';

export const SKILLS = ['listening', 'reading', 'writing', 'speaking'] as const;
export type Skill = (typeof SKILLS)[number];

export interface Threshold {
  passMark: number;
  max: number;
}

export interface Rung {
  level: number;
  cefr: string;
  status: 'passed' | 'current' | 'locked';
  examPassed: boolean;
  thresholds: Record<Skill, Threshold> | null;
}

export interface ReviewItem {
  n: number;
  part: string;
  correct: boolean;
  yourAnswer: string | null;
  correctAnswer?: string;
}

export interface TaskReport {
  id: string;
  title?: string;
  score: number;
  comment: string;
  errors: { quote: string; fix: string; note: string }[];
  transcript?: string;
  words?: number;
  targetWords?: string;
  text?: string;
  tooShort?: boolean;
  recorded?: boolean;
}

export interface ResultDetail {
  parts?: { id: string; title: string; correct: number; total: number }[];
  mistakes?: ReviewItem[];
  review?: ReviewItem[];
  criteria?: Record<string, { score: number; comment: string }>;
  tasks?: TaskReport[];
  strengths?: string[];
  recommendations?: string[];
  summaryUz?: string;
  modelAnswers?: Record<string, string>;
  answersRevealed?: boolean;
}

export interface SkillResult {
  id: number;
  skill: Skill;
  number: number;
  status: 'in_progress' | 'pending_grading' | 'grading' | 'graded' | 'expired';
  score: number | null;
  maxScore: number;
  passMark: number;
  passed: boolean | null;
  cefr: string;
  level: number;
  levelCefr: string;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  detail?: ResultDetail;
}

export type SkillState = 'not_started' | 'in_progress' | 'grading' | 'passed' | 'failed';

export interface SkillOverview {
  state: SkillState;
  passMark: number;
  max: number;
  minutes: number;
  tries: number;
  unavailableReason: string | null;
  latest: SkillResult | null;
}

export interface Attempt {
  id: number;
  level: number;
  cefr: string;
  status: 'open' | 'passed' | 'void';
  advanced: boolean;
  levelBefore: number;
  levelAfter: number | null;
  startedAt: string;
  finishedAt: string | null;
  skills: Record<Skill, SkillOverview>;
  passedCount: number;
}

export interface LevelOverview {
  currentLevel: number;
  cefr: string;
  maxLevel: number;
  atTopLevel: boolean;
  thresholds: Record<Skill, Threshold> | null;
  mock: { id: string; title: string; listeningAvailable: boolean; questionsPerExam: number };
  levels: Rung[];
  /** Why a skill cannot be taken right now (e.g. missing Listening recordings), per skill. */
  unavailable: Record<Skill, string | null>;
  attempt: Attempt | null;
  history: Attempt[];
}

// ---- exam content (no answers) ----

export interface Option {
  key: string;
  text: string;
}

export interface Question {
  n: number;
  type: 'mc' | 'gap' | 'match';
  prompt?: string;
  context?: string;
  options?: Option[];
}

export interface Part {
  id: string;
  title: string;
  instruction: string;
  passage?: string;
  passageTitle?: string;
  summary?: string;
  sharedOptions?: Option[];
  image?: string;
  imageUrl?: string;
  audio?: string;
  audioUrl?: string;
  audioAvailable?: boolean;
  questions: Question[];
}

export interface PaperContent {
  title: string;
  minutes: number;
  parts: Part[];
}

export interface WritingTask {
  id: string;
  title: string;
  prompt: string;
  minWords: number;
  maxWords: number;
  targetWords: string;
  showBrief: boolean;
}

export interface WritingContent {
  title: string;
  minutes: number;
  brief: { title: string; text: string };
  tasks: WritingTask[];
}

export interface SpeakingTask {
  id: string;
  part: string;
  title: string;
  prompt: string;
  seconds: number;
  imageUrls: string[];
  bullets?: string[];
  ideas?: Record<string, string[]>;
}

export interface SpeakingContent {
  title: string;
  minutes: number;
  tasks: SpeakingTask[];
}

export interface StartedSkill<C> {
  result: SkillResult;
  resumed: boolean;
  content: C;
}

export interface GradingPending {
  pending: true;
  error: string;
  result: SkillResult;
}

export const isPending = (r: SkillResult | GradingPending): r is GradingPending => (r as GradingPending).pending === true;

// The level is decided only by the server: the client never sends one.
export const levels = {
  me: () => apiRequest<LevelOverview>('/api/v1/levels/me/'),
  open: () => apiRequest<Attempt>('/api/v1/levels/mock/start/', { method: 'POST', body: {} }),
  start: <C>(skill: Skill) =>
    apiRequest<StartedSkill<C>>(`/api/v1/levels/mock/skills/${skill}/start/`, { method: 'POST', body: {}, timeoutMs: 20000 }),
  submitAnswers: (skill: Skill, answers: Record<string, string>) =>
    apiRequest<SkillResult | GradingPending>(`/api/v1/levels/mock/skills/${skill}/submit/`, {
      method: 'POST',
      body: { answers },
      timeoutMs: 150000, // Writing is graded by AI before the response comes back
    }),
  submitRecordings: (form: FormData) =>
    apiRequest<SkillResult | GradingPending>('/api/v1/levels/mock/skills/speaking/submit/', { method: 'POST', body: form, timeoutMs: 240000 }),
  regrade: (skill: 'writing' | 'speaking') =>
    apiRequest<SkillResult | GradingPending>(`/api/v1/levels/mock/skills/${skill}/regrade/`, { method: 'POST', body: {}, timeoutMs: 240000 }),
  result: (id: number) => apiRequest<SkillResult>(`/api/v1/levels/mock/results/${id}/`),
  audio: (url: string) => apiBlob(url),
  assetUrl: (path: string) => `${BACKEND_BASE_URL}${path}`,
};
