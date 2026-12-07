// Browser text-to-speech for the AI's English replies (no API cost).

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === 'en-GB' && /female|google uk english female|serena|kate/i.test(v.name)) ??
    voices.find((v) => v.lang === 'en-GB') ??
    voices.find((v) => v.lang === 'en-US' && /google|samantha|female/i.test(v.name)) ??
    voices.find((v) => v.lang.startsWith('en')) ??
    null
  );
}

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

// Chrome loads voices asynchronously; touching the list early warms it up
if (ttsSupported) window.speechSynthesis.getVoices();

/** Speak English text; onEnd fires once when done (or after a safety timeout). */
export function speak(text: string, onEnd?: () => void, rate = 0.95) {
  if (!ttsSupported) {
    onEnd?.();
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickVoice();
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'en-GB';
  u.rate = rate;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onEnd?.();
  };
  u.onend = finish;
  u.onerror = finish;
  synth.speak(u);
  // Some browsers never fire onend: don't let the caller hang
  window.setTimeout(finish, Math.max(4000, (text.length * 90) / rate));
}

export function stopSpeaking() {
  if (ttsSupported) window.speechSynthesis.cancel();
}
