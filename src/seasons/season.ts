// Season detection. The season always follows the real calendar in Uzbekistan
// (Asia/Tashkent), whatever timezone the learner's device is set to.

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export const SEASONS: Season[] = ['winter', 'spring', 'summer', 'autumn'];

export const SEASON_TIMEZONE = 'Asia/Tashkent';

const monthFormatter = new Intl.DateTimeFormat('en-US', { timeZone: SEASON_TIMEZONE, month: 'numeric' });

/** Calendar month (1–12) in Tashkent for the given instant. */
export function tashkentMonth(date: Date = new Date()): number {
  const m = Number(monthFormatter.format(date));
  // Intl always gives 1–12; fall back to UTC+5 arithmetic if a runtime misbehaves
  if (m >= 1 && m <= 12) return m;
  return new Date(date.getTime() + 5 * 3600_000).getUTCMonth() + 1;
}

/** Dec–Feb winter, Mar–May spring, Jun–Aug summer, Sep–Nov autumn. */
export function seasonForMonth(month: number): Season {
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

export function currentSeason(date: Date = new Date()): Season {
  return seasonForMonth(tashkentMonth(date));
}

export function isSeason(v: unknown): v is Season {
  return typeof v === 'string' && (SEASONS as string[]).includes(v);
}

const PREVIEW_KEY = 'cefr-edge-season-preview';

/**
 * Development-only preview: `?season=spring` in the URL (remembered for the tab
 * session; `?season=auto` clears it). Production builds always use the real date.
 */
export function devPreviewSeason(): Season | null {
  if (!import.meta.env.DEV) return null;
  try {
    const q = new URLSearchParams(window.location.search).get('season');
    if (q === 'auto') sessionStorage.removeItem(PREVIEW_KEY);
    else if (isSeason(q)) sessionStorage.setItem(PREVIEW_KEY, q);
    const stored = sessionStorage.getItem(PREVIEW_KEY);
    return isSeason(stored) ? stored : null;
  } catch {
    return null;
  }
}
