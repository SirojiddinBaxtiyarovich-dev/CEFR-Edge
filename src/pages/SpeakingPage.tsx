import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Mic, MicOff, PhoneCall, PhoneOff, Send, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { CefrLevel, ChatMessage, ConversationContext } from '@/types';
import { Badge, Button, Card, DemoBanner, PageHeader, Spinner, UzExplain } from '@/components/ui';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { getSpeakingResponse } from '@/services/aiService';
import { useAIStatus } from '@/hooks/useAIStatus';
import { useAuth } from '@/context/AuthContext';
import { usePrefs } from '@/services/prefs';
import { speak, stopSpeaking, ttsSupported } from '@/services/tts';

// Who the AI plays. The id is sent to the backend, which owns the actual role prompt.
const PERSONAS = [
  { id: 'tutor', emoji: '🧑‍🏫', label: 'Friendly tutor', topic: 'Daily routine', greeting: "Hi! I'm your AI speaking tutor. Tell me a little about your day — for example, what time do you usually wake up?" },
  { id: 'friend', emoji: '🗽', label: 'New friend from the USA', topic: 'Hobbies and plans', greeting: "Hey there! I'm Jake from New York. Nice to meet you! So, what do you like to do on weekends?" },
  { id: 'cafe', emoji: '☕', label: 'Barista in London', topic: 'Ordering in a cafe', greeting: 'Good morning! Welcome to Café Nero. What can I get for you today?' },
  { id: 'airport', emoji: '🛂', label: 'Airport passport control', topic: 'Travel', greeting: 'Good afternoon. Passport, please. What is the purpose of your visit to the UK?' },
  { id: 'interview', emoji: '💼', label: 'Job interview (HR)', topic: 'Job interview', greeting: 'Thank you for coming in today. To start, could you tell me a little about yourself?' },
  { id: 'doctor', emoji: '🩺', label: 'At the doctor', topic: 'Health', greeting: "Hello, please have a seat. So, what seems to be the problem today?" },
  { id: 'ielts', emoji: '🎓', label: 'IELTS examiner', topic: 'IELTS speaking practice', greeting: "Good morning. My name is Sarah. Can you tell me your full name, please? And where are you from?" },
] as const;

type PersonaId = (typeof PERSONAS)[number]['id'];

function greetingFor(id: PersonaId): ChatMessage {
  const p = PERSONAS.find((x) => x.id === id)!;
  return { id: `greet-${id}-${Date.now()}`, role: 'assistant', content: p.greeting, createdAt: Date.now() };
}

export function SpeakingPage() {
  const { user } = useAuth();
  const aiStatus = useAIStatus();
  const [prefs, setPrefs] = usePrefs();
  const [persona, setPersona] = useState<PersonaId>('tutor');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [greetingFor('tutor')]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sr = useSpeechRecognition('en-US');
  const liveRef = useRef(false);
  const awaitingRef = useRef(false);
  liveRef.current = live;

  const current = PERSONAS.find((p) => p.id === persona)!;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => () => stopSpeaking(), []);

  const listenForAnswer = useCallback(() => {
    if (!liveRef.current || !sr.supported) return;
    awaitingRef.current = true;
    sr.start();
  }, [sr]);

  const say = useCallback(
    (msg: ChatMessage, thenListen: boolean) => {
      setSpeakingId(msg.id);
      speak(msg.content, () => {
        setSpeakingId(null);
        if (thenListen) listenForAnswer();
      });
    },
    [listenForAnswer],
  );

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: trimmed, createdAt: Date.now() };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);

    const context: ConversationContext = {
      topic: current.topic,
      level: (user?.cefrLevel ?? 'B1') as CefrLevel,
      persona,
      explainUz: prefs.explainUz,
    };
    const history = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    try {
      const res = await getSpeakingResponse(trimmed, context, history);
      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        feedback: res.feedback,
        createdAt: Date.now(),
        isDemo: res.isDemo,
      };
      setMessages((m) => [...m, aiMsg]);
      if (liveRef.current || prefs.voiceReplies) say(aiMsg, liveRef.current);
    } catch {
      setError('Something went wrong reaching the tutor. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Live mode: when the learner stops talking, send what they said automatically
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (sr.listening || !awaitingRef.current) return;
    awaitingRef.current = false;
    if (sr.transcript.trim()) void sendRef.current(sr.transcript);
  }, [sr.listening, sr.transcript]);

  // Typing mode: the recognized text goes into the box for checking before sending
  useEffect(() => {
    if (!live && !sr.listening && sr.transcript) {
      setInput((prev) => (prev ? prev : sr.transcript));
    }
  }, [live, sr.listening, sr.transcript]);

  const changePersona = (id: PersonaId) => {
    stopSpeaking();
    sr.stop();
    awaitingRef.current = false;
    setPersona(id);
    const g = greetingFor(id);
    setMessages([g]);
    setInput('');
    if (live) say(g, true);
  };

  const toggleLive = () => {
    if (live) {
      setLive(false);
      awaitingRef.current = false;
      stopSpeaking();
      sr.stop();
      return;
    }
    setLive(true);
    liveRef.current = true;
    const last = [...messages].reverse().find((m) => m.role === 'assistant');
    if (last) say(last, true);
    else listenForAnswer();
  };

  const handleMicToggle = () => {
    if (!sr.supported) return;
    if (sr.listening) {
      sr.stop();
      if (!live && sr.transcript) setInput(sr.transcript);
    } else {
      stopSpeaking();
      if (live) awaitingRef.current = true;
      sr.start();
    }
  };

  const status = loading
    ? 'thinking'
    : speakingId
      ? 'speaking'
      : sr.listening
        ? 'listening'
        : 'idle';

  return (
    <div>
      <PageHeader title="AI Speaking Tutor" subtitle="Talk with an AI partner by voice or text, and get instant feedback." icon={Sparkles} />
      {aiStatus && !aiStatus.configured && <DemoBanner />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card className="flex h-[640px] flex-col p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl" aria-hidden>{current.emoji}</span>
                <div>
                  <p className="text-sm font-semibold text-navy-800">{current.label}</p>
                  <p className="text-[11px] text-navy-400">
                    {status === 'thinking' && 'Thinking…'}
                    {status === 'speaking' && 'Speaking…'}
                    {status === 'listening' && 'Listening to you…'}
                    {status === 'idle' && (live ? 'Live voice call' : current.topic)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="brand"><Sparkles className="h-3 w-3" /> {user?.cefrLevel}</Badge>
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => setPrefs({ voiceReplies: !prefs.voiceReplies })}
                    title={prefs.voiceReplies ? 'Voice replies on' : 'Voice replies off'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-navy-100 text-navy-500 hover:bg-navy-50"
                  >
                    {prefs.voiceReplies ? <Volume2 className="h-4 w-4 text-brand-600" /> : <VolumeX className="h-4 w-4" />}
                  </button>
                )}
                {sr.supported && ttsSupported && (
                  <button
                    type="button"
                    onClick={toggleLive}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      live ? 'bg-rose-500 text-white hover:bg-rose-600' : 'bg-emerald-500 text-white hover:bg-emerald-600'
                    }`}
                  >
                    {live ? <PhoneOff className="h-3.5 w-3.5" /> : <PhoneCall className="h-3.5 w-3.5" />}
                    {live ? 'End call' : 'Voice call'}
                  </button>
                )}
              </div>
            </div>

            {live && (
              <div className="flex items-center justify-center gap-3 border-b border-navy-100 bg-gradient-to-r from-brand-50 via-surface to-brand-50 py-4">
                <VoiceOrb state={status} />
              </div>
            )}

            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-5">
              {messages.map((m) => (
                <MessageBubble
                  key={m.id}
                  message={m}
                  playing={speakingId === m.id}
                  onListen={() => (speakingId === m.id ? (stopSpeaking(), setSpeakingId(null)) : say(m, false))}
                  showUz={prefs.explainUz}
                />
              ))}
              {loading && (
                <div className="flex items-center gap-2 text-sm text-navy-500">
                  <Spinner /> {current.label} is thinking…
                </div>
              )}
            </div>

            {error && <p className="px-4 pb-2 text-xs text-rose-600">{error}</p>}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(input);
              }}
              className="border-t border-navy-100 p-3"
            >
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={handleMicToggle}
                  disabled={!sr.supported}
                  title={sr.supported ? 'Speak' : 'Speech recognition not supported in this browser'}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
                    sr.listening ? 'bg-rose-500 text-white animate-pulse-soft' : sr.supported ? 'bg-brand-50 text-brand-600 hover:bg-brand-100' : 'bg-navy-50 text-navy-300'
                  }`}
                >
                  {sr.listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </button>
                <textarea
                  value={sr.listening && live ? sr.transcript : input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send(input);
                    }
                  }}
                  placeholder={sr.listening ? 'Listening… speak now' : live ? 'Voice call is on — just talk' : 'Type your message, or use the microphone'}
                  rows={1}
                  className="input max-h-32 resize-none py-2.5"
                />
                <Button type="submit" disabled={!input.trim() || loading} className="h-11 px-4">
                  <Send className="h-4 w-4" />
                </Button>
              </div>
              {!sr.supported && (
                <p className="mt-2 text-[11px] text-navy-400">
                  Microphone speech recognition isn't available in this browser. You can still type to chat. (Best in Chrome.)
                </p>
              )}
              {sr.error && <p className="mt-2 text-[11px] text-rose-500">{sr.error}</p>}
            </form>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <h2 className="section-title">Choose your partner</h2>
            <p className="mt-1 text-xs text-navy-500">Role-play real situations. Changing the partner starts a new chat.</p>
            <div className="mt-3 grid grid-cols-1 gap-2">
              {PERSONAS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => changePersona(p.id)}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition ${
                    p.id === persona ? 'border-brand-300 bg-brand-50 font-semibold text-brand-800' : 'border-navy-100 text-navy-600 hover:bg-navy-50'
                  }`}
                >
                  <span className="text-lg" aria-hidden>{p.emoji}</span>
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </Card>
          <Card>
            <h2 className="section-title">Tips</h2>
            <ul className="mt-3 space-y-2 text-sm text-navy-600">
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Press <b>Voice call</b> to talk hands-free, like a phone call.</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Use full sentences and linking words: because, so, however.</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Ask your partner questions too.</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

function VoiceOrb({ state }: { state: 'thinking' | 'speaking' | 'listening' | 'idle' }) {
  const color =
    state === 'listening' ? 'from-rose-400 to-rose-600' : state === 'speaking' ? 'from-brand-400 to-brand-700' : 'from-navy-300 to-navy-500';
  const label = state === 'listening' ? 'Your turn — speak' : state === 'speaking' ? 'Partner is speaking' : state === 'thinking' ? 'Thinking…' : 'Tap the mic to speak';
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-12 w-12 items-center justify-center">
        {(state === 'listening' || state === 'speaking') && (
          <span className={`absolute inset-0 animate-ping rounded-full bg-gradient-to-br opacity-40 ${color}`} />
        )}
        <span className={`relative h-10 w-10 rounded-full bg-gradient-to-br shadow-lg ${color} ${state === 'thinking' ? 'animate-pulse' : ''}`} />
      </div>
      <span className="text-sm font-semibold text-navy-700">{label}</span>
    </div>
  );
}

function MessageBubble({
  message,
  playing,
  onListen,
  showUz,
}: {
  message: ChatMessage;
  playing: boolean;
  onListen: () => void;
  showUz: boolean;
}) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex animate-fade-in ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
        <div className="flex items-end gap-1.5">
          <div
            className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
              isUser ? 'bg-brand-600 text-white' : 'bg-navy-50 text-navy-800'
            }`}
          >
            {message.content}
          </div>
          {!isUser && ttsSupported && (
            <button
              type="button"
              onClick={onListen}
              title={playing ? 'Stop' : 'Listen'}
              className={`mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                playing ? 'bg-brand-600 text-white' : 'text-navy-400 hover:bg-navy-50 hover:text-brand-600'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {message.feedback && (
          <div className="mt-2 rounded-xl border border-navy-100 bg-surface p-3 text-xs">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold text-navy-700">Feedback on your message</span>
              {message.isDemo && <Badge tone="warning">Demo fallback</Badge>}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <FeedbackStat label="Score" value={`${message.feedback.scoreOutOf100}`} />
              <FeedbackStat label="Grammar" value={shortNote(message.feedback.grammar)} title={message.feedback.grammar} />
              <FeedbackStat label="Vocabulary" value={shortNote(message.feedback.vocabulary)} title={message.feedback.vocabulary} />
            </div>
            <p className="mt-2 text-navy-500"><Volume2 className="mr-1 inline h-3 w-3" />{message.feedback.fluency}</p>
            {showUz && <UzExplain text={message.feedback.explanationUz} className="mt-2 text-xs" />}
          </div>
        )}
      </div>
    </div>
  );
}

function FeedbackStat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title} className="rounded-lg bg-navy-50 px-2 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-navy-400">{label}</p>
      <p className="mt-0.5 text-xs font-semibold text-navy-700">{value}</p>
    </div>
  );
}

function shortNote(s: string): string {
  const t = s.split('.')[0];
  return t.length > 28 ? t.slice(0, 25) + '…' : t;
}
