import { useEffect, useMemo, useState } from 'react';
import { Award, BarChart3, Flame, GraduationCap, Layers, PenLine, Send, Sparkles, Star } from 'lucide-react';
import type { PageKey } from '@/types';
import { Badge, Button, Card, EmptyState, PageHeader, ProgressBar, Spinner, StatCard } from '@/components/ui';
import { community, type History, type LearnerProgress } from '@/services/community';

const ICON = { speaking: Sparkles, writing: PenLine, exam: Award };

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function RealProgress({ onNavigate }: { onNavigate: (p: PageKey) => void }) {
  const [h, setH] = useState<History | null>(null);
  const [p, setP] = useState<LearnerProgress | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    Promise.all([community.history(), community.progress()])
      .then(([hist, prog]) => {
        setH(hist);
        setP(prog);
      })
      .catch(() => setError(true));
  }, []);

  const header = <PageHeader title="Learning Progress" subtitle="Everything you practised, in one place." icon={BarChart3} />;
  if (error) return <div>{header}<EmptyState title="Could not load your progress" hint="Check that the backend is running, then reload." /></div>;
  if (!h || !p) return <div>{header}<div className="flex items-center gap-2 text-sm text-navy-500"><Spinner /> Loading…</div></div>;

  const total = p.counts.speaking + p.counts.writing + p.counts.exam;
  const activeDays = h.heatmap.filter((d) => d.count > 0).length;

  return (
    <div>
      {header}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={`Level ${p.level}`} value={`${p.xp} XP`} icon={Star} />
        <StatCard label="Day streak" value={<span className="flex items-baseline gap-2">{p.streak}<span className="text-xs font-medium text-navy-400">best {p.bestStreak}</span></span>} icon={Flame} accent="amber" />
        <StatCard label="Practice sessions" value={total} icon={Layers} accent="success" />
        <StatCard label="Best mock band" value={p.bestBand !== null ? p.bestBand.toFixed(1) : '—'} icon={GraduationCap} accent="amber" />
      </div>

      {total === 0 ? (
        <Card className="mt-6 text-center">
          <p className="text-4xl">🌱</p>
          <h2 className="mt-2 text-lg font-bold text-navy-800">Your progress story starts today</h2>
          <p className="mt-1 text-sm text-navy-500">Have a conversation, check an essay or take a mock exam — your charts will appear here.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={() => onNavigate('speaking')}><Sparkles className="h-4 w-4" /> Start a conversation</Button>
            <Button variant="soft" onClick={() => onNavigate('exam')}><Award className="h-4 w-4" /> Take a mock exam</Button>
          </div>
        </Card>
      ) : (
        <>
          <Card className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-title">Practice activity — last 12 weeks</h2>
              <span className="text-xs text-navy-500">{activeDays} active days</span>
            </div>
            <Heatmap days={h.heatmap} />
          </Card>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <Card>
              <h2 className="section-title">Average scores by week</h2>
              <TrendChart weeks={h.weeks} />
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <h2 className="section-title">Mock exam bands</h2>
                {h.exams.length > 0 && <Badge tone="brand">Latest {h.exams[h.exams.length - 1].band.toFixed(1)}</Badge>}
              </div>
              {h.exams.length === 0 ? (
                <div className="mt-6 text-center">
                  <p className="text-sm text-navy-500">No mock exams yet. Take one to see your band and CEFR level.</p>
                  <Button className="mt-3" variant="soft" onClick={() => onNavigate('exam')}><Award className="h-4 w-4" /> Take a mock exam</Button>
                </div>
              ) : (
                <ExamChart exams={h.exams} />
              )}
            </Card>
          </div>

          <div className="mt-6 grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <h2 className="section-title">Recent activity</h2>
              <ul className="mt-4 space-y-2">
                {h.recent.map((a, i) => {
                  const Icon = ICON[a.type];
                  return (
                    <li key={i} className="flex items-center gap-3 rounded-xl border border-navy-100 p-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Icon className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-navy-800">{a.title}</span>
                        <span className="text-xs text-navy-500">{a.detail}</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-sm font-bold text-navy-800">{a.score}</span>
                        <span className="text-[11px] text-navy-400">{shortDate(a.date)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Card>
              <h2 className="section-title">Next goals</h2>
              <div className="mt-4 space-y-4 text-sm">
                <Goal label={`Reach level ${p.level + 1}`} detail={`${p.xp - p.levelStartXp} / ${p.nextLevelXp - p.levelStartXp} XP`} pct={((p.xp - p.levelStartXp) / (p.nextLevelXp - p.levelStartXp)) * 100} />
                <Goal label="7-day streak" detail={`${Math.min(p.streak, 7)} / 7 days`} pct={(Math.min(p.streak, 7) / 7) * 100} />
                <Goal label="3 practices this week" detail={`${Math.min(h.weeks[h.weeks.length - 1].sessions, 3)} / 3`} pct={(Math.min(h.weeks[h.weeks.length - 1].sessions, 3) / 3) * 100} />
                {h.telegramAnswers > 0 && (
                  <p className="flex items-center gap-2 rounded-xl bg-sky-500/10 p-2.5 text-xs text-navy-600">
                    <Send className="h-4 w-4 text-sky-500" /> {h.telegramAnswers} voice answers sent from Telegram
                  </p>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Goal({ label, detail, pct }: { label: string; detail: string; pct: number }) {
  return (
    <div>
      <div className="mb-1 flex justify-between">
        <span className="font-medium text-navy-700">{label}</span>
        <span className="text-xs text-navy-500">{detail}</span>
      </div>
      <ProgressBar value={pct} tone={pct >= 100 ? 'success' : 'brand'} />
    </div>
  );
}

const SHADES = ['bg-navy-100', 'bg-brand-200', 'bg-brand-400', 'bg-brand-500', 'bg-brand-700'];

function Heatmap({ days }: { days: { date: string; count: number }[] }) {
  // Columns are weeks (Mon–Sun); pad the first column so rows line up with weekdays
  const columns = useMemo(() => {
    const first = (new Date(days[0].date).getDay() + 6) % 7;
    const cells: ({ date: string; count: number } | null)[] = [...Array(first).fill(null), ...days];
    const cols = [];
    for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7));
    return cols;
  }, [days]);
  return (
    <div className="mt-4 overflow-x-auto">
      <div className="flex min-w-[420px] max-w-2xl gap-1.5">
        <div className="mr-1 flex flex-col justify-around text-[10px] text-navy-400">
          {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((d, i) => <span key={i}>{d}</span>)}
        </div>
        {columns.map((col, i) => (
          <div key={i} className="flex flex-1 flex-col gap-1.5">
            {col.map((d, j) =>
              d ? (
                <span
                  key={j}
                  title={`${shortDate(d.date)}: ${d.count} practice${d.count === 1 ? '' : 's'}`}
                  className={`aspect-square w-full rounded-md transition hover:scale-110 hover:ring-2 hover:ring-brand-300 ${SHADES[Math.min(d.count, 4)]}`}
                />
              ) : (
                <span key={j} className="aspect-square w-full" />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-1 text-[10px] text-navy-400">
        Less {SHADES.map((s) => <span key={s} className={`h-3 w-3 rounded-[3px] ${s}`} />)} More
      </div>
    </div>
  );
}

function linePath(values: (number | null)[], max: number, w: number, h: number) {
  const step = w / Math.max(1, values.length - 1);
  let d = '';
  values.forEach((v, i) => {
    if (v === null) return;
    const x = i * step;
    const y = h - (v / max) * h;
    d += `${d ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
  });
  return d;
}

function TrendChart({ weeks }: { weeks: History['weeks'] }) {
  const W = 300;
  const H = 120;
  const series = [
    { key: 'speakingAvg' as const, label: 'Speaking', cls: 'bg-brand-500 stroke-brand-500 fill-brand-500' },
    { key: 'writingAvg' as const, label: 'Writing', cls: 'bg-amber-500 stroke-amber-500 fill-amber-500' },
  ];
  const hasAny = weeks.some((w) => w.speakingAvg !== null || w.writingAvg !== null);
  if (!hasAny) return <p className="mt-6 text-center text-sm text-navy-500">Scores appear after your first conversation or essay.</p>;
  const step = W / (weeks.length - 1);
  return (
    <div className="mt-4">
      <div className="mb-2 flex gap-4 text-xs text-navy-600">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.cls.split(' ')[0]}`} /> {s.label}</span>
        ))}
      </div>
      <svg viewBox={`-26 -10 ${W + 40} ${H + 30}`} className="w-full">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={0} x2={W} y1={H - (v / 100) * H} y2={H - (v / 100) * H} className="stroke-navy-100" strokeDasharray="3 4" />
            <text x={-4} y={H - (v / 100) * H + 3} textAnchor="end" className="fill-navy-400 text-[8px]">{v}</text>
          </g>
        ))}
        {series.map((s) => (
          <g key={s.key}>
            <path d={linePath(weeks.map((w) => w[s.key]), 100, W, H)} fill="none" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={s.cls.split(' ')[1]} />
            {weeks.map((w, i) =>
              w[s.key] !== null ? (
                <circle key={i} cx={i * step} cy={H - ((w[s.key] as number) / 100) * H} r={3.5} className={s.cls.split(' ')[2]}>
                  <title>{`${s.label}: ${w[s.key]} (week of ${shortDate(w.weekStart)})`}</title>
                </circle>
              ) : null,
            )}
          </g>
        ))}
        {weeks.map((w, i) => (
          <text key={w.weekStart} x={i * step} y={H + 16} textAnchor="middle" className="fill-navy-400 text-[8px]">{shortDate(w.weekStart)}</text>
        ))}
      </svg>
    </div>
  );
}

function ExamChart({ exams }: { exams: History['exams'] }) {
  const last = exams[exams.length - 1];
  const crit = [
    ['Fluency', last.fluency],
    ['Vocabulary', last.lexical],
    ['Grammar', last.grammar],
    ['Pronunciation', last.pronunciation],
  ] as const;
  return (
    <div className="mt-4">
      <div className="flex h-32 items-end gap-2">
        {exams.map((e, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${shortDate(e.date)} — band ${e.band} (${e.cefrLevel})`}>
            <span className="text-[10px] font-semibold text-navy-600">{e.band.toFixed(1)}</span>
            <div
              className={`w-full max-w-[36px] rounded-t-md ${i === exams.length - 1 ? 'bg-gradient-to-t from-brand-600 to-brand-400' : 'bg-navy-200'}`}
              style={{ height: `${(e.band / 9) * 100}px` }}
            />
            <span className="text-[9px] text-navy-400">{shortDate(e.date)}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 space-y-2">
        {crit.map(([label, band]) => (
          <div key={label} className="flex items-center gap-3 text-xs">
            <span className="w-24 text-navy-600">{label}</span>
            <div className="flex-1"><ProgressBar value={(band / 9) * 100} /></div>
            <span className="w-8 text-right font-semibold text-navy-800">{band.toFixed(1)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
