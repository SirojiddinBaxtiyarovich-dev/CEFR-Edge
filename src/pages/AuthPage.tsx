import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, PlayCircle } from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/Brand';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/api';
import type { CefrLevel } from '@/types';
import { SeasonBadge, SeasonPhotoCredit, SeasonalPanelPhoto } from '@/seasons';

export type AuthMode = 'login' | 'register';

interface AuthPageProps {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onSuccess: () => void;
  onBack: () => void;
  onDemo: () => void;
}

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

const PERKS = [
  'Unlimited conversations with the AI tutor',
  'Writing feedback with a CEFR estimate',
  'Your scores and history saved to your account',
];

export function AuthPage({ mode, onModeChange, onSuccess, onBack, onDemo }: AuthPageProps) {
  const { login, register } = useAuth();
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '', cefr_level: 'A2' as CefrLevel });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isLogin = mode === 'login';
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setFieldErrors((fe) => ({ ...fe, [key]: '' }));
  };

  const switchMode = (next: AuthMode) => {
    setError(null);
    setFieldErrors({});
    onModeChange(next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      if (isLogin) await login(form.username, form.password);
      else await register(form);
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fieldErrors();
        const known = ['name', 'username', 'email', 'password', 'cefr_level'];
        if (!isLogin && Object.keys(fields).some((k) => known.includes(k))) setFieldErrors(fields);
        else setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="season-root grid min-h-screen bg-canvas lg:grid-cols-[1fr_1.1fr]">
      {/* ---------- Brand panel ---------- */}
      <aside className="season-panel relative hidden overflow-hidden bg-gradient-to-br from-[#1d7bff] via-[#0b3fb8] to-[#050b24] p-12 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <SeasonalPanelPhoto />
        <div className="season-panel-shade" />

        <button onClick={onBack} className="relative flex w-fit items-center gap-2 text-sm font-medium text-white/80 transition hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to home
        </button>

        <div className="relative mt-auto max-w-md">
          <SeasonBadge className="mb-5" />
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">Every conversation makes you more fluent.</h2>
          <ul className="mt-8 space-y-3">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-white/90">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#f1c95f]" /> {p}
              </li>
            ))}
          </ul>

          <div className="mt-12 rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur">
            <p className="text-xs font-bold uppercase tracking-wide text-white/60">Feedback example</p>
            <p className="mt-2 text-sm text-white/90">“I like play football with my friends.”</p>
            <p className="mt-2 text-sm">
              <span className="text-white/60 line-through">like play</span> → <span className="font-semibold text-[#f1c95f]">like playing</span>
              <span className="text-white/70"> — use -ing after “like”.</span>
            </p>
          </div>
          <SeasonPhotoCredit slot="panel" className="mt-6 text-white/55" />
        </div>
      </aside>

      {/* ---------- Form ---------- */}
      <main className="flex flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="lg:hidden" aria-label="Back to home">
            <Logo subtitle={false} />
          </button>
          <span className="hidden lg:block" />
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-6 animate-fade-in">
          <div className="hidden lg:block">
            <Logo subtitle={false} />
          </div>
          <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-navy-900">{isLogin ? 'Welcome back' : 'Create your account'}</h1>
          <p className="mt-2 text-sm text-navy-500">
            {isLogin ? 'Sign in to continue your practice.' : 'Free forever. Takes less than a minute.'}
          </p>

          <div role="tablist" className="mt-8 grid grid-cols-2 gap-1 rounded-xl bg-navy-50 p-1">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={`rounded-lg py-2 text-sm font-semibold transition ${mode === m ? 'bg-surface text-navy-900 shadow-soft' : 'text-navy-500 hover:text-navy-800'}`}
              >
                {m === 'login' ? 'Sign in' : 'Sign up'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {!isLogin && (
              <Field label="Full name" error={fieldErrors.name}>
                <input className="input" value={form.name} onChange={set('name')} autoComplete="name" placeholder="Aziza Karimova" />
              </Field>
            )}

            <Field label={isLogin ? 'Username or email' : 'Username'} error={fieldErrors.username}>
              <input
                className="input"
                value={form.username}
                onChange={set('username')}
                autoComplete="username"
                placeholder={isLogin ? 'you@example.com' : 'aziza'}
                required
                autoFocus
              />
            </Field>

            {!isLogin && (
              <Field label="Email" error={fieldErrors.email}>
                <input className="input" type="email" value={form.email} onChange={set('email')} autoComplete="email" placeholder="you@example.com" required />
              </Field>
            )}

            <Field label="Password" error={fieldErrors.password} hint={isLogin ? undefined : 'At least 8 characters, not too common.'}>
              <div className="relative">
                <input
                  className="input pr-11"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={set('password')}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-navy-400 transition hover:text-navy-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            {!isLogin && (
              <Field label="Your current English level" error={fieldErrors.cefr_level}>
                <div className="grid grid-cols-6 gap-1.5">
                  {LEVELS.map((l) => (
                    <button
                      type="button"
                      key={l}
                      onClick={() => setForm((f) => ({ ...f, cefr_level: l }))}
                      className={`rounded-lg border py-2 text-xs font-bold transition ${
                        form.cefr_level === l ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-navy-100 text-navy-500 hover:bg-navy-50'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </Field>
            )}

            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting || !form.username || !form.password} className="btn-primary w-full py-3 text-base">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isLogin ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3 text-xs text-navy-400">
            <span className="h-px flex-1 bg-navy-100" /> or <span className="h-px flex-1 bg-navy-100" />
          </div>
          <button onClick={onDemo} className="btn-ghost w-full py-3">
            <PlayCircle className="h-4 w-4" /> Continue with the demo
          </button>

          <p className="mt-8 text-center text-sm text-navy-500">
            {isLogin ? 'New to CEFR Edge? ' : 'Already have an account? '}
            <button onClick={() => switchMode(isLogin ? 'register' : 'login')} className="font-semibold text-brand-600 hover:underline">
              {isLogin ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </div>
      </main>
    </div>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-navy-700">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs text-rose-600">{error}</span> : hint && <span className="mt-1.5 block text-xs text-navy-400">{hint}</span>}
    </label>
  );
}
