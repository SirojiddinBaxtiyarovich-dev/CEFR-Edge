import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { currentSeason, devPreviewSeason, type Season } from './season';
import { SEASON_THEMES, buildSeasonCss, type SeasonTheme } from './themes';

interface SeasonContextValue {
  season: Season;
  theme: SeasonTheme;
  /** True while a timed exam is running: decorations stay still */
  examActive: boolean;
  /** The learner's own switch for animated effects (not the season itself) */
  effectsEnabled: boolean;
  setEffectsEnabled: (on: boolean) => void;
  /** Animated effects may play right now */
  motion: boolean;
  /** Register a running exam; returns a release function */
  lockForExam: () => () => void;
}

const EFFECTS_KEY = 'cefr-edge-season-effects';
const STYLE_ID = 'cefr-edge-season-vars';
const RECHECK_MS = 15 * 60_000;

function resolveSeason(): Season {
  return devPreviewSeason() ?? currentSeason();
}

function applySeason(season: Season) {
  const root = document.documentElement;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = buildSeasonCss();
    document.head.appendChild(style);
  }
  if (root.dataset.season !== season) root.dataset.season = season;
}

function readEffects(): boolean {
  try {
    return localStorage.getItem(EFFECTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

const SeasonContext = createContext<SeasonContextValue | null>(null);

export function SeasonProvider({ children }: { children: ReactNode }) {
  const [season, setSeason] = useState<Season>(() => {
    const s = resolveSeason();
    applySeason(s); // before first paint, so there is no flash of the base palette
    return s;
  });
  const [examLocks, setExamLocks] = useState(0);
  const [effectsEnabled, setEffectsState] = useState(readEffects);
  const reduced = useReducedMotion();

  // Follow the calendar: re-check periodically and whenever the tab comes back
  useEffect(() => {
    const check = () => setSeason(resolveSeason());
    const id = window.setInterval(check, RECHECK_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('theme-transition');
    applySeason(season);
    const t = window.setTimeout(() => root.classList.remove('theme-transition'), 300);
    return () => window.clearTimeout(t);
  }, [season]);

  const examActive = examLocks > 0;
  const motion = effectsEnabled && !reduced && !examActive;

  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-season-still', !motion);
    root.toggleAttribute('data-exam', examActive);
  }, [motion, examActive]);

  const setEffectsEnabled = useCallback((on: boolean) => {
    setEffectsState(on);
    try {
      localStorage.setItem(EFFECTS_KEY, on ? 'on' : 'off');
    } catch {
      /* storage unavailable */
    }
  }, []);

  const lockForExam = useCallback(() => {
    setExamLocks((n) => n + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      setExamLocks((n) => Math.max(0, n - 1));
    };
  }, []);

  const value = useMemo<SeasonContextValue>(
    () => ({ season, theme: SEASON_THEMES[season], examActive, effectsEnabled, setEffectsEnabled, motion, lockForExam }),
    [season, examActive, effectsEnabled, setEffectsEnabled, motion, lockForExam],
  );

  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSeason(): SeasonContextValue {
  const ctx = useContext(SeasonContext);
  if (!ctx) throw new Error('useSeason must be used within SeasonProvider');
  return ctx;
}

/** Call in an exam screen: seasonal motion pauses while `active` is true. */
// eslint-disable-next-line react-refresh/only-export-components
export function useExamFocus(active: boolean) {
  const { lockForExam } = useSeason();
  useEffect(() => (active ? lockForExam() : undefined), [active, lockForExam]);
}
