import { useCallback, useEffect, useRef, useState } from 'react';

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
};

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: { length: number; [i: number]: { 0: { transcript: string }; isFinal: boolean } };
}

type SpeechRecognitionCtor = new () => RecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Browser speech-to-text.
 * `continuous: true` keeps listening through pauses (Chrome still ends a session
 * after a while, so it restarts automatically until stop() is called) — used for
 * long exam answers. The default stops after the first pause, as the chat expects.
 */
export function useSpeechRecognition(lang = 'en-US', { continuous = false }: { continuous?: boolean } = {}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<RecognitionLike | null>(null);
  const finalRef = useRef<string>('');
  const wantRef = useRef(false);

  useEffect(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setSupported(false);
      return;
    }
    setSupported(true);
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        if (r.isFinal) finalRef.current += (finalRef.current ? ' ' : '') + r[0].transcript.trim();
        else interim += r[0].transcript;
      }
      setTranscript((finalRef.current + ' ' + interim).trim());
    };
    rec.onerror = (event) => {
      const code = (event as { error?: string })?.error;
      // A pause with no speech is normal in continuous mode: just keep going
      if (continuous && wantRef.current && (code === 'no-speech' || code === 'aborted')) return;
      wantRef.current = false;
      setError('Microphone error. Check permissions and try again.');
      setListening(false);
    };
    rec.onend = () => {
      if (continuous && wantRef.current) {
        try {
          rec.start();
          return;
        } catch {
          /* fall through */
        }
      }
      wantRef.current = false;
      setListening(false);
    };
    recognitionRef.current = rec;
    return () => {
      wantRef.current = false;
      try {
        rec.stop();
      } catch {
        /* noop */
      }
    };
  }, [lang, continuous]);

  const start = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) return;
    finalRef.current = '';
    setTranscript('');
    setError(null);
    try {
      wantRef.current = true;
      rec.start();
      setListening(true);
    } catch {
      wantRef.current = false;
      setError('Could not start microphone. Try again.');
      setListening(false);
    }
  }, []);

  const stop = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) return;
    wantRef.current = false;
    try {
      rec.stop();
    } catch {
      /* noop */
    }
    setListening(false);
  }, []);

  const reset = useCallback(() => {
    finalRef.current = '';
    setTranscript('');
    setError(null);
  }, []);

  return { supported, listening, transcript, error, start, stop, reset };
}
