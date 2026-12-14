// Helpers for showing exercises. Marking happens on the server (backend/apps/grammar/checker.py):
// the browser never has the answers.
import type { Exercise, Response } from './types';

/** The prompt of an exercise as one line of text (for the AI tutor). */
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

/** What an exercise starts with: the faulty sentence to edit, an empty word line, or nothing. */
export function initialResponse(ex: Exercise): Response {
  return ex.type === 'correct' ? ex.prompt : ex.type === 'order' ? [] : null;
}
