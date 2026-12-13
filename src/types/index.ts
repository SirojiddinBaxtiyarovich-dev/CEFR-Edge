export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type PageKey =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'speaking'
  | 'exam'
  | 'leaderboard'
  | 'pronunciation'
  | 'writing'
  | 'cefr'
  | 'progress'
  | 'levels'
  | 'grammar'
  | 'settings';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  feedback?: SpeakingFeedback;
  createdAt: number;
  isDemo?: boolean;
}

export interface SpeakingFeedback {
  grammar: string;
  vocabulary: string;
  fluency: string;
  scoreOutOf100: number;
  /** Main mistake explained in Uzbek (when requested) */
  explanationUz?: string;
}

export interface ConversationContext {
  topic: string;
  level: CefrLevel;
  /** Role the AI plays (tutor, ielts, interview, cafe, airport, doctor, friend) */
  persona?: string;
  explainUz?: boolean;
}

export interface WritingFeedback {
  grammar: {
    score: number;
    notes: string[];
  };
  vocabulary: {
    score: number;
    notes: string[];
  };
  coherence: {
    score: number;
    notes: string[];
  };
  cefrLevel: CefrLevel;
  suggestions: string[];
  overallScore: number;
  explanationUz?: string;
}

export interface PronunciationResult {
  transcript: string;
  words: PronunciationWord[];
  overallScore: number;
  recommendations: string[];
}

export interface PronunciationWord {
  word: string;
  status: 'good' | 'review' | 'difficult';
  note?: string;
}

export interface CefrQuestion {
  id: string;
  level: CefrLevel;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface CefrResult {
  score: number;
  total: number;
  estimatedLevel: CefrLevel;
  perLevel: Record<CefrLevel, { correct: number; total: number }>;
}

export interface ActivityItem {
  id: string;
  type: 'speaking' | 'writing' | 'pronunciation' | 'cefr';
  title: string;
  detail: string;
  minutes: number;
  date: string;
}

export interface AppUser {
  name: string;
  username: string;
  email: string;
  isDemo: boolean;
  isStaff: boolean;
  cefrLevel: CefrLevel;
  joinedAt: string;
  dailyGoalMinutes: number;
  todayMinutes: number;
}

export interface UserStats {
  speakingSessions: number;
  writingSubmissions: number;
  avgSpeakingScore: number | null;
  avgWritingScore: number | null;
  activeToday: number;
  weekly: { day: string; count: number }[];
  recent: { id: string; type: 'speaking' | 'writing'; title: string; detail: string; score: number; date: string }[];
}

export interface PlatformStats {
  learners: number;
  speakingSessions: number;
  writingEvaluations: number;
  aiConfigured: boolean;
}

export interface AICapabilityStatus {
  configured: boolean;
  provider: string | null;
}

// --- Speaking mock exam ---
export interface MockExamPart {
  part: 1 | 2 | 3;
  title: string;
  topic?: string;
  cueCard?: { task: string; points: string[] };
  questions: string[];
}

export interface MockExamPaper {
  timing: { part1_answer: number; part2_prep: number; part2_answer: number; part3_answer: number };
  parts: MockExamPart[];
}

export interface MockExamAnswer {
  part: 1 | 2 | 3;
  question: string;
  transcript: string;
  durationSec: number;
}

export type MockCriterion = 'fluency' | 'lexical' | 'grammar' | 'pronunciation';

export interface MockExamReport {
  id?: number;
  band: number;
  cefrLevel: CefrLevel;
  criteria: Record<MockCriterion, { band: number; comment: string }>;
  strengths: string[];
  improvements: string[];
  answers: { comment: string; improved: string }[];
  summaryUz: string;
  isDemo: boolean;
}
