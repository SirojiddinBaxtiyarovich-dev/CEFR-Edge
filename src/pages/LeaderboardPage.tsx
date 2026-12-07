import { useEffect, useState } from 'react';
import { Award, Crown, Flame, Lock, Trophy } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { community, type Leaderboard, type LeaderRow, type LearnerProgress } from '@/services/community';

const MEDAL = ['🥇', '🥈', '🥉'];

export function LeaderboardRows({ rows, me }: { rows: LeaderRow[]; me?: LeaderRow | null }) {
  if (!rows.length) return <EmptyState title="Nobody has practised yet this week" hint="Be the first — every practice earns XP." />;
  const meOutside = me && !rows.some((r) => r.isMe);
  return (
    <ol className="space-y-2">
      {rows.map((r) => <Row key={`${r.rank}-${r.name}`} r={r} />)}
      {meOutside && (
        <>
          <li className="py-1 text-center text-xs text-navy-300">…</li>
          <Row r={me} />
        </>
      )}
    </ol>
  );
}

function Row({ r }: { r: LeaderRow }) {
  const top = r.rank !== null && r.rank <= 3;
  return (
    <li
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
        r.isMe ? 'border-brand-300 bg-brand-50' : top ? 'border-amber-200 bg-amber-50/50' : 'border-navy-100'
      }`}
    >
      <span className="w-8 text-center text-lg font-bold text-navy-500">
        {r.rank === null ? '—' : top ? MEDAL[r.rank - 1] : r.rank}
      </span>
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-xs font-bold text-white">
        {r.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="flex-1 truncate text-sm font-semibold text-navy-800">
        {r.name} {r.isMe && <span className="font-normal text-brand-600">(you)</span>}
      </span>
      <Badge tone="neutral">{r.level}</Badge>
      <span className="w-20 text-right text-sm font-bold text-navy-800">{r.xp} XP</span>
    </li>
  );
}

export function LeaderboardPage() {
  const { user } = useAuth();
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [progress, setProgress] = useState<LearnerProgress | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!user || user.isDemo) return;
    Promise.all([community.leaderboard(), community.progress()])
      .then(([b, p]) => {
        setBoard(b);
        setProgress(p);
      })
      .catch(() => setError(true));
  }, [user]);

  return (
    <div>
      <PageHeader title="Leaderboard" subtitle="Weekly XP ranking — resets every Monday. Practise daily to climb up!" icon={Trophy} />
      {user?.isDemo ? (
        <EmptyState title="Sign in to join the leaderboard" hint="Create a free account to earn XP, streaks and badges." />
      ) : error ? (
        <EmptyState title="Could not load the leaderboard" hint="Check that the backend is running, then reload." />
      ) : !board || !progress ? (
        <div className="flex items-center gap-2 text-sm text-navy-500"><Spinner /> Loading…</div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="section-title flex items-center gap-2"><Crown className="h-4 w-4 text-amber-500" /> This week</h2>
              <span className="text-xs text-navy-400">{board.players} learners · since {board.weekStart}</span>
            </div>
            <div className="mt-4"><LeaderboardRows rows={board.top} me={board.me} /></div>
            <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-navy-50/60 p-3 text-center text-xs text-navy-600">
              <div><p className="text-base font-bold text-navy-800">+10</p>per conversation</div>
              <div><p className="text-base font-bold text-navy-800">+25</p>per essay</div>
              <div><p className="text-base font-bold text-navy-800">+60</p>per mock exam</div>
            </div>
          </Card>
          <div className="space-y-5">
            <Card>
              <h2 className="section-title flex items-center gap-2"><Flame className="h-4 w-4 text-orange-500" /> Your streak</h2>
              <p className="mt-2 text-4xl font-extrabold text-navy-800">{progress.streak} <span className="text-base font-medium text-navy-500">days</span></p>
              <p className="mt-1 text-xs text-navy-500">Best: {progress.bestStreak} days · Level {progress.level} · {progress.xp} XP</p>
            </Card>
            <Card>
              <h2 className="section-title flex items-center gap-2"><Award className="h-4 w-4 text-brand-600" /> Badges</h2>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {progress.badges.map((b) => (
                  <div
                    key={b.id}
                    title={b.description}
                    className={`rounded-xl border p-2.5 text-center ${b.earned ? 'border-amber-200 bg-amber-50' : 'border-navy-100 opacity-50 grayscale'}`}
                  >
                    <div className="text-2xl">{b.earned ? b.emoji : <Lock className="mx-auto h-6 w-6 text-navy-300" />}</div>
                    <p className="mt-1 text-xs font-semibold text-navy-700">{b.title}</p>
                    <p className="text-[10px] leading-tight text-navy-400">{b.description}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
