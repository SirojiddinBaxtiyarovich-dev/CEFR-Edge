// Every seasonal setting lives here. Pages never branch on the season: they use
// the existing Tailwind colours (brand-*, navy-*, canvas, surface), which are CSS
// variables, and this file re-points those variables for each season.

import type { Season } from './season';

/** Ten shades, 50 → 900, as "r g b" triples (Tailwind's <alpha-value> format). */
type Scale = [string, string, string, string, string, string, string, string, string, string];

interface ModeTokens {
  canvas: string;
  surface: string;
  brand: Scale;
  /** Optional neutral scale (text, borders). A season that sets it in one mode must set it in both. */
  navy?: Scale;
  /** Full-screen background layers painted behind the app */
  backdrop: string;
  /** Accent used for glows, button halos and decorations */
  glow: string;
  /** Tint of glass-card borders */
  frost: string;
  /** Opacity of glass surfaces (0–1) */
  glass: number;
  /** Particle colours for the canvas layer */
  particles: string[];
  /** Secondary living detail drawn alongside the particles */
  extra: ExtraKind;
  extraColors: string[];
}

/** stars: twinkling night sky · glints: ice/sun sparkles · fireflies · butterflies · motes: drifting golden dust */
export type ExtraKind = 'stars' | 'glints' | 'fireflies' | 'butterflies' | 'motes' | 'none';

export type ParticleKind = 'snow' | 'petals' | 'sunlight' | 'leaves';

export interface SeasonTheme {
  id: Season;
  label: string;
  /** Short line shown next to the season badge */
  tagline: string;
  particle: ParticleKind;
  /** Particles per 10 000 px² of screen at full density (capped in the engine) */
  density: number;
  /** Deep gradient for bold brand panels (same in light and dark) */
  panel: string;
  light: ModeTokens;
  dark: ModeTokens;
}

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

// ---------------------------------------------------------------------------
// Winter — icy blue, white, silver and cyan. The flagship edition.
// ---------------------------------------------------------------------------
const winter: SeasonTheme = {
  id: 'winter',
  label: 'Winter Edition',
  tagline: 'Fresh snow, clear mind',
  particle: 'snow',
  density: 0.7,
  panel: 'linear-gradient(150deg, rgb(56 189 248) 0%, rgb(3 105 161) 42%, rgb(8 30 58) 100%)',
  light: {
    canvas: '237 245 252',
    surface: '255 255 255',
    brand: ['240 249 255', '222 242 254', '186 228 253', '125 205 250', '56 178 240', '14 150 220', '3 110 178', '7 89 145', '12 74 115', '14 58 92'],
    backdrop: [
      'radial-gradient(1200px 520px at 12% -8%, rgb(186 230 253 / 0.75), transparent 62%)',
      'radial-gradient(900px 480px at 92% 4%, rgb(165 243 252 / 0.45), transparent 60%)',
      'radial-gradient(1000px 600px at 50% 118%, rgb(226 232 240 / 0.9), transparent 65%)',
      'linear-gradient(180deg, rgb(240 248 255) 0%, rgb(232 242 251) 55%, rgb(241 245 250) 100%)',
    ].join(', '),
    glow: '56 189 248',
    frost: '148 197 232',
    glass: 0.74,
    particles: ['255 255 255', '244 249 255', '232 243 252'],
    extra: 'none',
    extraColors: ['255 255 255', '186 230 253', '165 243 252'],
  },
  dark: {
    canvas: '4 11 24',
    surface: '10 24 44',
    brand: ['6 26 46', '8 36 62', '10 52 86', '14 80 124', '40 160 222', '84 200 250', '8 120 190', '125 211 252', '186 230 253', '224 244 254'],
    backdrop: [
      'radial-gradient(1100px 520px at 10% -10%, rgb(14 116 144 / 0.35), transparent 60%)',
      'radial-gradient(900px 500px at 95% 0%, rgb(56 189 248 / 0.16), transparent 60%)',
      'radial-gradient(1200px 600px at 50% 120%, rgb(30 58 95 / 0.55), transparent 65%)',
      'linear-gradient(180deg, rgb(5 14 30) 0%, rgb(4 11 24) 60%, rgb(6 14 28) 100%)',
    ].join(', '),
    glow: '103 232 249',
    frost: '125 211 252',
    glass: 0.72,
    particles: ['255 255 255', '224 242 254', '186 230 253'],
    extra: 'none',
    extraColors: ['255 255 255', '207 250 254', '186 230 253'],
  },
};

// ---------------------------------------------------------------------------
// Spring — fresh greens, blossom pink, soft morning sun
// ---------------------------------------------------------------------------
const spring: SeasonTheme = {
  id: 'spring',
  label: 'Spring Edition',
  tagline: 'New season, new words',
  particle: 'petals',
  density: 0.22,
  panel: 'linear-gradient(150deg, rgb(74 222 128) 0%, rgb(21 128 61) 45%, rgb(8 36 24) 100%)',
  light: {
    canvas: '244 251 244',
    surface: '255 255 255',
    brand: ['240 253 244', '220 252 231', '187 247 208', '134 239 172', '74 222 128', '34 180 90', '21 128 61', '22 101 52', '20 83 45', '20 64 38'],
    backdrop: [
      'radial-gradient(900px 500px at 88% -6%, rgb(254 240 138 / 0.45), transparent 60%)',
      'radial-gradient(1000px 520px at 6% 0%, rgb(187 247 208 / 0.6), transparent 62%)',
      'radial-gradient(900px 500px at 60% 115%, rgb(251 207 232 / 0.45), transparent 62%)',
      'linear-gradient(180deg, rgb(247 253 246) 0%, rgb(242 250 243) 100%)',
    ].join(', '),
    glow: '74 222 128',
    frost: '167 225 185',
    glass: 0.8,
    particles: ['251 207 232', '249 168 212', '255 228 240', '254 249 195'],
    extra: 'none',
    extraColors: ['244 114 182', '250 204 21', '167 139 250', '251 146 60'],
  },
  dark: {
    canvas: '4 16 11',
    surface: '9 28 20',
    brand: ['8 36 22', '10 48 30', '14 68 42', '20 100 60', '52 190 110', '90 226 140', '22 130 70', '134 239 172', '187 247 208', '220 252 231'],
    backdrop: [
      'radial-gradient(900px 500px at 88% -8%, rgb(250 204 21 / 0.12), transparent 60%)',
      'radial-gradient(1000px 520px at 6% 0%, rgb(34 197 94 / 0.2), transparent 62%)',
      'radial-gradient(900px 500px at 60% 118%, rgb(236 72 153 / 0.12), transparent 62%)',
      'linear-gradient(180deg, rgb(5 18 12) 0%, rgb(4 16 11) 100%)',
    ].join(', '),
    glow: '74 222 128',
    frost: '74 160 110',
    glass: 0.76,
    particles: ['251 207 232', '244 164 205', '255 228 240'],
    extra: 'none',
    extraColors: ['249 168 212', '253 224 71', '196 181 253'],
  },
};

// ---------------------------------------------------------------------------
// Summer — bright sky blue, warm sunlight, fresh gradients
// ---------------------------------------------------------------------------
const summer: SeasonTheme = {
  id: 'summer',
  label: 'Summer Edition',
  tagline: 'Long days, big progress',
  particle: 'sunlight',
  density: 0.07,
  panel: 'linear-gradient(150deg, rgb(34 211 238) 0%, rgb(2 132 199) 42%, rgb(12 31 63) 100%)',
  light: {
    canvas: '250 250 244',
    surface: '255 255 255',
    brand: ['236 250 255', '207 244 254', '165 233 252', '103 214 250', '34 190 240', '6 160 220', '0 112 180', '0 90 150', '8 72 120', '12 58 96'],
    backdrop: [
      'radial-gradient(800px 520px at 92% -10%, rgb(253 224 71 / 0.5), transparent 60%)',
      'radial-gradient(1100px 520px at 4% -4%, rgb(125 211 252 / 0.5), transparent 62%)',
      'radial-gradient(1000px 500px at 50% 120%, rgb(254 215 170 / 0.4), transparent 62%)',
      'linear-gradient(180deg, rgb(244 251 255) 0%, rgb(252 251 243) 100%)',
    ].join(', '),
    glow: '251 191 36',
    frost: '150 210 240',
    glass: 0.8,
    particles: ['255 236 170', '255 255 255', '186 230 253'],
    extra: 'none',
    extraColors: ['255 255 255', '253 230 138', '254 240 138'],
  },
  dark: {
    canvas: '3 13 28',
    surface: '8 25 48',
    brand: ['6 26 50', '8 38 70', '10 56 100', '14 84 140', '40 180 250', '80 205 255', '0 112 196', '125 215 255', '186 232 255', '224 245 255'],
    backdrop: [
      'radial-gradient(800px 520px at 92% -10%, rgb(251 191 36 / 0.16), transparent 60%)',
      'radial-gradient(1100px 520px at 4% -4%, rgb(14 165 233 / 0.22), transparent 62%)',
      'radial-gradient(1000px 500px at 50% 120%, rgb(249 115 22 / 0.1), transparent 62%)',
      'linear-gradient(180deg, rgb(4 16 34) 0%, rgb(3 13 28) 100%)',
    ].join(', '),
    glow: '251 191 36',
    frost: '56 140 200',
    glass: 0.76,
    particles: ['255 220 140', '255 255 255', '125 211 252'],
    extra: 'none',
    extraColors: ['217 249 157', '253 230 138', '190 242 100'],
  },
};

// ---------------------------------------------------------------------------
// Autumn — gold, orange and brown with a warm neutral scale
// ---------------------------------------------------------------------------
const autumn: SeasonTheme = {
  id: 'autumn',
  label: 'Autumn Edition',
  tagline: 'Golden days for learning',
  particle: 'leaves',
  density: 0.14,
  panel: 'linear-gradient(150deg, rgb(245 158 11) 0%, rgb(194 65 12) 45%, rgb(59 24 8) 100%)',
  light: {
    canvas: '251 246 238',
    surface: '255 253 250',
    brand: ['255 247 237', '255 237 213', '254 215 170', '253 186 116', '251 146 60', '234 108 20', '180 70 10', '150 56 12', '120 46 16', '96 38 18'],
    navy: ['250 246 241', '238 230 220', '222 208 192', '190 170 150', '150 128 108', '112 93 77', '84 67 54', '62 48 38', '45 34 27', '30 22 17'],
    backdrop: [
      'radial-gradient(900px 520px at 90% -8%, rgb(253 186 116 / 0.45), transparent 60%)',
      'radial-gradient(1000px 520px at 4% 0%, rgb(252 211 77 / 0.32), transparent 62%)',
      'radial-gradient(1000px 520px at 50% 120%, rgb(180 83 9 / 0.12), transparent 62%)',
      'linear-gradient(180deg, rgb(253 248 240) 0%, rgb(250 244 234) 100%)',
    ].join(', '),
    glow: '245 158 11',
    frost: '222 184 140',
    glass: 0.82,
    particles: ['234 108 20', '194 65 12', '217 119 6', '161 98 7', '202 138 4'],
    extra: 'none',
    extraColors: ['251 191 36', '253 186 116', '254 215 170'],
  },
  dark: {
    canvas: '17 11 6',
    surface: '30 20 12',
    brand: ['42 22 8', '58 30 10', '84 42 12', '124 62 16', '230 120 40', '251 146 60', '196 80 14', '253 186 116', '254 215 170', '255 237 213'],
    navy: ['30 22 16', '44 33 24', '62 47 34', '92 72 54', '150 130 110', '182 164 146', '206 191 176', '226 215 203', '240 233 224', '250 246 240'],
    backdrop: [
      'radial-gradient(900px 520px at 90% -8%, rgb(234 88 12 / 0.18), transparent 60%)',
      'radial-gradient(1000px 520px at 4% 0%, rgb(202 138 4 / 0.14), transparent 62%)',
      'radial-gradient(1000px 520px at 50% 120%, rgb(120 53 15 / 0.3), transparent 62%)',
      'linear-gradient(180deg, rgb(20 13 7) 0%, rgb(17 11 6) 100%)',
    ].join(', '),
    glow: '251 146 60',
    frost: '140 96 60',
    glass: 0.78,
    particles: ['234 108 20', '194 65 12', '217 119 6', '202 138 4'],
    extra: 'none',
    extraColors: ['253 224 71', '251 191 36', '254 215 170'],
  },
};

export const SEASON_THEMES: Record<Season, SeasonTheme> = { winter, spring, summer, autumn };

function vars(t: ModeTokens): string {
  const out: string[] = [
    `--canvas: ${t.canvas}`,
    `--surface: ${t.surface}`,
    `--season-backdrop: ${t.backdrop}`,
    `--season-glow: ${t.glow}`,
    `--season-frost: ${t.frost}`,
    `--season-glass: ${t.glass}`,
  ];
  t.brand.forEach((v, i) => out.push(`--brand-${SHADES[i]}: ${v}`));
  t.navy?.forEach((v, i) => out.push(`--navy-${SHADES[i]}: ${v}`));
  return out.join(';\n  ');
}

/**
 * CSS for every season, generated once. `html[data-season=x]` outranks the base
 * `:root` palette, and `html.dark[data-season=x]` outranks both, so dark mode
 * keeps working inside every season.
 */
export function buildSeasonCss(): string {
  return Object.values(SEASON_THEMES)
    .map(
      (s) =>
        `html[data-season="${s.id}"] {\n  ${vars(s.light)};\n  --season-panel: ${s.panel};\n}\nhtml.dark[data-season="${s.id}"] {\n  ${vars(s.dark)};\n}`,
    )
    .join('\n');
}
