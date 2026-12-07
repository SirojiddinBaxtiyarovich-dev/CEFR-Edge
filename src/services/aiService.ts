import type {
  AICapabilityStatus,
  MockExamAnswer,
  MockExamPaper,
  MockExamReport,
  CefrLevel,
  ConversationContext,
  PronunciationResult,
  SpeakingFeedback,
  WritingFeedback,
} from '@/types';
import { calculateCefrResult } from '@/services/demoData';
import { ApiError, BACKEND_BASE_URL, apiRequest } from '@/services/api';

const NOT_CONFIGURED: AICapabilityStatus = { configured: false, provider: null };

// Live AI is available only when the backend is reachable and reports a Gemini key.
// The key itself lives on the backend and is never shipped to the browser.
async function checkAIStatus(): Promise<AICapabilityStatus> {
  try {
    const res = await fetch(`${BACKEND_BASE_URL}/api/ai/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return NOT_CONFIGURED;
    const data = await res.json();
    if (data.status === 'ok' && data.geminiConfigured) {
      return { configured: true, provider: 'gemini' };
    }
    return NOT_CONFIGURED;
  } catch {
    return NOT_CONFIGURED;
  }
}

// Cached so every page shares a single health check. A negative result is not
// cached, so starting the backend later is picked up on the next request.
let statusPromise: Promise<AICapabilityStatus> | null = null;

export function getAIStatus(): Promise<AICapabilityStatus> {
  if (!statusPromise) {
    statusPromise = checkAIStatus().then((status) => {
      if (!status.configured) statusPromise = null;
      return status;
    });
  }
  return statusPromise;
}

// --- LLM Call (backend proxy) ---
// Sent with the user's token when logged in, so the backend saves the result
// to their history; anonymous and demo users get feedback without saving.
function callBackendAPI<T>(endpoint: string, body: object): Promise<T> {
  return apiRequest<T>(endpoint, { method: 'POST', body, timeoutMs: 60000 });
}

// --- Speaking Tutor ---
export interface SpeakingResponse {
  reply: string;
  feedback: SpeakingFeedback;
  isDemo: boolean;
}

export async function getSpeakingResponse(
  userText: string,
  context: ConversationContext,
  history: { role: 'user' | 'assistant'; content: string }[],
): Promise<SpeakingResponse> {
  // If not configured, immediately return demo
  if (!(await getAIStatus()).configured) {
    return demoSpeakingResponse(userText);
  }

  try {
    const body = {
      userText,
      topic: context.topic,
      level: context.level,
      history,
      persona: context.persona ?? 'tutor',
      explainUz: Boolean(context.explainUz),
    };
    return await callBackendAPI<SpeakingResponse>('/api/v1/speaking/submit/', body);
  } catch (err) {
    console.error('Speaking API error:', err);
    // Fallback to demo response when backend fails
    return demoSpeakingResponse(userText);
  }
}

function demoSpeakingResponse(userText: string): SpeakingResponse {
  const lower = userText.toLowerCase();
  const replies: Record<string, string> = {
    greeting: "Hello! I'm glad you're practicing. Tell me, what did you do yesterday?",
    family: 'That sounds lovely. Can you describe one of your family members in more detail?',
    hobby: 'Interesting! How often do you do that, and why do you enjoy it?',
    food: 'Yum! What is your favorite dish to cook at home?',
    default: `That's a great point. Could you say a bit more about it? Try using a full sentence with because or so.`,
  };
  let reply = replies.default;
  if (/(hello|hi|hey|good morning|assalom)/.test(lower)) reply = replies.greeting;
  else if (/(family|mother|father|brother|sister|parent)/.test(lower)) reply = replies.family;
  else if (/(hobby|sport|read|music|game|play)/.test(lower)) reply = replies.hobby;
  else if (/(food|eat|cook|meal|dinner|lunch)/.test(lower)) reply = replies.food;

  const wordCount = userText.trim().split(/\s+/).filter(Boolean).length;
  const hasCapital = /^[A-Z]/.test(userText.trim());
  const hasEndPunct = /[.!?]$/.test(userText.trim());

  const grammarNotes: string[] = [];
  if (!hasCapital) grammarNotes.push('Start sentences with a capital letter.');
  if (!hasEndPunct) grammarNotes.push('End your sentence with proper punctuation (. ! ?).');
  if (/\bi is\b|\bi are\b/.test(lower)) grammarNotes.push('Use "I am" instead of "I is/are".');
  if (grammarNotes.length === 0) grammarNotes.push('Sentence structure looks good for your level.');
  else grammarNotes.push('Overall grammar is understandable — small fixes will improve clarity.');

  const score = Math.max(40, Math.min(92, 65 + wordCount * 2 + (hasCapital ? 5 : 0) + (hasEndPunct ? 5 : 0)));

  return {
    reply,
    feedback: {
      grammar: grammarNotes.join(' '),
      vocabulary: `You used ${wordCount} words. Try adding one descriptive adjective (e.g., "interesting", "delicious").`,
      fluency: wordCount < 5 ? 'Try to speak in full sentences rather than short phrases.' : 'Good fluency — keep the flow going.',
      scoreOutOf100: score,
      explanationUz: !hasCapital
        ? "Gapni bosh harf bilan boshlang: masalan, «i wake up» emas, «I wake up»."
        : /\bi is\b|\bi are\b/.test(lower)
          ? "«I» bilan doim «am» ishlatiladi: «I am», «I is» emas."
          : "Yaxshi! Gapingizni «because» yoki «so» bilan davom ettirib, uzunroq javob bering.",
    },
    isDemo: true,
  };
}

// --- Writing Checker ---
export interface WritingResponse {
  feedback: WritingFeedback;
  isDemo: boolean;
}

export async function getWritingFeedback(essay: string, explainUz = false): Promise<WritingResponse> {
  // If not configured, immediately return demo
  if (!(await getAIStatus()).configured) {
    return demoWritingFeedback(essay);
  }

  try {
    return await callBackendAPI<WritingResponse>('/api/v1/evaluations/submit/', { essay, explainUz });
  } catch (err) {
    console.error('Writing API error:', err);
    return demoWritingFeedback(essay);
  }
}

function demoWritingFeedback(essay: string): WritingResponse {
  const words = essay.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentences = essay.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const sentenceCount = sentences.length;
  const avgLen = sentenceCount ? wordCount / sentenceCount : wordCount;

  const grammarNotes: string[] = [];
  const vocabNotes: string[] = [];
  const coherenceNotes: string[] = [];
  const suggestions: string[] = [];

  const hasCapital = /^[A-Z]/.test(essay.trim());
  const hasEndPunct = /[.!?]$/.test(essay.trim());
  if (!hasCapital) grammarNotes.push('Start your essay with a capital letter.');
  if (!hasEndPunct) grammarNotes.push('Add a closing punctuation mark at the end.');
  const lower = essay.toLowerCase();
  if (/\bi is\b|\bi are\b|\nshe are\b|\sshe are\b/.test(lower))
    grammarNotes.push('Subject-verb agreement: check "I am / he is / she is".');
  if (grammarNotes.length === 0)
    grammarNotes.push('Grammar is largely correct for this level. Keep practicing varied tenses.');

  const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z']/g, '')));
  const lexicalDiversity = wordCount ? uniqueWords.size / wordCount : 0;
  if (lexicalDiversity < 0.4 && wordCount > 20)
    vocabNotes.push('You repeat some words. Try synonyms to enrich vocabulary.');
  else vocabNotes.push('Good range of vocabulary. Add a few advanced linking words (however, therefore, in addition).');

  if (sentenceCount < 3) coherenceNotes.push('Use multiple sentences to develop your ideas.');
  else if (avgLen > 28) coherenceNotes.push('Some sentences are long — split them for clarity.');
  else coherenceNotes.push('Ideas are connected reasonably well. Use transition words to improve flow.');

  suggestions.push('Plan your essay: introduction, body, conclusion.');
  suggestions.push('Read your writing aloud to catch awkward phrasing.');
  suggestions.push('Replace simple words like "good" or "nice" with more precise alternatives.');

  let level: WritingFeedback['cefrLevel'] = 'A2';
  if (wordCount > 120 && lexicalDiversity > 0.5) level = 'B1';
  if (wordCount > 180 && lexicalDiversity > 0.55) level = 'B2';

  const grammarScore = Math.max(50, 88 - grammarNotes.length * 6);
  const vocabScore = Math.max(50, Math.min(98, 78 + Math.round(lexicalDiversity * 30)));
  const coherenceScore = Math.max(50, 80 - coherenceNotes.length * 6);
  const overall = Math.round((grammarScore + vocabScore + coherenceScore) / 3);

  return {
    feedback: {
      grammar: { score: grammarScore, notes: grammarNotes },
      vocabulary: { score: vocabScore, notes: vocabNotes },
      coherence: { score: coherenceScore, notes: coherenceNotes },
      cefrLevel: level,
      suggestions,
      overallScore: overall,
    },
    isDemo: true,
  };
}

// --- CEFR Practice Feedback ---
export interface CefrFeedbackResponse {
  estimatedLevel: CefrLevel;
  score: number;
  total: number;
  perLevel: Record<CefrLevel, { correct: number; total: number }>;
  isDemo: boolean;
}

// Scoring is deterministic: the answer key lives in CEFR_QUESTIONS on the client,
// so there is nothing for the backend/AI to add here.
export async function getCefrFeedback(answers: (number | null)[]): Promise<CefrFeedbackResponse> {
  return { ...calculateCefrResult(answers), isDemo: false };
}

// --- Pronunciation Analysis ---
// Browser speech recognition only gives us a transcript, so this compares words
// against the target phrase locally. Phoneme-level scoring would need an audio API.
export function getPronunciationAnalysis(
  transcript: string,
  targetPhrase: string
): Promise<{
  result: PronunciationResult;
  isDemo: boolean;
}> {
  const targetWords = targetPhrase.toLowerCase().replace(/[^a-z'\s]/g, '').split(/\s+/).filter(Boolean);
  const spokenWords = transcript.toLowerCase().replace(/[^a-z'\s]/g, '').split(/\s+/).filter(Boolean);
  const spokenSet = new Set(spokenWords);

  const words = targetWords.map((w) => {
    if (spokenSet.has(w)) return { word: w, status: 'good' as const };
    if (w.length >= 3 && spokenWords.some((s) => s.length >= 3 && (s.startsWith(w.slice(0, 3)) || w.startsWith(s.slice(0, 3))))) {
      return { word: w, status: 'review' as const, note: 'Possibly mispronounced — listen and retry.' };
    }
    return { word: w, status: 'difficult' as const, note: 'Word missing or unclear. Say it slowly.' };
  });

  const goodCount = words.filter((w) => w.status === 'good').length;
  const score = Math.round((goodCount / Math.max(1, targetWords.length)) * 100);

  const recommendations: string[] = [];
  if (score < 70) recommendations.push('Slow down and articulate each word.');
  recommendations.push('Practice difficult words in isolation first.');
  recommendations.push('Record yourself and compare with a native pronunciation sample.');

  return Promise.resolve({
    result: {
      transcript,
      words,
      overallScore: Math.max(20, score),
      recommendations,
    },
    isDemo: false,
  });
}

// --- Speaking Mock Exam ---
const FALLBACK_PAPER: MockExamPaper = {
  timing: { part1_answer: 35, part2_prep: 60, part2_answer: 120, part3_answer: 60 },
  parts: [
    {
      part: 1,
      title: 'Part 1 — Introduction & interview',
      topic: 'Free time',
      questions: [
        'What do you usually do in your free time?',
        'Do you prefer spending free time alone or with friends?',
        'Did you have the same hobbies when you were a child?',
        'Is there a new hobby you would like to try?',
      ],
    },
    {
      part: 2,
      title: 'Part 2 — Long turn',
      cueCard: {
        task: 'Describe a skill you would like to learn.',
        points: ['what the skill is', 'how you would learn it', 'how long it would take', 'and explain why you want to learn it'],
      },
      questions: ['Describe a skill you would like to learn.'],
    },
    {
      part: 3,
      title: 'Part 3 — Discussion',
      questions: [
        'Which skills are most important for young people today?',
        'Is it better to learn a skill from a teacher or online?',
        'Should schools teach more practical skills? Why?',
      ],
    },
  ],
};

/** A fresh random exam from the backend question bank (offline: a built-in paper). */
export async function getMockExamPaper(): Promise<MockExamPaper> {
  try {
    return await apiRequest<MockExamPaper>('/api/v1/speaking/mock/questions/', { auth: false, timeoutMs: 8000 });
  } catch {
    return FALLBACK_PAPER;
  }
}

/** Error the UI should show instead of silently falling back (limit reached, too many attempts). */
export class MockExamError extends Error {}

export async function evaluateMockExam(answers: MockExamAnswer[]): Promise<MockExamReport> {
  if (!(await getAIStatus()).configured) return demoMockReport(answers);
  try {
    return await apiRequest<MockExamReport>('/api/v1/speaking/mock/evaluate/', {
      method: 'POST',
      body: { answers },
      timeoutMs: 90000,
    });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 429 || err.status === 503 || err.status === 400)) {
      throw new MockExamError(
        err.status === 429
          ? 'You have taken many exams in the last hour. Please try again a little later.'
          : err.message,
      );
    }
    console.error('Mock exam API error:', err);
    return demoMockReport(answers);
  }
}

function demoMockReport(answers: MockExamAnswer[]): MockExamReport {
  const words = answers.map((a) => a.transcript.trim().split(/\s+/).filter(Boolean));
  const total = words.reduce((n, w) => n + w.length, 0);
  const unique = new Set(words.flat().map((w) => w.toLowerCase().replace(/[^a-z']/g, ''))).size;
  const answered = answers.filter((a) => a.transcript.trim()).length / Math.max(1, answers.length);
  const half = (n: number) => Math.round(Math.max(2, Math.min(8, n)) * 2) / 2;
  const fluency = half(3 + total / 60 + answered * 1.5);
  const lexical = half(3 + (unique / Math.max(1, total)) * 4 + total / 120);
  const grammar = half((fluency + lexical) / 2 - 0.5);
  const pronunciation = half((fluency + lexical) / 2);
  const band = half((fluency + lexical + grammar + pronunciation) / 4);
  const cefr: CefrLevel = band >= 8.5 ? 'C2' : band >= 7 ? 'C1' : band >= 5.5 ? 'B2' : band >= 4 ? 'B1' : band >= 3 ? 'A2' : 'A1';
  return {
    band,
    cefrLevel: cefr,
    criteria: {
      fluency: { band: fluency, comment: `You spoke ${total} words in total. Longer, developed answers raise this score.` },
      lexical: { band: lexical, comment: `${unique} different words used. Add topic-specific vocabulary and collocations.` },
      grammar: { band: grammar, comment: 'Rule-based estimate only — live AI checks your tenses and sentence structures.' },
      pronunciation: { band: pronunciation, comment: 'Not assessed in demo mode.' },
    },
    strengths: total > 80 ? ['You kept talking and answered most questions.'] : ['You attempted the full test — that is the hardest step.'],
    improvements: ['Extend each Part 1 answer to 2–3 sentences with a reason or example.', 'In Part 2, use all four cue-card points and speak for the full two minutes.'],
    answers: answers.map(() => ({ comment: '', improved: '' })),
    summaryUz: "Bu demo baho: u oddiy qoidalar asosida hisoblangan, haqiqiy AI tahlili emas. Jonli AI yoqilganda batafsil baho va yaxshilangan javoblar chiqadi.",
    isDemo: true,
  };
}
