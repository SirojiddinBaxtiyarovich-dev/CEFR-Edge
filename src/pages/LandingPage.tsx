import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Languages,
  Send,
  Trophy,
  CheckCircle2,
  GraduationCap,
  Menu,
  Mic,
  PenLine,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
  X,
} from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/Brand';
import { useAuth } from '@/context/AuthContext';
import { SeasonBadge, SeasonPhotoCredit, useSeasonScrollVeil } from '@/seasons';
import { apiRequest } from '@/services/api';
import type { PlatformStats } from '@/types';

interface LandingPageProps {
  onSignIn: () => void;
  onSignUp: () => void;
  onDemo: () => void;
  onOpenApp: () => void;
}

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#levels', label: 'CEFR levels' },
];

const FEATURES: { icon: React.ComponentType<{ className?: string }>; title: string; desc: string; wide?: boolean; isNew?: boolean }[] = [
  {
    icon: Sparkles,
    title: 'Voice calls with AI partners',
    desc: 'Talk out loud — the AI answers in a natural voice. Practise with a tutor, a London barista, passport control, a job interviewer or an IELTS examiner.',
    wide: true,
    isNew: true,
  },
  { icon: Award, title: 'Speaking mock exam', desc: 'A full 3-part IELTS-style test with an AI examiner: band score, CEFR level and a better version of every answer.', isNew: true },
  { icon: Send, title: 'Telegram bot', desc: 'A daily word, speaking questions you answer with voice messages, and streak reminders — right in Telegram.', isNew: true },
  { icon: Languages, title: "Explained in Uzbek", desc: "Mistakes explained in simple Uzbek too, so beginners understand why — not just what.", isNew: true },
  { icon: Mic, title: 'Pronunciation lab', desc: 'Read phrases aloud, see which words came through, and tap any word to hear it.' },
  { icon: PenLine, title: 'Writing checker', desc: 'Essays scored for grammar, vocabulary and coherence, with a CEFR estimate.' },
  { icon: Trophy, title: 'Streaks, XP & leaderboard', desc: 'Earn XP for every practice, keep your streak alive and climb the weekly ranking.', isNew: true },
  { icon: GraduationCap, title: 'CEFR placement', desc: 'A short test that tells you where you stand from A1 to C2.' },
  { icon: BarChart3, title: 'Progress you can see', desc: 'A 12-week activity map, score trends and your exam bands over time.' },
];

const STEPS = [
  { title: 'Create a free account', desc: 'Pick your current level — or take the placement test to find it.' },
  { title: 'Practice every day', desc: 'Talk with the tutor, read phrases aloud and write short essays.' },
  { title: 'Watch your level rise', desc: 'Feedback after every answer and a dashboard that tracks your growth.' },
];

const LEVELS = [
  { code: 'A1', name: 'Beginner', desc: 'Basic phrases and introductions' },
  { code: 'A2', name: 'Elementary', desc: 'Everyday routines and needs' },
  { code: 'B1', name: 'Intermediate', desc: 'Travel, work and opinions' },
  { code: 'B2', name: 'Upper-intermediate', desc: 'Fluent discussion of ideas' },
  { code: 'C1', name: 'Advanced', desc: 'Academic and professional English' },
  { code: 'C2', name: 'Proficient', desc: 'Near-native precision' },
];

export function LandingPage({ onSignIn, onSignUp, onDemo, onOpenApp }: LandingPageProps) {
  useSeasonScrollVeil(); // the season's photograph shows boldly behind the hero
  const { user } = useAuth();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [offline, setOffline] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    apiRequest<PlatformStats>('/api/v1/stats/', { auth: false, timeoutMs: 5000 })
      .then(setStats)
      .catch(() => setOffline(true));
  }, []);

  const signedIn = Boolean(user && !user.isDemo);

  return (
    <div className="season-root min-h-screen overflow-x-hidden bg-canvas text-navy-700">
      {/* ---------- Header ---------- */}
      <header className="sticky top-0 z-30 border-b border-navy-100/70 bg-canvas/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Logo subtitle={false} />
          <nav className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-navy-500 transition hover:text-navy-800">
                {l.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {signedIn ? (
              <button onClick={onOpenApp} className="btn-primary px-4 py-2">
                Dashboard <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button onClick={onSignIn} className="hidden rounded-xl px-4 py-2 text-sm font-semibold text-navy-600 transition hover:bg-navy-50 hover:text-navy-800 sm:block">
                  Sign in
                </button>
                <button onClick={onSignUp} className="btn-primary hidden px-4 py-2 sm:inline-flex">
                  Get started
                </button>
              </>
            )}
            <button
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Menu"
              aria-expanded={menuOpen}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-navy-100 text-navy-600 md:hidden"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-navy-100 px-4 pb-4 pt-2 animate-fade-in md:hidden">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-navy-600">
                {l.label}
              </a>
            ))}
            {!signedIn && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button onClick={onSignIn} className="btn-ghost">Sign in</button>
                <button onClick={onSignUp} className="btn-primary">Get started</button>
              </div>
            )}
          </div>
        )}
      </header>

      {/* ---------- Hero ---------- */}
      <section className="relative">
        <div className="season-hero-glow pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-brand-400/20 blur-3xl" />
          <div className="absolute right-[-120px] top-40 h-72 w-72 rounded-full bg-emerald-400/10 blur-3xl" />
          <div
            className="absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                'linear-gradient(rgb(var(--navy-100)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--navy-100)) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
              maskImage: 'radial-gradient(ellipse 70% 60% at 50% 0%, black 30%, transparent 75%)',
              WebkitMaskImage: 'radial-gradient(ellipse 70% 60% at 50% 0%, black 30%, transparent 75%)',
            }}
          />
        </div>

        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:px-8 lg:pb-28 lg:pt-24">
          <div className="animate-slide-up">
            <div className="flex flex-wrap items-center gap-2">
              <AIStatusPill stats={stats} offline={offline} />
              <SeasonBadge withTagline />
            </div>
            <h1 className="mt-6 text-4xl font-extrabold leading-[1.05] tracking-tight text-navy-900 sm:text-5xl lg:text-6xl">
              Speak English
              <br />
              with{' '}
              <span className="bg-gradient-to-r from-brand-400 via-brand-500 to-[#38d0ff] bg-clip-text text-transparent">confidence.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-navy-500">
              Talk with AI partners out loud, take IELTS-style mock exams and get feedback explained in Uzbek. Built for students in Uzbekistan.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button onClick={signedIn ? onOpenApp : onSignUp} className="btn-primary px-6 py-3.5 text-base shadow-glow">
                {signedIn ? 'Continue learning' : 'Create free account'} <ArrowRight className="h-4 w-4" />
              </button>
              <button onClick={onDemo} className="btn-ghost px-6 py-3.5 text-base">
                <PlayCircle className="h-4 w-4" /> Try the demo
              </button>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-500">
              {['Free to start', 'Voice conversations', 'IELTS band estimate', 'A1 → C2'].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" /> {t}
                </li>
              ))}
            </ul>
          </div>

          <HeroPreview />
        </div>
      </section>

      {/* ---------- Live stats from the backend ---------- */}
      <section className="border-y border-navy-100 bg-navy-50/50">
        <div className="mx-auto grid max-w-6xl grid-cols-2 px-4 sm:px-6 lg:grid-cols-4 lg:divide-x lg:divide-navy-100 lg:px-8">
          {stats && stats.learners + stats.speakingSessions + stats.writingEvaluations > 0 ? (
            <>
              <Stat label="Learners" value={stats.learners} />
              <Stat label="Speaking sessions" value={stats.speakingSessions} />
              <Stat label="Essays evaluated" value={stats.writingEvaluations} />
              <Stat label="CEFR levels covered" value={LEVELS.length} />
            </>
          ) : !stats && !offline ? (
            [0, 1, 2, 3].map((i) => <Stat key={i} label="" value={undefined} />)
          ) : (
            <>
              <Stat label="Practice tools" value={4} />
              <Stat label="CEFR levels, A1 to C2" value={LEVELS.length} />
              <Stat label="AI tutor availability" value="24/7" />
              <Stat label="To get started" value="Free" />
            </>
          )}
        </div>
      </section>

      {/* ---------- Features ---------- */}
      <section id="features" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Features" title="Everything you need to practice English" subtitle="Speak, write, take mock exams and keep a daily habit — with feedback you can act on straight away." />
          <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc, wide, isNew }) => (
              <div
                key={title}
                className={`group relative overflow-hidden rounded-2xl border border-navy-100 bg-surface p-6 transition duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-card ${wide ? 'md:col-span-2' : ''}`}
              >
                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-brand-400/10 opacity-0 blur-2xl transition group-hover:opacity-100" />
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </div>
                {isNew && (
                  <span className="absolute right-5 top-5 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-2 py-0.5 text-[10px] font-bold uppercase text-navy-900">New</span>
                )}
                <h3 className="mt-5 text-base font-bold text-navy-800">{title}</h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-navy-500">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      <section id="how" className="scroll-mt-20 bg-navy-50/50">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="How it works" title="From first word to fluent in three steps" />
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border border-navy-100 bg-surface p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-bold text-white shadow-glow">
                  {i + 1}
                </span>
                <h3 className="mt-5 text-base font-bold text-navy-800">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-navy-500">{s.desc}</p>
                {i < STEPS.length - 1 && (
                  <ArrowRight className="absolute -right-5 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-navy-300 md:block" />
                )}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- CEFR levels ---------- */}
      <section id="levels" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="CEFR aligned" title="Practice that matches your level" subtitle="Conversations, essays and feedback adapt to where you are on the European framework." />
          <div className="mt-14 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {LEVELS.map((l, i) => (
              <div key={l.code} className="rounded-2xl border border-navy-100 bg-surface p-5 transition hover:border-brand-200 hover:shadow-soft">
                <div className="flex items-end gap-1" aria-hidden>
                  {LEVELS.map((_, j) => (
                    <span key={j} className={`w-1.5 rounded-full ${j <= i ? 'bg-brand-500' : 'bg-navy-100'}`} style={{ height: 6 + j * 3 }} />
                  ))}
                </div>
                <p className="mt-4 text-2xl font-extrabold text-navy-900">{l.code}</p>
                <p className="text-sm font-semibold text-navy-700">{l.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-navy-500">{l.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- CTA ---------- */}
      <section className="px-4 pb-24 sm:px-6 lg:px-8">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-[#1d7bff] via-[#0b3fb8] to-[#050b24] px-6 py-16 text-center sm:px-12">
          <div className="pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-[#e0a526]/25 blur-3xl" />
          <h2 className="relative text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Your next conversation starts now.</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-base text-white/80">
            Practice English with an AI tutor that never runs out of patience — at any hour, at your level.
          </p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              onClick={signedIn ? onOpenApp : onSignUp}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-[#0a48b2] transition hover:bg-[#edfafa] active:scale-[0.98]"
            >
              {signedIn ? 'Open dashboard' : 'Create free account'} <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={onDemo}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-6 py-3.5 text-base font-semibold text-white transition hover:bg-white/10"
            >
              Explore the demo
            </button>
          </div>
        </div>
      </section>

      {/* ---------- Footer ---------- */}
      <footer className="border-t border-navy-100">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-navy-500 sm:flex-row sm:px-6 lg:px-8">
          <Logo subtitle={false} />
          <p className="flex items-center gap-1.5 text-center">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" /> CEFR estimates are for practice, not official certification.
          </p>
          <p>© {new Date().getFullYear()} CEFR Edge</p>
        </div>
        <SeasonPhotoCredit className="mx-auto max-w-6xl px-4 pb-6 text-center text-navy-400 sm:px-6 lg:px-8" />
      </footer>
    </div>
  );
}

function AIStatusPill({ stats, offline }: { stats: PlatformStats | null; offline: boolean }) {
  const live = Boolean(stats?.aiConfigured);
  const label = offline
    ? 'Demo mode · backend offline'
    : !stats
      ? 'Connecting…'
      : live
        ? 'Live AI tutor · powered by Gemini'
        : 'Demo mode · AI key not set';
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-navy-100 bg-surface/80 px-3 py-1.5 text-xs font-semibold text-navy-600 shadow-soft backdrop-blur">
      <span className="relative flex h-2 w-2">
        {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${live ? 'bg-emerald-500' : offline ? 'bg-amber-500' : 'bg-navy-300'}`} />
      </span>
      {label}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: number | string | undefined }) {
  return (
    <div className="px-2 py-8 text-center lg:px-6">
      {value === undefined ? (
        <>
          <div className="mx-auto h-9 w-16 animate-pulse rounded-lg bg-navy-100" />
          <div className="mx-auto mt-2 h-4 w-24 animate-pulse rounded bg-navy-100" />
        </>
      ) : (
        <>
          <p className="text-3xl font-extrabold tracking-tight text-navy-900">{value.toLocaleString()}</p>
          <p className="mt-1 text-sm text-navy-500">{label}</p>
        </>
      )}
    </div>
  );
}

function SectionHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-bold uppercase tracking-widest text-brand-600">{eyebrow}</p>
      <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-navy-900 sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-4 text-base leading-relaxed text-navy-500">{subtitle}</p>}
    </div>
  );
}

const WAVE_DELAYS = [0.2, 0.5, 0.35, 0.8, 0.45, 0.9, 0.3, 0.6, 0.4, 0.7, 0.25, 0.55];

/** Illustrative product preview: a short tutor exchange with its feedback card */
function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-md animate-slide-up lg:max-w-none" style={{ animationDelay: '120ms' }}>
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-brand-400/25 via-transparent to-amber-400/20 blur-2xl" />

      <div className="rounded-3xl border border-navy-100 bg-surface p-5 shadow-card">
        <div className="flex items-center justify-between border-b border-navy-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-navy-800">AI Tutor</p>
              <p className="text-[11px] text-navy-500">Topic: Hobbies · Level B1</p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">Listening</span>
        </div>

        <div className="space-y-3 py-4 text-sm">
          <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-navy-50 px-4 py-2.5 text-navy-800">What do you like doing at the weekend?</div>
          <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-md bg-brand-600 px-4 py-2.5 text-white">
            <div className="mb-1.5 flex h-4 items-center gap-0.5" aria-hidden>
              {WAVE_DELAYS.map((d, i) => (
                <span key={i} className="h-full w-0.5 animate-wave rounded-full bg-white/70" style={{ animationDelay: `${d}s` }} />
              ))}
            </div>
            I like play football with my friends.
          </div>
          <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-navy-50 px-4 py-2.5 text-navy-800">Football is great! How often do you play together?</div>
        </div>

        <div className="rounded-2xl border border-navy-100 bg-canvas p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wide text-navy-500">Feedback</p>
            <p className="text-xs font-semibold text-navy-500">
              Score <span className="text-base font-extrabold text-navy-900">80</span>/100
            </p>
          </div>
          <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <span className="line-through opacity-70">like play</span> → <span className="font-semibold">like playing</span> — use -ing after “like”.
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            {(
              [
                ['Grammar', 72],
                ['Vocabulary', 81],
                ['Fluency', 88],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between text-[11px] text-navy-500">
                  <span>{k}</span>
                  <span className="font-semibold text-navy-700">{v}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-navy-100">
                  <div className="h-full rounded-full bg-brand-500" style={{ width: `${v}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -left-6 hidden animate-float items-center gap-2 rounded-2xl border border-navy-100 bg-surface px-3.5 py-2.5 shadow-card sm:flex">
        <Zap className="h-4 w-4 text-amber-500" />
        <span className="text-xs font-semibold text-navy-700">Feedback in seconds</span>
      </div>
      <div
        className="absolute -right-4 -top-5 hidden animate-float items-center gap-2 rounded-2xl border border-navy-100 bg-surface px-3.5 py-2.5 shadow-card sm:flex"
        style={{ animationDelay: '1.5s' }}
      >
        <Target className="h-4 w-4 text-brand-600" />
        <span className="text-xs font-semibold text-navy-700">Daily goal: 20 min</span>
      </div>
    </div>
  );
}
