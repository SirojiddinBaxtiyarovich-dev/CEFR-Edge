import { useEffect, useState } from 'react';
import { BookOpen, Clock, Flame, GraduationCap, Mic, PenLine, Sparkles, ArrowRight, Target, Layers } from 'lucide-react';
import type { PageKey, UserStats } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { Card, DemoBanner, PageHeader, ProgressBar, StatCard, Badge, EmptyState, Spinner } from '@/components/ui';
import { DEMO_ACTIVITIES, DEMO_PROGRESS, DEMO_WEEKLY_MINUTES, RECOMMENDED_EXERCISES } from '@/services/demoData';
import { apiRequest } from '@/services/api';
import { useAIStatus } from '@/hooks/useAIStatus';
import { GameStats } from '@/components/GameStats';

const activityIcon = {
  speaking: Sparkles,
  writing: PenLine,
  pronunciation: Mic,
  cefr: GraduationCap,
};

const recommendedNav: Record<string, PageKey> = {
  speaking: 'speaking',
  writing: 'writing',
  pronunciation: 'pronunciation',
  cefr: 'cefr',
};

const SPOTLIGHT: { page: PageKey; emoji: string; eyebrow: string; title: string; desc: string; cta: string; gradient: string }[] = [
  { page: 'speaking', emoji: '📞', eyebrow: 'Voice call', title: 'Talk with an AI partner', desc: 'Order coffee in London or pass a job interview — out loud.', cta: 'Start a call', gradient: 'from-teal-500 to-cyan-600' },
  { page: 'levels', emoji: '🪜', eyebrow: 'Level path', title: 'Unlock the next level', desc: 'Pass the four-skill CEFR mock exam (Listening, Reading, Writing, Speaking) to unlock the next level.', cta: 'Open level path', gradient: 'from-blue-500 to-blue-700' },
  { page: 'exam', emoji: '🎓', eyebrow: 'Mock exam', title: 'Get your IELTS band', desc: 'A 12-minute speaking test with a full AI report.', cta: 'Take the exam', gradient: 'from-indigo-500 to-violet-600' },
  { page: 'leaderboard', emoji: '🏆', eyebrow: 'This week', title: 'Climb the leaderboard', desc: 'Earn XP, keep your streak and collect badges.', cta: 'See ranking', gradient: 'from-amber-500 to-orange-600' },
];

interface ActivityRow {
  id: string;
  type: keyof typeof activityIcon;
  title: string;
  detail: string;
  aside: string;
  date: string;
}

export function DashboardPage({ onNavigate }: { onNavigate: (p: PageKey) => void }) {
  const { user } = useAuth();
  const aiStatus = useAIStatus();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const isDemo = Boolean(user?.isDemo);

  useEffect(() => {
    if (!user || user.isDemo) return;
    apiRequest<UserStats>('/api/v1/auth/stats/')
      .then(setStats)
      .catch(() => setStatsError(true));
  }, [user]);

  if (!user) return null;
  const firstName = user.name.split(' ')[0];

  if (!isDemo && !stats) {
    return (
      <div>
        <PageHeader title={`Welcome back, ${firstName}`} subtitle="Here's your English learning overview for today." icon={BookOpen} />
        {statsError ? (
          <EmptyState title="Could not load your stats" hint="Check that the backend is running, then reload the page." />
        ) : (
          <div className="flex items-center gap-2 text-sm text-navy-500">
            <Spinner /> Loading your progress…
          </div>
        )}
      </div>
    );
  }

  // Demo users see illustrative data; signed-in users see what the backend recorded
  const activities: ActivityRow[] = stats
    ? stats.recent.map((a) => ({ ...a, aside: `${a.score}`, date: a.date.slice(5, 10) }))
    : DEMO_ACTIVITIES.slice(0, 5).map((a) => ({ ...a, aside: `${a.minutes}m`, date: a.date.slice(5) }));
  const weekly = stats
    ? stats.weekly.map((d) => ({ day: d.day, value: d.count, title: `${d.count} sessions` }))
    : DEMO_WEEKLY_MINUTES.map((d) => ({ day: d.day, value: d.minutes, title: `${d.minutes} min` }));
  const maxWeekly = Math.max(1, ...weekly.map((d) => d.value));
  const goalPct = Math.round((user.todayMinutes / user.dailyGoalMinutes) * 100);

  return (
    <div>
      <PageHeader title={`Welcome back, ${firstName}`} subtitle="Here's your English learning overview for today." icon={BookOpen} />

      {aiStatus && !aiStatus.configured && <DemoBanner />}

      {!isDemo && <GameStats onLeaderboard={() => onNavigate('leaderboard')} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Current CEFR level" value={user.cefrLevel} icon={GraduationCap} />
        {stats ? (
          <>
            <StatCard label="Practice sessions" value={stats.speakingSessions + stats.writingSubmissions} icon={Layers} accent="success" />
            <StatCard label="Avg. speaking score" value={stats.avgSpeakingScore ?? '—'} icon={Sparkles} accent="amber" />
            <StatCard label="Avg. writing score" value={stats.avgWritingScore ?? '—'} icon={PenLine} accent="amber" />
          </>
        ) : (
          <>
            <StatCard label="Total practice" value={`${DEMO_PROGRESS.totalPracticeMinutes}m`} icon={Clock} accent="success" />
            <StatCard label="Speaking score" value={`${DEMO_PROGRESS.speakingTrend[DEMO_PROGRESS.speakingTrend.length - 1]}`} icon={Sparkles} accent="amber" />
            <StatCard label="Writing score" value={`${DEMO_PROGRESS.writingTrend[DEMO_PROGRESS.writingTrend.length - 1]}`} icon={PenLine} accent="amber" />
          </>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {SPOTLIGHT.map((f) => (
          <button
            key={f.page}
            type="button"
            onClick={() => onNavigate(f.page)}
            className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-left text-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow ${f.gradient}`}
          >
            <span className="pointer-events-none absolute -right-6 -top-6 text-7xl opacity-25 transition duration-500 group-hover:rotate-12 group-hover:scale-110">{f.emoji}</span>
            <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">{f.eyebrow}</p>
            <p className="mt-1 text-lg font-bold">{f.title}</p>
            <p className="mt-1 max-w-[16rem] text-sm text-white/85">{f.desc}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold">
              {f.cta} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </span>
          </button>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Recent activities</h2>
            {isDemo && <Badge tone="neutral">Demo data</Badge>}
          </div>
          {activities.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="No practice yet" hint="Talk with the AI tutor or check an essay — your sessions will appear here." />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {activities.map((a) => {
                const Icon = activityIcon[a.type];
                return (
                  <div key={a.id} className="flex items-center gap-3 rounded-xl border border-navy-100 p-3 transition hover:bg-navy-50/50">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy-800">{a.title}</p>
                      <p className="truncate text-xs text-navy-500">{a.detail}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-navy-700">{a.aside}</p>
                      <p className="text-[11px] text-navy-400">{a.date}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="section-title">Today</h2>
              <Target className="h-4 w-4 text-brand-600" />
            </div>
            {stats ? (
              <>
                <p className="mt-4 text-3xl font-bold text-navy-800">
                  {stats.activeToday}
                  <span className="text-base font-medium text-navy-400"> {stats.activeToday === 1 ? 'session' : 'sessions'}</span>
                </p>
                <p className="mt-3 text-xs text-navy-500">
                  Your goal is {user.dailyGoalMinutes} minutes a day.{' '}
                  {stats.activeToday === 0 ? 'A short conversation is a great start.' : 'Nice work — keep going!'}
                </p>
              </>
            ) : (
              <>
                <div className="mt-4 flex items-end justify-between">
                  <p className="text-3xl font-bold text-navy-800">{user.todayMinutes}<span className="text-base font-medium text-navy-400">/{user.dailyGoalMinutes}m</span></p>
                  <Badge tone={goalPct >= 100 ? 'success' : 'brand'}>{goalPct}%</Badge>
                </div>
                <div className="mt-3">
                  <ProgressBar value={goalPct} tone={goalPct >= 100 ? 'success' : 'brand'} />
                </div>
                <p className="mt-3 text-xs text-navy-500">
                  <Flame className="mr-1 inline h-3.5 w-3.5 text-amber-500" />
                  {DEMO_PROGRESS.streakDays}-day streak — keep it up!
                </p>
              </>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <h2 className="section-title">This week</h2>
              <span className="text-[11px] text-navy-400">{stats ? 'sessions' : 'minutes'}</span>
            </div>
            <div className="mt-4 flex h-28 items-end justify-between gap-2">
              {weekly.map((d, i) => (
                <div key={`${d.day}-${i}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <div
                    className="w-full rounded-t-md bg-brand-500/80 transition-all"
                    style={{ height: `${Math.max(4, (d.value / maxWeekly) * 100)}%`, opacity: d.value ? 1 : 0.35 }}
                    title={d.title}
                  />
                  <span className="text-[10px] text-navy-400">{d.day}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Recommended exercises</h2>
          <button onClick={() => onNavigate('speaking')} className="btn-soft">
            Start practicing <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {RECOMMENDED_EXERCISES.map((r) => {
            const Icon = activityIcon[r.type];
            return (
              <button
                key={r.id}
                onClick={() => onNavigate(recommendedNav[r.type])}
                className="group flex items-center gap-3 rounded-xl border border-navy-100 p-4 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Icon className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-navy-800">{r.title}</p>
                  <p className="text-xs text-navy-500">{r.level} · {r.minutes} min</p>
                </div>
                <ArrowRight className="h-4 w-4 text-navy-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
