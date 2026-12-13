// Answer checking and feedback. Typed answers are compared after normalisation, so
// capitals, extra spaces, curly apostrophes, final punctuation and unambiguous
// contractions ("don't" = "do not") never make a right answer wrong.
import type { Exercise, Response, Trap } from './types';

export interface Verdict {
  correct: boolean;
  /** The right answer, written out for display */
  expected: string;
  /** Specific reason this answer is wrong (Uzbek), when we know it */
  reason?: string;
  /** For typed answers: which words of the learner's answer differ from the expected one */
  diff?: { word: string; ok: boolean }[];
  /** The learner's answer, written out (for the AI tutor) */
  given: string;
}

const CONTRACTIONS: [RegExp, string][] = [
  [/\bcan't\b/g, 'cannot'],
  [/\bcan not\b/g, 'cannot'],
  [/\bwon't\b/g, 'will not'],
  [/\bshan't\b/g, 'shall not'],
  [/\b(\w+)n't\b/g, '$1 not'],
  [/\b(\w+)'m\b/g, '$1 am'],
  [/\b(\w+)'re\b/g, '$1 are'],
  [/\b(\w+)'ve\b/g, '$1 have'],
  [/\b(\w+)'ll\b/g, '$1 will'],
];

export function normalize(text: string): string {
  let s = text
    .toLowerCase()
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?…]+$/g, '')
    .replace(/\s+([,;:!?])/g, '$1')
    .replace(/\s*[\u2014\u2013]\s*|\s+-\s+/g, ' ')
    .replace(/[,;]/g, '')
    .trim();
  for (const [re, to] of CONTRACTIONS) s = s.replace(re, to);
  return s.replace(/\s+/g, ' ').trim();
}

// "'s" after a pronoun can be "is" or "has", "'d" can be "would" or "had": try each reading,
// independently for every occurrence ("If I'd known, I'd have come" = had … would)
const AMBIGUOUS = /\b(?:(he|she|it|that|there|what|who|where|here|how)'s|(i|you|he|she|it|we|they|there|who)'d)\b/;
const MAX_AMBIGUOUS = 4;

/** Every way a normalised sentence can be read once ambiguous contractions are expanded. */
function readings(text: string): Set<string> {
  let forms = [normalize(text)];
  for (let i = 0; i < MAX_AMBIGUOUS; i++) {
    const m = forms[0].match(AMBIGUOUS);
    if (!m) break;
    forms = forms.flatMap((f) => {
      const hit = f.match(AMBIGUOUS);
      if (!hit || hit.index === undefined) return [f];
      const who = hit[1] ?? hit[2];
      const options = hit[1] ? ['is', 'has'] : ['would', 'had'];
      return options.map((o) => f.slice(0, hit.index) + `${who} ${o}` + f.slice(hit.index! + hit[0].length));
    });
  }
  return new Set(forms);
}

/** True when the two sentences can mean the same words. */
export function sameAnswer(a: string, b: string): boolean {
  const ra = readings(a);
  for (const f of readings(b)) if (ra.has(f)) return true;
  return false;
}

function matchTrap(traps: Trap[] | undefined, given: string): string | undefined {
  return traps?.find((t) => sameAnswer(t.answer, given))?.why;
}

/** Mark each word of `given` as matching the expected sentence or not (simple LCS on words). */
export function wordDiff(given: string, expected: string): { word: string; ok: boolean }[] {
  const a = given.trim().split(/\s+/).filter(Boolean);
  const b = expected.trim().split(/\s+/).filter(Boolean);
  const na = a.map((w) => normalize(w));
  const nb = b.map((w) => normalize(w));
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) dp[i][j] = na[i] === nb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { word: string; ok: boolean }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length) {
    if (j < b.length && na[i] === nb[j]) {
      out.push({ word: a[i], ok: true });
      i++;
      j++;
    } else if (j < b.length && dp[i][j + 1] >= dp[i + 1][j]) {
      j++;
    } else {
      out.push({ word: a[i], ok: false });
      i++;
    }
  }
  return out;
}

export function orderSentence(words: string[]): string {
  return words.join(' ');
}

/** The prompt of an exercise as one line of text (for the AI tutor and result lists). */
export function promptText(ex: Exercise): string {
  switch (ex.type) {
    case 'mc':
      return `${ex.prompt} (${ex.options.map((o) => o.text).join(' / ')})`;
    case 'gap':
    case 'correct':
      return ex.prompt;
    case 'build':
      return `${ex.prompt} ${ex.cue}`;
    case 'order':
      return `Put the words in order: ${[...ex.words].sort().join(' / ')}`;
    case 'translate':
      return `Translate into English: ${ex.uz}`;
    case 'error':
      return `Find the error: ${ex.parts.join(' ')}`;
  }
}

export function isAnswered(ex: Exercise, r: Response): boolean {
  if (r === null || r === undefined) return false;
  if (ex.type === 'order') return Array.isArray(r) && r.length === ex.words.length;
  if (typeof r === 'string') return r.trim().length > 0;
  return typeof r === 'number';
}

export function evaluate(ex: Exercise, r: Response): Verdict {
  switch (ex.type) {
    case 'mc': {
      const i = typeof r === 'number' ? r : -1;
      const correct = i === ex.answer;
      return {
        correct,
        expected: ex.options[ex.answer].text,
        given: ex.options[i]?.text ?? '',
        reason: correct ? undefined : ex.options[i]?.why,
      };
    }
    case 'error': {
      const i = typeof r === 'number' ? r : -1;
      const correct = i === ex.wrong;
      const wrongPart = ex.parts[ex.wrong];
      return {
        correct,
        expected: `"${wrongPart}" → "${ex.fix}"`,
        given: ex.parts[i] ?? '',
        reason: correct
          ? undefined
          : `"${ex.parts[i] ?? ''}" bu gapda to'g'ri ishlatilgan. Xato boshqa joyda: "${wrongPart}" o'rniga "${ex.fix}" bo'lishi kerak.`,
      };
    }
    case 'order': {
      const given = orderSentence(Array.isArray(r) ? r : []);
      const accepted = [orderSentence(ex.words), ...(ex.alternatives ?? [])];
      const correct = accepted.some((a) => sameAnswer(a, given));
      return { correct, expected: accepted[0], given, diff: correct ? undefined : wordDiff(given, accepted[0]) };
    }
    default: {
      const given = typeof r === 'string' ? r : '';
      const correct = ex.answers.some((a) => sameAnswer(a, given));
      const expected = ex.type === 'gap' ? ex.prompt.replace('___', ex.answers[0]) : ex.answers[0];
      const reason = correct ? undefined : matchTrap(ex.traps, given);
      // For a gap the learner types one word or phrase: compare it with the expected filler
      const diff = correct || ex.type === 'gap' ? undefined : wordDiff(given, ex.answers[0]);
      return { correct, expected, given, reason, diff };
    }
  }
}
