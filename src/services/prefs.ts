import { useEffect, useState } from 'react';

// Small persisted learner preferences (per browser)
const KEY = 'cefr-edge-prefs';
const EVENT = 'cefr-edge:prefs';

export interface Prefs {
  /** Ask the AI to explain mistakes in Uzbek too */
  explainUz: boolean;
  /** Speaking tutor reads replies aloud */
  voiceReplies: boolean;
}

const DEFAULTS: Prefs = { explainUz: true, voiceReplies: true };

export function getPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
}

export function setPrefs(changes: Partial<Prefs>) {
  const next = { ...getPrefs(), ...changes };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function usePrefs(): [Prefs, (c: Partial<Prefs>) => void] {
  const [prefs, set] = useState(getPrefs);
  useEffect(() => {
    const on = () => set(getPrefs());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return [prefs, setPrefs];
}
