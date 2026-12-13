import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, CheckCircle2, ExternalLink, GraduationCap, Info, KeyRound, Languages, LogOut, Mic, Palette, Send, Settings as SettingsIcon, Target, User } from 'lucide-react';
import { usePrefs } from '@/services/prefs';
import { community, type TelegramStatus } from '@/services/community';
import { PageHeader, Card, Button, Badge, Spinner } from '@/components/ui';
import { ThemePicker } from '@/components/Brand';
import { SeasonBadge, SeasonPhotoCredit, useSeason } from '@/seasons';
import { useAuth, type ProfileChanges } from '@/context/AuthContext';
import { useAIStatus } from '@/hooks/useAIStatus';
import { ADMIN_URL } from '@/services/api';
import type { CefrLevel } from '@/types';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function SettingsPage() {
  const { user, updateProfile, logout } = useAuth();
  const status = useAIStatus();
  const [goal, setGoal] = useState(user?.dailyGoalMinutes ?? 20);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const savedTimer = useRef<number>();

  const save = async (changes: ProfileChanges) => {
    setSaveState('saving');
    try {
      await updateProfile(changes);
      setSaveState('saved');
      window.clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setSaveState('idle'), 1500);
    } catch {
      setSaveState('error');
    }
  };

  // Persist the slider once the user stops dragging
  useEffect(() => {
    if (!user || goal === user.dailyGoalMinutes) return;
    const t = window.setTimeout(() => void save({ dailyGoalMinutes: goal }), 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal]);

  if (!user) return null;

  const accountType = user.isDemo ? 'Demo account' : user.isStaff ? 'Administrator' : 'Learner';

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Settings" subtitle="Manage your profile and preferences." icon={SettingsIcon} />
        <SaveIndicator state={saveState} demo={user.isDemo} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-brand-600" />
            <h2 className="section-title">Profile</h2>
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <Row label="Name" value={user.name} />
            {!user.isDemo && <Row label="Username" value={user.username} />}
            <Row label="Email" value={user.email} />
            <Row label="Account type" value={<Badge tone={user.isDemo ? 'warning' : 'brand'}>{accountType}</Badge>} />
            <Row label="Joined" value={user.joinedAt} />
          </div>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-brand-600" />
            <h2 className="section-title">Appearance</h2>
          </div>
          <p className="mt-2 text-sm text-navy-500">Choose light, dark, or follow your device setting.</p>
          <div className="mt-4">
            <ThemePicker />
          </div>
          <SeasonalEffectsToggle />
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-brand-600" />
            <h2 className="section-title">CEFR level</h2>
          </div>
          <p className="mt-2 text-sm text-navy-500">Set the level used to tailor AI conversations and feedback.</p>
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {LEVELS.map((l) => (
              <button
                key={l}
                onClick={() => void save({ cefrLevel: l })}
                className={`rounded-xl border py-2.5 text-sm font-semibold transition ${
                  user.cefrLevel === l ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-navy-100 text-navy-600 hover:bg-navy-50'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-brand-600" />
            <h2 className="section-title">Daily learning goal</h2>
          </div>
          <p className="mt-2 text-sm text-navy-500">Target minutes of practice per day.</p>
          <div className="mt-4 flex items-center gap-4">
            <input
              type="range"
              min={5}
              max={120}
              step={5}
              value={goal}
              onChange={(e) => setGoal(Number(e.target.value))}
              aria-label="Daily goal in minutes"
              className="flex-1 accent-brand-600"
            />
            <span className="w-20 text-right text-lg font-bold text-navy-800">{goal}m</span>
          </div>
        </Card>

        <UzbekCard />

        <TelegramCard demo={user.isDemo} />

        <Card>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand-600" />
            <h2 className="section-title">AI service status</h2>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <Row label="Live AI configured" value={!status ? <Badge tone="neutral">Checking…</Badge> : status.configured ? <Badge tone="success">Yes</Badge> : <Badge tone="warning">No — demo fallback</Badge>} />
            <Row label="Provider" value={status?.provider ?? '—'} />
          </div>
          <div className="mt-4 rounded-xl bg-navy-50/60 p-3 text-xs text-navy-500">
            <Info className="mr-1 inline h-3.5 w-3.5" />
            To enable live AI, run the backend with <code className="rounded bg-surface px-1">GEMINI_API_KEY</code> set in <code className="rounded bg-surface px-1">backend/.env</code>. The key stays on the server and is never sent to the browser.
          </div>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-brand-600" />
            <h2 className="section-title">Microphone & browser notes</h2>
          </div>
          <ul className="mt-3 space-y-2 text-sm text-navy-600">
            <li>Speech recognition uses your browser's built-in API (best in Chrome over HTTPS).</li>
            <li>Allow microphone access when prompted. No audio is stored.</li>
            <li>If your browser doesn't support speech recognition, you can still type in the speaking tutor.</li>
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="section-title">{user.isDemo ? 'End demo session' : 'Sign out'}</h2>
              <p className="mt-1 text-sm text-navy-500">
                {user.isDemo ? 'Exit the demo and return to the landing page.' : 'Sign out of CEFR Edge on this device.'}
              </p>
            </div>
            <div className="flex gap-2">
              {user.isStaff && (
                <a href={ADMIN_URL} target="_blank" rel="noreferrer" className="btn-soft">
                  Admin panel <ExternalLink className="h-4 w-4" />
                </a>
              )}
              <Button onClick={() => void logout()} variant="ghost">
                <LogOut className="h-4 w-4" /> {user.isDemo ? 'Exit demo' : 'Sign out'}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function SaveIndicator({ state, demo }: { state: 'idle' | 'saving' | 'saved' | 'error'; demo: boolean }) {
  if (state === 'idle') return null;
  if (state === 'error') return <Badge tone="error">Could not save — try again</Badge>;
  if (state === 'saving') return <Badge tone="neutral">Saving…</Badge>;
  return (
    <Badge tone="success">
      <CheckCircle2 className="h-3.5 w-3.5" /> {demo ? 'Updated for this session' : 'Saved'}
    </Badge>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-navy-100 pb-2 last:border-0">
      <span className="text-navy-500">{label}</span>
      <span className="truncate font-medium text-navy-800">{value}</span>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-brand-600' : 'bg-navy-200'}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

function UzbekCard() {
  const [prefs, setPrefs] = usePrefs();
  return (
    <Card>
      <div className="flex items-center gap-2">
        <Languages className="h-4 w-4 text-brand-600" />
        <h2 className="section-title">Explanations in Uzbek</h2>
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="text-sm text-navy-500">
          The AI also explains your mistakes in Uzbek — very helpful for A1–B1 learners.
          <span className="mt-1 block text-xs text-navy-400">Masalan: «Bu yerda <i>went</i> bo&apos;lishi kerak, chunki o&apos;tgan zamon…»</span>
        </p>
        <Toggle on={prefs.explainUz} onChange={(v) => setPrefs({ explainUz: v })} label="Explanations in Uzbek" />
      </div>
      <div className="mt-4 flex items-center justify-between gap-4 border-t border-navy-100 pt-3">
        <p className="text-sm text-navy-500">Speaking tutor reads its replies aloud</p>
        <Toggle on={prefs.voiceReplies} onChange={(v) => setPrefs({ voiceReplies: v })} label="Voice replies" />
      </div>
    </Card>
  );
}

function TelegramCard({ demo }: { demo: boolean }) {
  const [st, setSt] = useState<TelegramStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!demo) community.telegram().then(setSt).catch(() => setErr('Could not load Telegram status.'));
  }, [demo]);

  const connect = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await community.telegramLink();
      setSt(res);
      if (res.link) window.open(res.link, '_blank', 'noopener');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create the link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="flex items-center gap-2">
        <Send className="h-4 w-4 text-sky-500" />
        <h2 className="section-title">Telegram bot</h2>
      </div>
      <p className="mt-2 text-sm text-navy-500">
        Daily word, speaking questions you answer with voice messages (AI scores them), streak reminders and a weekly report.
      </p>
      {demo ? (
        <p className="mt-3 text-xs text-navy-400">Sign in to connect Telegram.</p>
      ) : !st ? (
        err ? <p className="mt-3 text-xs text-rose-600">{err}</p> : <div className="mt-3"><Spinner /></div>
      ) : !st.botConfigured ? (
        <div className="mt-3 rounded-xl bg-navy-50/60 p-3 text-xs text-navy-500">
          <Info className="mr-1 inline h-3.5 w-3.5" />
          The bot is not configured yet. The administrator adds <code className="rounded bg-surface px-1">TELEGRAM_BOT_TOKEN</code> and{' '}
          <code className="rounded bg-surface px-1">TELEGRAM_BOT_USERNAME</code> to <code className="rounded bg-surface px-1">backend/.env</code>.
        </div>
      ) : st.linked ? (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <span><CheckCircle2 className="mr-1 inline h-4 w-4" /> Connected{st.telegramName ? ` as ${st.telegramName}` : ''}</span>
            <a href={`https://t.me/${st.botUsername}`} target="_blank" rel="noreferrer" className="font-semibold hover:underline">Open bot</a>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-sm text-navy-600">
              {st.reminders ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Daily reminder
            </span>
            <Toggle
              on={Boolean(st.reminders)}
              label="Daily reminder"
              onChange={async (v) => {
                const r = await community.telegramSettings(v);
                setSt({ ...st, reminders: r.reminders });
              }}
            />
          </div>
          <Button
            variant="ghost"
            onClick={async () => {
              await community.telegramUnlink();
              setSt({ ...st, linked: false, telegramName: null, reminders: null });
            }}
          >
            Disconnect
          </Button>
        </div>
      ) : (
        <div className="mt-3">
          <Button onClick={() => void connect()} disabled={busy} className="bg-sky-500 hover:bg-sky-600">
            {busy ? <Spinner className="border-white/40 border-t-white" /> : <Send className="h-4 w-4" />} Connect Telegram
          </Button>
          {st.link && (
            <p className="mt-2 text-xs text-navy-500">
              If Telegram did not open, <a href={st.link} target="_blank" rel="noreferrer" className="font-semibold text-sky-600 hover:underline">click here</a> and press <b>Start</b>.
            </p>
          )}
          {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}
        </div>
      )}
    </Card>
  );
}

/** The season itself always follows the calendar; learners may only calm its animations. */
function SeasonalEffectsToggle() {
  const { theme, effectsEnabled, setEffectsEnabled } = useSeason();
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-navy-100 p-3">
      <div className="min-w-0">
        <SeasonBadge />
        <p className="mt-1.5 text-xs text-navy-500">
          {theme.label} follows the date in Uzbekistan. Animated effects pause automatically during exams.
        </p>
        <SeasonPhotoCredit className="mt-1 text-navy-400" />
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={effectsEnabled}
        aria-label="Seasonal animations"
        onClick={() => setEffectsEnabled(!effectsEnabled)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${effectsEnabled ? 'bg-brand-600' : 'bg-navy-200'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${effectsEnabled ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}
