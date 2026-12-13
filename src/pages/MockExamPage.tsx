import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  Headphones,
  Lightbulb,
  Mic,
  MicOff,
  Printer,
  Share2,
  RotateCcw,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MockCriterion, MockExamAnswer, MockExamPaper, MockExamReport } from '@/types';
import { Badge, Button, Card, DemoBanner, PageHeader, ProgressBar, Spinner } from '@/components/ui';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { useAIStatus } from '@/hooks/useAIStatus';
import { MockExamError, evaluateMockExam, getMockExamPaper } from '@/services/aiService';
import { speak, stopSpeaking } from '@/services/tts';
import { makeShareCard, shareOrDownload } from '@/services/shareCard';
import { useAuth } from '@/context/AuthContext';
import { Confetti } from '@/components/Confetti';
import { useExamFocus } from '@/seasons';

// ---------------------------------------------------------------------------
// Exam steps
// ---------------------------------------------------------------------------

type Step =
  | { kind: 'answer'; part: 1 | 2 | 3; question: string; limit: number; intro?: string }
  | { kind: 'prep'; part: 2; question: string; points: string[]; limit: number };

function buildSteps(paper: MockExamPaper): Step[] {
  const steps: Step[] = [];
  for (const p of paper.parts) {
    if (p.part === 2 && p.cueCard) {
      steps.push({ kind: 'prep', part: 2, question: p.cueCard.task, points: p.cueCard.points, limit: paper.timing.part2_prep });
      steps.push({ kind: 'answer', part: 2, question: p.cueCard.task, limit: paper.timing.part2_answer });
      continue;
    }
    p.questions.forEach((q, i) => {
      const intro =
        i === 0 && p.part === 1
          ? `Good morning. My name is Aziza and I will be your examiner today. In this first part, I'd like to ask you some questions about ${p.topic?.toLowerCase() ?? 'yourself'}.`
          : i === 0 && p.part === 3
            ? "Thank you. We've been talking about your cue card topic, and now I'd like to discuss some more general questions related to it."
            : undefined;
      steps.push({
        kind: 'answer',
        part: p.part,
        question: q,
        limit: p.part === 1 ? paper.timing.part1_answer : paper.timing.part3_answer,
        intro,
      });
    });
  }
  return steps;
}

type Stage = 'intro' | 'running' | 'evaluating' | 'report';

const CRITERIA: { key: MockCriterion; label: string }[] = [
  { key: 'fluency', label: 'Fluency & Coherence' },
  { key: 'lexical', label: 'Lexical Resource' },
  { key: 'grammar', label: 'Grammatical Range & Accuracy' },
  { key: 'pronunciation', label: 'Pronunciation' },
];

function fmt(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function MockExamPage() {
  const aiStatus = useAIStatus();
  const [stage, setStage] = useState<Stage>('intro');
  const [paper, setPaper] = useState<MockExamPaper | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [answers, setAnswers] = useState<MockExamAnswer[]>([]);
  const [report, setReport] = useState<MockExamReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  useExamFocus(stage === 'running'); // seasonal motion pauses during the timed exam

  const start = async () => {
    setStarting(true);
    setError(null);
    // Ask for the microphone up front, so the exam is not interrupted later
    try {
      const stream = await navigator.mediaDevices?.getUserMedia?.({ audio: true });
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* typing still works */
    }
    const p = await getMockExamPaper();
    setPaper(p);
    setAnswers([]);
    setReport(null);
    setStarting(false);
    setStage('running');
  };

  const finish = useCallback(async (all: MockExamAnswer[]) => {
    setAnswers(all);
    setStage('evaluating');
    setError(null);
    try {
      setReport(await evaluateMockExam(all));
      setStage('report');
    } catch (err) {
      setError(err instanceof MockExamError ? err.message : 'Something went wrong while scoring. Please try again.');
      setStage('report');
    }
  }, []);

  const retryScoring = () => void finish(answers);

  return (
    <div>
      <PageHeader
        title="Speaking Mock Exam"
        subtitle="A full IELTS-style speaking test with an AI examiner — band score, CEFR level and a detailed report."
        icon={Award}
      />
      {aiStatus && !aiStatus.configured && <DemoBanner />}

      {stage === 'intro' && <Intro voiceOn={voiceOn} setVoiceOn={setVoiceOn} onStart={start} starting={starting} />}
      {stage === 'running' && paper && (
        <ExamRunner paper={paper} voiceOn={voiceOn} setVoiceOn={setVoiceOn} onFinish={finish} />
      )}
      {stage === 'evaluating' && (
        <Card className="flex flex-col items-center gap-4 py-16 text-center">
          <div className="relative">
            <div className="h-16 w-16 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600" />
            <Sparkles className="absolute inset-0 m-auto h-6 w-6 text-brand-600" />
          </div>
          <div>
            <p className="text-lg font-semibold text-navy-800">The examiner is marking your test…</p>
            <p className="mt-1 text-sm text-navy-500">Checking fluency, vocabulary, grammar and pronunciation. This takes about 15–30 seconds.</p>
          </div>
        </Card>
      )}
      {stage === 'report' && (
        <>
          {error && (
            <Card className="mb-5 border-rose-200 bg-rose-50">
              <p className="text-sm font-semibold text-rose-700">{error}</p>
              <div className="mt-3 flex gap-2">
                <Button onClick={retryScoring}>Try scoring again</Button>
                <Button variant="ghost" onClick={() => setStage('intro')}>Back</Button>
              </div>
            </Card>
          )}
          {report && <Report report={report} answers={answers} onRestart={() => setStage('intro')} />}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Intro
// ---------------------------------------------------------------------------

function Intro({
  voiceOn,
  setVoiceOn,
  onStart,
  starting,
}: {
  voiceOn: boolean;
  setVoiceOn: (v: boolean) => void;
  onStart: () => void;
  starting: boolean;
}) {
  const parts = [
    { n: 1, title: 'Interview', time: '4 questions · ~35 s each', text: 'Short questions about you, your home, studies and interests.' },
    { n: 2, title: 'Long turn', time: '1 min prep · 2 min talk', text: 'A cue card topic. Make notes, then speak for up to two minutes.' },
    { n: 3, title: 'Discussion', time: '3 questions · ~1 min each', text: 'Deeper, more abstract questions linked to your Part 2 topic.' },
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="relative overflow-hidden lg:col-span-2">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand-100/60 blur-3xl" />
        <Badge tone="brand"><Sparkles className="h-3 w-3" /> New</Badge>
        <h2 className="mt-3 text-2xl font-bold text-navy-800">Take a real speaking test in 12 minutes</h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-navy-600">
          The AI examiner reads every question aloud, the timer runs like in the real exam, and at the end you get an
          estimated IELTS band, your CEFR level and an improved version of each answer.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {parts.map((p) => (
            <div key={p.n} className="rounded-xl border border-navy-100 bg-surface p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Part {p.n}</p>
              <p className="mt-1 font-semibold text-navy-800">{p.title}</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-navy-500"><Clock className="h-3 w-3" /> {p.time}</p>
              <p className="mt-2 text-xs leading-relaxed text-navy-500">{p.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button onClick={onStart} disabled={starting} className="px-6">
            {starting ? <Spinner className="border-white/40 border-t-white" /> : <Mic className="h-4 w-4" />}
            Start the exam
          </Button>
          <button
            type="button"
            onClick={() => setVoiceOn(!voiceOn)}
            className="flex items-center gap-2 rounded-xl border border-navy-100 px-3 py-2 text-sm text-navy-600 hover:bg-navy-50"
          >
            {voiceOn ? <Volume2 className="h-4 w-4 text-brand-600" /> : <VolumeX className="h-4 w-4" />}
            Examiner voice {voiceOn ? 'on' : 'off'}
          </button>
        </div>
      </Card>
      <Card>
        <h3 className="section-title flex items-center gap-2"><Headphones className="h-4 w-4 text-brand-600" /> Before you start</h3>
        <ul className="mt-3 space-y-2.5 text-sm text-navy-600">
          <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Use Chrome and allow the microphone.</li>
          <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Find a quiet place and use headphones if you can.</li>
          <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Answer with full sentences — give reasons and examples.</li>
          <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> You can correct the transcript by typing before moving on.</li>
        </ul>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Running exam
// ---------------------------------------------------------------------------

function ExamRunner({
  paper,
  voiceOn,
  setVoiceOn,
  onFinish,
}: {
  paper: MockExamPaper;
  voiceOn: boolean;
  setVoiceOn: (v: boolean) => void;
  onFinish: (answers: MockExamAnswer[]) => void;
}) {
  const steps = useMemo(() => buildSteps(paper), [paper]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'speaking' | 'ready' | 'answering'>('speaking');
  const [remaining, setRemaining] = useState(0);
  const [draft, setDraft] = useState('');
  const [notes, setNotes] = useState('');
  const answersRef = useRef<MockExamAnswer[]>([]);
  const startedAtRef = useRef(0);
  // Text kept from before the mic was paused, so resuming appends instead of erasing edits
  const baseRef = useRef('');
  const sr = useSpeechRecognition('en-US', { continuous: true });
  const step = steps[index];
  const answerSteps = steps.filter((s) => s.kind === 'answer').length;
  const answeredCount = answersRef.current.length;

  // Live transcript into the editable answer box
  useEffect(() => {
    if (sr.listening) setDraft(`${baseRef.current} ${sr.transcript}`.trim());
  }, [sr.transcript, sr.listening]);

  const beginAnswer = useCallback(() => {
    setDraft('');
    baseRef.current = '';
    setPhase('answering');
    startedAtRef.current = Date.now();
    setRemaining(step.limit);
    if (step.kind === 'answer' && sr.supported) sr.start();
  }, [step, sr]);

  // Each new step: the examiner reads the question, then the answer timer starts
  useEffect(() => {
    if (!step) return;
    setPhase('speaking');
    setDraft('');
    const text =
      step.kind === 'prep'
        ? `Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. You have one minute to prepare. ${step.question}`
        : step.part === 2
          ? 'All right? Remember you have one to two minutes for this. Please start speaking now.'
          : `${step.intro ? step.intro + ' ' : ''}${step.question}`;
    let cancelled = false;
    const go = () => {
      if (!cancelled) beginAnswer();
    };
    if (voiceOn) speak(text, go);
    else window.setTimeout(go, 400);
    return () => {
      cancelled = true;
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const next = useCallback(() => {
    sr.stop();
    stopSpeaking();
    if (step.kind === 'answer') {
      const spent = Math.round((Date.now() - startedAtRef.current) / 1000);
      answersRef.current = [
        ...answersRef.current,
        { part: step.part, question: step.question, transcript: (draft || `${baseRef.current} ${sr.transcript}`).trim(), durationSec: Math.min(spent, step.limit) },
      ];
    }
    if (index + 1 >= steps.length) {
      onFinish(answersRef.current);
    } else {
      setIndex(index + 1);
    }
  }, [sr, step, draft, index, steps.length, onFinish]);

  // Countdown; time up moves on automatically, like in the real exam
  const nextRef = useRef(next);
  nextRef.current = next;
  useEffect(() => {
    if (phase !== 'answering') return;
    const t = window.setInterval(() => {
      const left = step.limit - (Date.now() - startedAtRef.current) / 1000;
      setRemaining(left);
      if (left <= 0) {
        window.clearInterval(t);
        nextRef.current();
      }
    }, 250);
    return () => window.clearInterval(t);
  }, [phase, step]);

  if (!step) return null;
  const pct = step.limit ? (remaining / step.limit) * 100 : 0;
  const low = remaining <= 10;

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  step.part === n ? 'bg-brand-600 text-white' : step.part > n ? 'bg-brand-50 text-brand-700' : 'bg-navy-50 text-navy-400'
                }`}
              >
                Part {n}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setVoiceOn(!voiceOn)}
            className="flex items-center gap-1.5 text-xs text-navy-500 hover:text-navy-700"
          >
            {voiceOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />} Voice
          </button>
        </div>

        {/* Examiner */}
        <div className="mt-6 flex items-start gap-4">
          <div className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-lg font-bold text-white ${phase === 'speaking' ? 'animate-pulse-soft' : ''}`}>
            A
            {phase === 'speaking' && <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow"><Volume2 className="h-3 w-3 text-brand-600" /></span>}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">Examiner · {phase === 'speaking' ? 'speaking…' : step.kind === 'prep' ? 'preparation time' : 'your turn'}</p>
            {step.kind === 'prep' || step.part === 2 ? (
              <CueCard task={step.question} points={step.kind === 'prep' ? step.points : paper.parts.find((p) => p.part === 2)?.cueCard?.points ?? []} />
            ) : (
              <p className="mt-1 text-xl font-semibold leading-snug text-navy-800">{step.question}</p>
            )}
          </div>
        </div>

        {/* Timer */}
        <div className="mt-6">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 font-medium text-navy-500">
              <Clock className="h-3.5 w-3.5" />
              {step.kind === 'prep' ? 'Preparation' : 'Speaking time'}
            </span>
            <span className={`font-mono text-sm font-semibold ${low && phase === 'answering' ? 'text-rose-600' : 'text-navy-700'}`}>
              {phase === 'answering' ? fmt(remaining) : fmt(step.limit)}
            </span>
          </div>
          <ProgressBar value={phase === 'answering' ? pct : 100} tone={low && phase === 'answering' ? 'warning' : 'brand'} />
        </div>

        {/* Answer area */}
        {step.kind === 'prep' ? (
          <div className="mt-5">
            <label className="text-xs font-semibold text-navy-500">Your notes (only for you — not marked)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              placeholder="Key words, ideas, examples…"
              className="input mt-1.5 resize-none"
            />
          </div>
        ) : (
          <div className="mt-5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-navy-500">Your answer (live transcript — you can edit it)</label>
              {sr.listening && (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> Recording
                </span>
              )}
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              readOnly={sr.listening}
              rows={step.part === 2 ? 7 : 4}
              placeholder={sr.supported ? (phase === 'answering' ? 'Start speaking…' : 'Listen to the question…') : 'Type your answer here (microphone not available in this browser)'}
              className="input mt-1.5 resize-none"
            />
            {sr.error && <p className="mt-1.5 text-xs text-rose-500">{sr.error}</p>}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {phase === 'speaking' && (
            <Button variant="soft" onClick={() => { stopSpeaking(); beginAnswer(); }}>
              <SkipForward className="h-4 w-4" /> Skip intro
            </Button>
          )}
          {phase === 'answering' && step.kind === 'answer' && sr.supported && (
            <Button
              variant="soft"
              onClick={() => {
                if (sr.listening) {
                  sr.stop();
                } else {
                  baseRef.current = draft;
                  sr.start();
                }
              }}
            >
              {sr.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {sr.listening ? 'Pause mic' : 'Resume mic'}
            </Button>
          )}
          {phase === 'answering' && (
            <Button onClick={next} className="ml-auto">
              {step.kind === 'prep' ? 'Start speaking now' : index + 1 >= steps.length ? 'Finish the exam' : 'Next question'}
              <SkipForward className="h-4 w-4" />
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <h3 className="section-title">Progress</h3>
        <p className="mt-1 text-sm text-navy-500">{answeredCount} of {answerSteps} answers recorded</p>
        <div className="mt-3"><ProgressBar value={(answeredCount / answerSteps) * 100} /></div>
        <ol className="mt-5 space-y-2 text-sm">
          {steps.map((s, i) =>
            s.kind === 'prep' ? null : (
              <li key={i} className={`flex gap-2 ${i === index ? 'font-semibold text-navy-800' : i < index ? 'text-navy-400 line-through decoration-navy-200' : 'text-navy-500'}`}>
                <span className="w-6 shrink-0 text-xs text-navy-400">P{s.part}</span>
                <span className="line-clamp-2">{s.question}</span>
              </li>
            ),
          )}
        </ol>
        <div className="mt-5 rounded-xl bg-brand-50 p-3 text-xs leading-relaxed text-brand-800">
          <Lightbulb className="mb-1 h-4 w-4" />
          {step.part === 1 && 'Part 1: answer directly, then add one reason or example.'}
          {step.part === 2 && 'Part 2: cover every point on the card and keep talking until the timer ends.'}
          {step.part === 3 && 'Part 3: give your opinion, explain why, and compare different views.'}
        </div>
      </Card>
    </div>
  );
}

function CueCard({ task, points }: { task: string; points: string[] }) {
  return (
    <div className="mt-2 rounded-xl border-2 border-dashed border-brand-200 bg-brand-50/50 p-4">
      <p className="text-lg font-semibold text-navy-800">{task}</p>
      <p className="mt-2 text-xs font-semibold text-navy-500">You should say:</p>
      <ul className="mt-1 list-inside list-disc space-y-0.5 text-sm text-navy-700">
        {points.map((p) => <li key={p}>{p}</li>)}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

function BandRing({ band }: { band: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setShown(band), 150);
    return () => window.clearTimeout(t);
  }, [band]);
  return (
    <div className="relative h-36 w-36">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-navy-100" />
        <circle
          cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round"
          className="stroke-brand-500 transition-[stroke-dashoffset] duration-1000 ease-out"
          strokeDasharray={c}
          strokeDashoffset={c - (shown / 9) * c}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold text-navy-800">{band.toFixed(1)}</span>
        <span className="text-xs font-medium text-navy-400">IELTS band</span>
      </div>
    </div>
  );
}

function Report({ report, answers, onRestart }: { report: MockExamReport; answers: MockExamAnswer[]; onRestart: () => void }) {
  const [open, setOpen] = useState<number | null>(0);
  const { user } = useAuth();
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    setSharing(true);
    try {
      const blob = await makeShareCard(report, user?.name || 'CEFR Edge learner');
      await shareOrDownload(blob, `cefr-edge-band-${report.band.toFixed(1)}.png`);
    } finally {
      setSharing(false);
    }
  };
  return (
    <div className="space-y-5 print:space-y-3">
      <Confetti fire={!report.isDemo} />
      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-brand-100/50 blur-3xl print:hidden" />
        <div className="relative flex flex-col items-center gap-6 md:flex-row">
          <BandRing band={report.band} />
          <div className="flex-1 text-center md:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
              <Badge tone="brand">CEFR {report.cefrLevel}</Badge>
              {report.isDemo && <Badge tone="warning">Demo estimate</Badge>}
            </div>
            <h2 className="mt-2 text-2xl font-bold text-navy-800">Your estimated level: {report.cefrLevel}</h2>
            {report.summaryUz && (
              <p className="mt-3 rounded-xl bg-brand-50 p-3 text-sm leading-relaxed text-brand-900">
                <span className="mr-1 font-semibold">🇺🇿 Xulosa:</span>{report.summaryUz}
              </p>
            )}
          </div>
          <div className="flex gap-2 print:hidden md:flex-col">
            {!report.isDemo && (
              <Button onClick={() => void share()} disabled={sharing} className="bg-gradient-to-r from-pink-500 to-orange-400 hover:opacity-90">
                {sharing ? <Spinner className="border-white/40 border-t-white" /> : <Share2 className="h-4 w-4" />} Share card
              </Button>
            )}
            <Button onClick={onRestart} variant={report.isDemo ? 'primary' : 'soft'}><RotateCcw className="h-4 w-4" /> New exam</Button>
            <Button variant="ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Save PDF</Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        {CRITERIA.map(({ key, label }) => {
          const c = report.criteria[key];
          return (
            <Card key={key}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-navy-700">{label}</h3>
                <span className="text-lg font-bold text-brand-700">{c.band.toFixed(1)}</span>
              </div>
              <div className="mt-2"><ProgressBar value={(c.band / 9) * 100} tone={c.band >= 6.5 ? 'success' : c.band >= 5 ? 'brand' : 'warning'} /></div>
              <p className="mt-3 text-sm leading-relaxed text-navy-600">{c.comment}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <h3 className="section-title flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Strengths</h3>
          <ul className="mt-3 space-y-2 text-sm text-navy-600">{report.strengths.map((s) => <li key={s}>• {s}</li>)}</ul>
        </Card>
        <Card>
          <h3 className="section-title flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-500" /> How to get a higher band</h3>
          <ul className="mt-3 space-y-2 text-sm text-navy-600">{report.improvements.map((s) => <li key={s}>• {s}</li>)}</ul>
        </Card>
      </div>

      <Card className="p-0">
        <h3 className="section-title px-5 pt-5">Answer by answer</h3>
        <ul className="mt-3 divide-y divide-navy-100">
          {answers.map((a, i) => {
            const fb = report.answers[i] ?? { comment: '', improved: '' };
            const isOpen = open === i;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-navy-50/60"
                >
                  <span className="w-7 shrink-0 text-xs font-semibold text-brand-600">P{a.part}</span>
                  <span className="flex-1 text-sm font-medium text-navy-700">{a.question}</span>
                  <ChevronDown className={`h-4 w-4 text-navy-400 transition print:hidden ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                <div className={`${isOpen ? 'block' : 'hidden'} space-y-3 px-5 pb-5 print:block`}>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">Your answer · {a.durationSec}s</p>
                    <p className="mt-1 text-sm text-navy-700">{a.transcript || <em className="text-navy-400">No answer</em>}</p>
                  </div>
                  {fb.comment && <p className="text-sm text-navy-600"><span className="font-semibold">Examiner:</span> {fb.comment}</p>}
                  {fb.improved && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">A higher-band answer</p>
                        <button type="button" onClick={() => speak(fb.improved)} className="flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 print:hidden">
                          <Volume2 className="h-3.5 w-3.5" /> Listen
                        </button>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-emerald-900">{fb.improved}</p>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="text-center text-xs text-navy-400">
        This is an AI estimate for practice, not an official IELTS or CEFR result.
      </p>
    </div>
  );
}
