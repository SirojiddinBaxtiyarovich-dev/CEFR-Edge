import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, BookOpen, Dumbbell, Languages, Send, Sparkles, X } from 'lucide-react';
import { useAIStatus } from '@/hooks/useAIStatus';
import type { CefrLevel } from '@/types';
import { askTutor, type TutorExercise, type TutorMode, type TutorTurn } from '../tutor';
import type { Lesson } from '../types';

/** **bold** and "- " bullet lines, rendered as React nodes (no HTML injection). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i} className="font-semibold text-navy-900">{part.slice(2, -2)}</strong> : part,
  );
}

export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={blocks.length} className="my-1.5 list-disc space-y-1 pl-5">
          {bullets.map((b, i) => <li key={i}>{inline(b)}</li>)}
        </ul>,
      );
      bullets = [];
    }
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (bullet && !/^\d/.test(line)) bullets.push(bullet[1]);
    else {
      flush();
      if (line) blocks.push(<p key={blocks.length} className="my-1.5">{inline(line.replace(/^#+\s*/, ''))}</p>);
    }
  }
  flush();
  return <div className="text-sm leading-relaxed">{blocks}</div>;
}

export interface TutorRequest {
  mode: TutorMode;
  label: string;
  question?: string;
  exercise?: TutorExercise;
  /** Changes every time, so the same request can be sent twice */
  nonce: number;
}

interface Turn extends TutorTurn {
  error?: boolean;
}

const QUICK: { mode: TutorMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { mode: 'simpler', label: "Soddaroq tushuntiring (o'zbekcha)", icon: Languages },
  { mode: 'examples', label: "Ko'proq misollar", icon: BookOpen },
  { mode: 'practice', label: 'Shu mavzuda mashq bering', icon: Dumbbell },
];

export function TutorPanel({
  lesson,
  level,
  open,
  onClose,
  request,
}: {
  lesson: Lesson;
  level: CefrLevel;
  open: boolean;
  onClose: () => void;
  request: TutorRequest | null;
}) {
  // `shown`: in the layout at all; `slid`: moved on screen. Closed, the drawer is
  // display:none once its slide-out has finished, so it never sits off-screen.
  const [shown, setShown] = useState(open);
  const [slid, setSlid] = useState(open);
  useEffect(() => {
    if (open) {
      setShown(true);
      let inner = 0;
      const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setSlid(true)); });
      return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner); };
    }
    setSlid(false);
    const t = window.setTimeout(() => setShown(false), 300);
    return () => window.clearTimeout(t);
  }, [open]);
  const status = useAIStatus();
  const checking = status === null;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const handled = useRef<number | null>(null);
  const available = Boolean(status?.configured);

  const send = async (mode: TutorMode, label: string, question?: string, exercise?: TutorExercise) => {
    if (busy) return;
    const history = turns.filter((t) => !t.error).map(({ role, content }) => ({ role, content }));
    setTurns((t) => [...t, { role: 'user', content: label }]);
    setBusy(true);
    try {
      const reply = await askTutor({ mode, lesson, level, question, history, exercise });
      setTurns((t) => [...t, { role: 'assistant', content: reply }]);
    } catch (e) {
      setTurns((t) => [...t, { role: 'assistant', content: e instanceof Error ? e.message : 'The AI tutor could not answer.', error: true }]);
    } finally {
      setBusy(false);
    }
  };

  // Requests coming from the lesson ("Ask the AI tutor why")
  useEffect(() => {
    if (!request || handled.current === request.nonce || !available || checking) return;
    handled.current = request.nonce;
    void send(request.mode, request.label, request.question, request.exercise);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, available, checking]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const ask = () => {
    const q = input.trim();
    if (!q) return;
    setInput('');
    void send('ask', q, q);
  };

  // Rendered into <body>: a page transition's transform on an ancestor would otherwise
  // make the off-screen drawer widen the page while the animation runs
  return createPortal(
    <>
      <div onClick={onClose} className={`fixed inset-0 z-40 bg-navy-900/30 backdrop-blur-[2px] transition-opacity ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      <aside
        role="dialog"
        aria-label="AI grammar tutor"
        aria-hidden={!open}
        className={`fixed inset-y-0 right-0 z-50 w-full max-w-md flex-col border-l border-navy-100 bg-surface shadow-2xl transition-transform duration-300 ${shown ? 'flex' : 'hidden'} ${slid ? 'translate-x-0' : 'pointer-events-none translate-x-full'}`}
      >
        <div className="flex items-center gap-3 border-b border-navy-100 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-navy-800">AI Grammar Tutor</p>
            <p className="truncate text-xs text-navy-500">{lesson.meta.title} · explains at {level} level</p>
          </div>
          <button onClick={onClose} aria-label="Close tutor" className="rounded-lg p-1.5 text-navy-400 hover:bg-navy-50">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {!checking && !available && (
            <div className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                The AI tutor is not available right now (the backend is offline or has no AI key). The lesson, its explanations and every
                exercise's feedback still work without it.
              </p>
            </div>
          )}

          {turns.length === 0 && available && (
            <div className="rounded-xl bg-brand-50/70 p-4 text-sm text-brand-900">
              <p className="font-semibold">Salom! Men shu dars bo'yicha yordamchingizman.</p>
              <p className="mt-1 text-brand-800/80">
                Ask anything about <span className="font-semibold">{lesson.meta.title}</span>, in English or in Uzbek. Or pick a quick action below.
              </p>
            </div>
          )}

          {turns.map((t, i) =>
            t.role === 'user' ? (
              <div key={i} className="ml-8 rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2.5 text-sm text-white">{t.content}</div>
            ) : (
              <div key={i} className={`mr-4 rounded-2xl rounded-bl-md px-3.5 py-2.5 text-navy-700 ${t.error ? 'border border-rose-200 bg-rose-50 text-rose-800' : 'bg-navy-50'}`}>
                {t.error ? <p className="text-sm">{t.content}</p> : <RichText text={t.content} />}
              </div>
            ),
          )}
          {busy && (
            <div className="mr-4 flex w-20 items-center justify-center gap-1 rounded-2xl rounded-bl-md bg-navy-50 py-3.5" aria-label="Thinking">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-navy-400" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-navy-100 p-4">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {QUICK.map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                disabled={!available || busy}
                onClick={() => void send(mode, label)}
                className="inline-flex items-center gap-1.5 rounded-full border border-navy-100 px-2.5 py-1 text-xs font-medium text-navy-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40"
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={1000}
              disabled={!available}
              placeholder={available ? 'Savolingizni yozing…' : 'AI tutor is offline'}
              className="input !py-2"
              aria-label="Ask the tutor"
            />
            <button type="submit" disabled={!available || busy || !input.trim()} className="btn-primary !px-3.5 !py-2" aria-label="Send">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </aside>
    </>,
    document.body,
  );
}
