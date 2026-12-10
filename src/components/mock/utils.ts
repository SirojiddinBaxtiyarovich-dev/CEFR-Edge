import { useCallback, useEffect, useRef, useState } from 'react';

export const SKILL_LABEL: Record<string, string> = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return h ? `${h}:${mmss}` : mmss;
}

/** Milliseconds left until `expiresAt` (server time), ticking once a second. */
export function useCountdown(expiresAt: string): number {
  const deadline = new Date(expiresAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return deadline - now;
}

/** Draft answers kept in sessionStorage so a reload does not lose work. */
export function useDraft<T>(key: string, initial: T): [T, (updater: (prev: T) => T) => void, () => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const valueRef = useRef(value);
  const update = useCallback(
    (updater: (prev: T) => T) => {
      setValue((prev) => {
        const next = updater(prev);
        valueRef.current = next;
        try {
          sessionStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* storage unavailable: the draft lives in memory only */
        }
        return next;
      });
    },
    [key],
  );
  const clear = useCallback(() => {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }, [key]);
  return [value, update, clear];
}
