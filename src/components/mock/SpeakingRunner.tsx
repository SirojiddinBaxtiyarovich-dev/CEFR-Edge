import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Mic, RotateCcw, Square } from 'lucide-react';
import { Badge, Button, Card, ProgressBar, Spinner } from '@/components/ui';
import { ApiError } from '@/services/api';
import { levels as levelsApi, isPending, type SkillResult, type SpeakingContent, type StartedSkill } from '@/services/levels';
import { ConfirmDialog, ErrorBox, TimerBadge } from './shared';
import { formatClock, useCountdown } from './utils';

interface Take {
  blob: Blob;
  url: string;
  seconds: number;
}

const MAX_SECONDS = 180;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

export function SpeakingRunner({
  started,
  onFinished,
  onPending,
  onLeave,
}: {
  started: StartedSkill<SpeakingContent>;
  onFinished: (r: SkillResult) => void;
  onPending: (r: SkillResult, message: string) => void;
  onLeave: () => void;
}) {
  const { result, content } = started;
  const [index, setIndex] = useState(0);
  const [takes, setTakes] = useState<Record<string, Take>>({});
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const submittedRef = useRef(false);
  const takesRef = useRef(takes);
  takesRef.current = takes;
  const remaining = useCountdown(result.expiresAt);
  const task = content.tasks[index];
  const take = takes[task.id];
  const recordedCount = Object.keys(takes).length;
  const supported = typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
  }, []);

  // Release the microphone and recordings when leaving the page
  useEffect(
    () => () => {
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      Object.values(takesRef.current).forEach((t) => URL.revokeObjectURL(t.url));
    },
    [],
  );

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  useEffect(() => {
    if (recording && elapsed >= MAX_SECONDS) stopRecording();
  }, [elapsed, recording, stopRecording]);

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: BlobPart[] = [];
      const taskId = task.id;
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
        setRecording(false);
        setTakes((prev) => {
          if (prev[taskId]) URL.revokeObjectURL(prev[taskId].url);
          return { ...prev, [taskId]: { blob, url: URL.createObjectURL(blob), seconds: 0 } };
        });
      };
      recorderRef.current = rec;
      setElapsed(0);
      rec.start();
      setRecording(true);
    } catch {
      setError('The microphone is not available. Allow microphone access in your browser to take the Speaking paper.');
    }
  };

  const go = (delta: number) => {
    if (recording) stopRecording();
    setIndex((i) => Math.min(content.tasks.length - 1, Math.max(0, i + delta)));
  };

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError(null);
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
      await new Promise((resolve) => window.setTimeout(resolve, 500)); // let the last take finish saving
    }
    try {
      const form = new FormData();
      for (const [id, t] of Object.entries(takesRef.current)) {
        const ext = t.blob.type.includes('ogg') ? 'ogg' : t.blob.type.includes('mp4') ? 'm4a' : 'webm';
        form.append(`audio_${id}`, t.blob, `${id}.${ext}`);
      }
      const res = await levelsApi.submitRecordings(form);
      if (isPending(res)) onPending(res.result, res.error);
      else onFinished(res);
    } catch (e) {
      submittedRef.current = false;
      setSubmitting(false);
      setConfirming(false);
      if (e instanceof ApiError && (e.status === 410 || e.status === 409)) {
        setError(e.message);
        window.setTimeout(onLeave, 2500);
      } else {
        setError(e instanceof ApiError ? e.message : 'Could not upload your recordings. Check your connection and try again.');
      }
    }
  }, [onFinished, onLeave, onPending]);

  useEffect(() => {
    if (remaining <= 0) void submit();
  }, [remaining, submit]);

  if (submitting) {
    return (
      <Card className="flex flex-col items-center gap-4 py-16 text-center">
        <Spinner className="h-8 w-8" />
        <p className="text-lg font-bold text-navy-800">The AI examiner is listening to your answers…</p>
        <p className="max-w-sm text-sm text-navy-500">Your recordings are uploaded and marked against the CEFR criteria. This can take a few minutes. Please do not close this page.</p>
      </Card>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">Speaking · Level {result.level} ({result.levelCefr})</p>
          <p className="text-sm text-navy-500">Pass mark {result.passMark}/{result.maxScore} · {recordedCount}/{content.tasks.length} recorded</p>
        </div>
        <TimerBadge remaining={remaining} />
      </div>
      <ProgressBar value={(recordedCount / content.tasks.length) * 100} />
      {error && <div className="mt-4"><ErrorBox>{error}</ErrorBox></div>}
      {!supported && <div className="mt-4"><ErrorBox>This browser cannot record audio. Use a recent Chrome, Edge, Firefox or Safari.</ErrorBox></div>}

      <Card className="mt-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-navy-400">{task.title}</span>
          <Badge tone="neutral">Suggested {task.seconds >= 60 ? `${task.seconds / 60} min` : `${task.seconds} s`}</Badge>
        </div>
        <h2 className="mt-3 text-lg font-semibold leading-snug text-navy-800">{task.prompt}</h2>
        {task.imageUrls.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {task.imageUrls.map((u, i) => (
              <img key={u} src={levelsApi.assetUrl(u)} alt={`Picture ${i + 1}`} className="h-48 w-full rounded-xl border border-navy-100 object-cover" />
            ))}
          </div>
        )}
        {task.bullets && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-navy-700">{task.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
        )}
        {task.ideas && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {Object.entries(task.ideas).map(([side, items]) => (
              <div key={side} className="rounded-xl border border-navy-100 bg-navy-50/50 p-3">
                <p className="mb-1 text-xs font-bold uppercase tracking-wider text-navy-500">{side}</p>
                <ul className="list-disc space-y-1 pl-4 text-sm text-navy-700">{items.map((b) => <li key={b}>{b}</li>)}</ul>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-navy-100 p-4">
          {recording ? (
            <>
              <span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" /><span className="relative inline-flex h-3 w-3 rounded-full bg-rose-500" /></span>
              <span role="status" className="text-sm font-bold text-rose-700">Recording {formatClock(elapsed * 1000)}</span>
              <Button onClick={stopRecording}><Square className="h-4 w-4" /> Stop</Button>
            </>
          ) : (
            <>
              <Button onClick={() => void startRecording()} disabled={!supported}>
                {take ? <><RotateCcw className="h-4 w-4" /> Record again</> : <><Mic className="h-4 w-4" /> Start recording</>}
              </Button>
              {take && <audio controls src={take.url} aria-label="Your recording" className="h-10 max-w-full" />}
              {!take && <span className="text-xs text-navy-500">Speak clearly, in English. You can stop and listen back.</span>}
            </>
          )}
        </div>
      </Card>

      <div className="mt-4 flex items-center justify-between">
        <Button variant="ghost" onClick={() => go(-1)} disabled={index === 0}><ArrowLeft className="h-4 w-4" /> Previous</Button>
        <span className="text-xs font-semibold text-navy-400">{index + 1} / {content.tasks.length}</span>
        {index < content.tasks.length - 1 ? (
          <Button onClick={() => go(1)}>Next <ArrowRight className="h-4 w-4" /></Button>
        ) : (
          <Button onClick={() => { if (recording) stopRecording(); setConfirming(true); }}>Finish Speaking</Button>
        )}
      </div>

      {confirming && (
        <ConfirmDialog
          title="Submit your Speaking?"
          confirmLabel="Submit for marking"
          busy={submitting}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void submit()}
          body={
            <>
              {recordedCount < content.tasks.length ? `${content.tasks.length - recordedCount} question${content.tasks.length - recordedCount === 1 ? ' has' : 's have'} no recording and will score zero.` : 'You recorded every answer.'}{' '}
              You cannot change your answers after submitting.
            </>
          }
        />
      )}
    </div>
  );
}
