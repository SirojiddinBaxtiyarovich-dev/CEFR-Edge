import { useEffect, useState } from 'react';
import { Flame, Trophy } from 'lucide-react';
import { Card } from '@/components/ui';
import { Confetti } from '@/components/Confetti';
import { community, type LearnerProgress } from '@/services/community';

const DAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/** Level, XP bar, streak and badges — shown at the top of the dashboard. */
export function GameStats({ onLeaderboard }: { onLeaderboard: () => void }) {
  const [p, setP] = useState<LearnerProgress | null>(null);
  const [levelUp, setLevelUp] = useState(false);

  useEffect(() => {
    community
      .progress()
      .then((res) => {
        setP(res);
        // Celebrate once when the level is higher than the last one this browser saw
        const key = 'cefr-edge-seen-level';
        const seen = Number(localStorage.getItem(key) || 0);
        if (seen && res.level > seen) setLevelUp(true);
        localStorage.setItem(key, String(res.level));
      })
      .catch(() => setP(null));
  }, []);

  if (!p) return null;
  const inLevel = p.xp - p.levelStartXp;
  const span = p.nextLevelXp - p.levelStartXp;
  const pct = Math.round((inLevel / span) * 100);
  const earned = p.badges.filter((b) => b.earned);

  return (
    <Card className="relative mb-6 overflow-hidden animate-slide-up">
      <Confetti fire={levelUp} />
      {levelUp && (
        <div className="relative mb-4 flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-2.5 text-sm font-semibold text-navy-900">
          <span>🎉 Level up! You reached level {p.level}. Keep going!</span>
          <button type="button" onClick={() => setLevelUp(false)} className="text-xs underline">Close</button>
        </div>
      )}
      <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-amber-200/30 blur-3xl" />
      <div className="relative grid gap-5 md:grid-cols-[auto_1fr_auto] md:items-center">
        {/* Level */}
        <div className="flex items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg">
            <span className="text-2xl font-extrabold">{p.level}</span>
            <span className="absolute -bottom-2 rounded-full bg-amber-400 px-2 text-[10px] font-bold uppercase text-navy-900">Level</span>
          </div>
          <div className="md:hidden">
            <p className="text-sm font-semibold text-navy-800">{p.xp} XP</p>
            <p className="text-xs text-navy-500">{p.weekXp} XP this week</p>
          </div>
        </div>

        {/* XP progress + week */}
        <div className="min-w-0">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-semibold text-navy-700">
              {p.xp} XP <span className="font-normal text-navy-400">· {p.weekXp} this week</span>
            </span>
            <span className="text-navy-400">{p.nextLevelXp - p.xp} XP to level {p.level + 1}</span>
          </div>
          <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-navy-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 via-brand-500 to-brand-600 transition-all duration-1000"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-3 flex items-center gap-1.5">
            {p.calendar.map((d) => (
              <div key={d.date} className="flex flex-col items-center gap-1">
                <span
                  title={d.date}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs ${
                    d.active ? 'bg-amber-400 text-navy-900' : 'bg-navy-50 text-navy-300'
                  }`}
                >
                  {d.active ? <Flame className="h-3.5 w-3.5" /> : '·'}
                </span>
                <span className="text-[10px] text-navy-400">{DAY[new Date(d.date).getDay()]}</span>
              </div>
            ))}
            <div className="ml-3 flex flex-wrap gap-1" title={earned.map((b) => b.title).join(', ')}>
              {earned.slice(0, 6).map((b) => (
                <span key={b.id} className="text-lg" title={`${b.title} — ${b.description}`}>{b.emoji}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Streak */}
        <div className="flex items-center gap-3 md:flex-col md:items-end">
          <div className={`flex items-center gap-2 rounded-2xl px-4 py-2 ${p.streak ? 'bg-amber-50 text-amber-700' : 'bg-navy-50 text-navy-500'}`}>
            <Flame className={`h-6 w-6 ${p.streak ? 'text-orange-500' : ''}`} />
            <div>
              <p className="text-xl font-extrabold leading-none">{p.streak}</p>
              <p className="text-[10px] font-semibold uppercase">day streak</p>
            </div>
          </div>
          {!p.practisedToday && (
            <p className="text-xs font-medium text-orange-600">{p.streak ? 'Practise today to keep it!' : 'Start a streak today'}</p>
          )}
          <button type="button" onClick={onLeaderboard} className="flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
            <Trophy className="h-3.5 w-3.5" /> Leaderboard
          </button>
        </div>
      </div>
    </Card>
  );
}
