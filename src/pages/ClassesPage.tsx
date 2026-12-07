import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  ClipboardList,
  Copy,
  Flame,
  LogOut,
  Plus,
  Trash2,
  Trophy,
  UserMinus,
  Users,
} from 'lucide-react';
import type { PageKey } from '@/types';
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/api';
import { community, type AssignmentKind, type ClassDetail, type ClassSummary } from '@/services/community';
import { LeaderboardRows } from '@/pages/LeaderboardPage';

const KIND_LABEL: Record<AssignmentKind, string> = {
  speaking: 'Speaking practice',
  writing: 'Writing task',
  exam: 'Speaking mock exam',
};
const KIND_PAGE: Record<AssignmentKind, PageKey> = { speaking: 'speaking', writing: 'writing', exam: 'exam' };

function errText(e: unknown) {
  return e instanceof ApiError ? e.message : 'Something went wrong. Please try again.';
}

function ago(iso: string | null) {
  if (!iso) return 'never';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

export function ClassesPage({ onNavigate }: { onNavigate: (p: PageKey) => void }) {
  const { user } = useAuth();
  const [list, setList] = useState<{ teaching: ClassSummary[]; joined: ClassSummary[] } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    community.classes().then(setList).catch((e) => setError(errText(e)));
  }, []);

  useEffect(() => {
    if (user && !user.isDemo) load();
  }, [user, load]);

  if (user?.isDemo) {
    return (
      <div>
        <PageHeader title="Classes" subtitle="Teachers create a class, students join with a code." icon={Users} />
        <EmptyState title="Sign in to use classes" hint="Create a free account to create or join a class." />
      </div>
    );
  }

  if (selected !== null) {
    return <ClassView id={selected} onBack={() => { setSelected(null); load(); }} onNavigate={onNavigate} />;
  }

  return (
    <div>
      <PageHeader
        title="Classes"
        subtitle="Teachers: create a class and follow every student's progress. Students: join with your teacher's code."
        icon={Users}
      />
      {error && <p className="mb-4 text-sm text-rose-600">{error}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <CreateClass onCreated={(c) => { load(); setSelected(c.id); }} />
        <JoinClass onJoined={(c) => { load(); setSelected(c.id); }} />
      </div>

      {!list ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-navy-500"><Spinner /> Loading…</div>
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <ClassList title="Classes I teach" items={list.teaching} empty="You don't teach any class yet." onOpen={setSelected} />
          <ClassList title="Classes I joined" items={list.joined} empty="You haven't joined a class yet." onOpen={setSelected} />
        </div>
      )}
    </div>
  );
}

function CreateClass({ onCreated }: { onCreated: (c: ClassSummary) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card>
      <h2 className="section-title">👩‍🏫 Create a class</h2>
      <p className="mt-1 text-xs text-navy-500">For teachers and learning centres. You get a join code to share with students.</p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            onCreated(await community.createClass(name));
            setName('');
          } catch (ex) {
            setErr(errText(ex));
          } finally {
            setBusy(false);
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. IELTS 7+ evening group" maxLength={80} className="input" />
        <Button type="submit" disabled={busy || name.trim().length < 2}><Plus className="h-4 w-4" /> Create</Button>
      </form>
      {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}
    </Card>
  );
}

function JoinClass({ onJoined }: { onJoined: (c: ClassSummary) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card>
      <h2 className="section-title">🎒 Join a class</h2>
      <p className="mt-1 text-xs text-navy-500">Enter the 6-character code from your teacher.</p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            onJoined(await community.joinClass(code));
            setCode('');
          } catch (ex) {
            setErr(errText(ex));
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          placeholder="ABC123"
          maxLength={6}
          className="input font-mono tracking-[0.3em]"
        />
        <Button type="submit" disabled={busy || code.length !== 6}>Join</Button>
      </form>
      {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}
    </Card>
  );
}

function ClassList({ title, items, empty, onOpen }: { title: string; items: ClassSummary[]; empty: string; onOpen: (id: number) => void }) {
  return (
    <Card>
      <h2 className="section-title">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-navy-400">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-navy-100 px-3 py-3 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-lg">{c.role === 'teacher' ? '👩‍🏫' : '🎒'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy-800">{c.name}</span>
                  <span className="text-xs text-navy-500">
                    {c.role === 'teacher' ? `${c.students} students` : `Teacher: ${c.teacher}`}
                  </span>
                </span>
                {c.code && <Badge tone="brand"><span className="font-mono">{c.code}</span></Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ClassView({ id, onBack, onNavigate }: { id: number; onBack: () => void; onNavigate: (p: PageKey) => void }) {
  const [c, setC] = useState<ClassDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'students' | 'homework' | 'ranking'>('students');
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    community.classDetail(id).then(setC).catch((e) => setError(errText(e)));
  }, [id]);
  useEffect(load, [load]);

  if (error) return <EmptyState title={error} />;
  if (!c) return <div className="flex items-center gap-2 text-sm text-navy-500"><Spinner /> Loading…</div>;

  const teacher = c.role === 'teacher';
  const tabs = teacher ? (['students', 'homework', 'ranking'] as const) : (['homework', 'ranking'] as const);
  const active = (tabs as readonly string[]).includes(tab) ? tab : tabs[0];

  const copyInvite = async () => {
    const text = `SpeakUz AI'dagi "${c.name}" guruhiga qo'shiling! Kod: ${c.code}\n(Classes → Join a class)`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const remove = async () => {
    const msg = teacher ? `Delete the class "${c.name}"? Students and homework will be removed.` : `Leave "${c.name}"?`;
    if (!window.confirm(msg)) return;
    await community.deleteClass(c.id);
    onBack();
  };

  return (
    <div>
      <button type="button" onClick={onBack} className="mb-4 flex items-center gap-1 text-sm font-medium text-navy-500 hover:text-navy-800">
        <ArrowLeft className="h-4 w-4" /> All classes
      </button>
      <Card className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-800">{c.name}</h1>
            <p className="mt-1 text-sm text-navy-500">
              {teacher ? `${c.students} students` : `Teacher: ${c.teacher}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {teacher && c.code && (
              <button
                type="button"
                onClick={() => void copyInvite()}
                className="flex items-center gap-2 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50 px-4 py-2 text-brand-800"
                title="Copy invitation"
              >
                <span className="text-xs font-semibold uppercase">Join code</span>
                <span className="font-mono text-xl font-bold tracking-[0.25em]">{c.code}</span>
                {copied ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            )}
            <Button variant="ghost" onClick={() => void remove()}>
              {teacher ? <Trash2 className="h-4 w-4" /> : <LogOut className="h-4 w-4" />} {teacher ? 'Delete' : 'Leave'}
            </Button>
          </div>
        </div>
        <div className="mt-5 flex gap-1 border-b border-navy-100">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold capitalize transition ${
                active === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-navy-500 hover:text-navy-700'
              }`}
            >
              {t === 'students' ? 'Students' : t === 'homework' ? 'Homework' : 'Ranking'}
            </button>
          ))}
        </div>
      </Card>

      {active === 'students' && teacher && <StudentsTable c={c} onChanged={load} />}
      {active === 'homework' && <Homework c={c} onChanged={load} onNavigate={onNavigate} />}
      {active === 'ranking' && (
        <Card>
          <h2 className="section-title flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-500" /> Class ranking this week</h2>
          <div className="mt-4"><LeaderboardRows rows={c.leaderboard.top} me={c.leaderboard.me} /></div>
        </Card>
      )}
    </div>
  );
}

function StudentsTable({ c, onChanged }: { c: ClassDetail; onChanged: () => void }) {
  const rows = c.studentsDetail ?? [];
  if (!rows.length) {
    return <EmptyState title="No students yet" hint={`Share the join code ${c.code} with your students.`} />;
  }
  const kick = async (username: string, name: string) => {
    if (!window.confirm(`Remove ${name} from the class?`)) return;
    await community.removeStudent(c.id, username);
    onChanged();
  };
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="border-b border-navy-100 text-left text-xs uppercase tracking-wide text-navy-400">
            <th className="px-4 py-3">Student</th>
            <th className="px-3 py-3">Level</th>
            <th className="px-3 py-3">This week</th>
            <th className="px-3 py-3">Streak</th>
            <th className="px-3 py-3">Last 7 days</th>
            <th className="px-3 py-3">Speaking avg</th>
            <th className="px-3 py-3">Last band</th>
            <th className="px-3 py-3">Practice</th>
            <th className="px-3 py-3">Last active</th>
            <th className="px-3 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-navy-100">
          {rows.map((s) => {
            const inactive = !s.lastActive || Date.now() - new Date(s.lastActive).getTime() > 3 * 86400000;
            return (
              <tr key={s.username} className="hover:bg-navy-50/50">
                <td className="px-4 py-3">
                  <p className="font-semibold text-navy-800">{s.name}</p>
                  <p className="text-xs text-navy-400">@{s.username}</p>
                </td>
                <td className="px-3 py-3"><Badge tone="neutral">{s.cefrLevel}</Badge></td>
                <td className="px-3 py-3 font-semibold text-navy-800">{s.weekXp} XP</td>
                <td className="px-3 py-3">
                  <span className={`flex items-center gap-1 font-semibold ${s.streak ? 'text-orange-600' : 'text-navy-300'}`}>
                    <Flame className="h-4 w-4" /> {s.streak}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <div className="flex gap-1">
                    {s.week.map((d) => (
                      <span key={d.date} title={d.date} className={`h-3 w-3 rounded-sm ${d.active ? 'bg-emerald-500' : 'bg-navy-100'}`} />
                    ))}
                  </div>
                </td>
                <td className="px-3 py-3">{s.avgSpeakingScore ?? '—'}</td>
                <td className="px-3 py-3">{s.lastBand !== null ? <Badge tone="brand">{s.lastBand.toFixed(1)}</Badge> : '—'}</td>
                <td className="px-3 py-3 text-xs text-navy-500">
                  🎙 {s.speakingSessions} · ✍️ {s.writingSubmissions} · 🎓 {s.mockExams}
                </td>
                <td className={`px-3 py-3 text-xs ${inactive ? 'font-semibold text-rose-600' : 'text-navy-500'}`}>{ago(s.lastActive)}</td>
                <td className="px-3 py-3 text-right">
                  <button type="button" onClick={() => void kick(s.username, s.name)} title="Remove from class" className="rounded-lg p-1.5 text-navy-300 hover:bg-rose-50 hover:text-rose-600">
                    <UserMinus className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function Homework({ c, onChanged, onNavigate }: { c: ClassDetail; onChanged: () => void; onNavigate: (p: PageKey) => void }) {
  const teacher = c.role === 'teacher';
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<AssignmentKind>('speaking');
  const [instructions, setInstructions] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await community.addAssignment(c.id, { title, kind, instructions, dueDate: due || undefined });
      setTitle('');
      setInstructions('');
      setDue('');
      onChanged();
    } catch (ex) {
      setErr(errText(ex));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className={teacher ? 'lg:col-span-2' : 'lg:col-span-3'}>
        {c.assignments.length === 0 ? (
          <EmptyState title="No homework yet" hint={teacher ? 'Add the first task on the right.' : 'Your teacher has not set any homework.'} />
        ) : (
          <ul className="space-y-3">
            {c.assignments.map((a) => {
              const overdue = a.dueDate && !a.done && new Date(a.dueDate) < new Date(new Date().toDateString());
              return (
                <Card key={a.id} className="flex items-start gap-3">
                  {teacher ? (
                    <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                  ) : a.done ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 shrink-0 text-navy-300" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={`font-semibold ${a.done ? 'text-navy-400 line-through' : 'text-navy-800'}`}>{a.title}</p>
                      <Badge tone="neutral">{KIND_LABEL[a.kind]}</Badge>
                      {a.dueDate && <Badge tone={overdue ? 'error' : 'warning'}>Due {a.dueDate}</Badge>}
                    </div>
                    {a.instructions && <p className="mt-1 whitespace-pre-line text-sm text-navy-600">{a.instructions}</p>}
                    {teacher && (
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-2 w-40 overflow-hidden rounded-full bg-navy-100">
                          <div className="h-full bg-emerald-500" style={{ width: `${c.students ? ((a.doneCount ?? 0) / c.students) * 100 : 0}%` }} />
                        </div>
                        <span className="text-xs text-navy-500">{a.doneCount ?? 0} / {c.students} done</span>
                      </div>
                    )}
                  </div>
                  {teacher ? (
                    <button
                      type="button"
                      onClick={async () => { await community.deleteAssignment(c.id, a.id); onChanged(); }}
                      className="rounded-lg p-1.5 text-navy-300 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : (
                    !a.done && <Button variant="soft" onClick={() => onNavigate(KIND_PAGE[a.kind])}>Start</Button>
                  )}
                </Card>
              );
            })}
          </ul>
        )}
      </div>
      {teacher && (
        <Card>
          <h2 className="section-title">New homework</h2>
          <form onSubmit={(e) => void add(e)} className="mt-3 space-y-3">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, e.g. Talk about your city" maxLength={120} className="input" />
            <select value={kind} onChange={(e) => setKind(e.target.value as AssignmentKind)} className="input">
              {(Object.keys(KIND_LABEL) as AssignmentKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
            <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions (optional)" rows={3} maxLength={1000} className="input resize-none" />
            <label className="block text-xs font-semibold text-navy-500">
              Due date (optional)
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="input mt-1" />
            </label>
            <Button type="submit" disabled={busy || title.trim().length < 2} className="w-full"><Plus className="h-4 w-4" /> Add homework</Button>
            {err && <p className="text-xs text-rose-600">{err}</p>}
            <p className="text-[11px] text-navy-400">A task is marked done automatically when the student practises that kind of task after you set it.</p>
          </form>
        </Card>
      )}
    </div>
  );
}
