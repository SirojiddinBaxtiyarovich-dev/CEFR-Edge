import { apiRequest } from '@/services/api';
import type { CefrLevel } from '@/types';

export interface Badge {
  id: string;
  emoji: string;
  title: string;
  description: string;
  earned: boolean;
}

export interface LearnerProgress {
  xp: number;
  weekXp: number;
  level: number;
  levelStartXp: number;
  nextLevelXp: number;
  streak: number;
  bestStreak: number;
  practisedToday: boolean;
  calendar: { date: string; active: boolean }[];
  counts: { speaking: number; writing: number; exam: number };
  bestBand: number | null;
  badges: Badge[];
}

export interface LeaderRow {
  rank: number | null;
  name: string;
  xp: number;
  level: CefrLevel;
  isMe: boolean;
}

export interface Leaderboard {
  weekStart: string;
  top: LeaderRow[];
  me: LeaderRow | null;
  players: number;
}

export interface TelegramStatus {
  botConfigured: boolean;
  botUsername: string | null;
  linked: boolean;
  telegramName: string | null;
  reminders: boolean | null;
  link?: string;
}

export interface History {
  heatmap: { date: string; count: number }[];
  weeks: { weekStart: string; speakingAvg: number | null; writingAvg: number | null; sessions: number }[];
  exams: { date: string; band: number; cefrLevel: string; fluency: number; lexical: number; grammar: number; pronunciation: number }[];
  recent: { type: 'speaking' | 'writing' | 'exam'; title: string; detail: string; score: string; date: string }[];
  telegramAnswers: number;
}

const base = '/api/v1/community';

export const community = {
  progress: () => apiRequest<LearnerProgress>(`${base}/progress/`),
  history: () => apiRequest<History>(`${base}/history/`),
  leaderboard: () => apiRequest<Leaderboard>(`${base}/leaderboard/`),
  telegram: () => apiRequest<TelegramStatus>(`${base}/telegram/`),
  telegramLink: () => apiRequest<TelegramStatus>(`${base}/telegram/`, { method: 'POST' }),
  telegramUnlink: () => apiRequest<null>(`${base}/telegram/`, { method: 'DELETE' }),
  telegramSettings: (reminders: boolean) =>
    apiRequest<{ reminders: boolean }>(`${base}/telegram/settings/`, { method: 'PATCH', body: { reminders } }),
};
