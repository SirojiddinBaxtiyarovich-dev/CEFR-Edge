// The curriculum index. Only each lesson's `meta` is bundled up front; a full lesson is
// downloaded when it is opened.
import type { CefrLevel } from '@/types';
import { LEVELS, type Lesson, type LessonMeta } from './types';

// `?meta` is served by the grammar-meta plugin in vite.config.ts
const metas = import.meta.glob<LessonMeta>('./content/*/*.json', { eager: true, query: '?meta', import: 'default' });
const loaders = import.meta.glob<Lesson>('./content/*/*.json', { import: 'default' });

export const CATALOG: LessonMeta[] = Object.values(metas).sort(
  (a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.order - b.order,
);

const pathById = new Map<string, string>();
for (const [path, meta] of Object.entries(metas)) pathById.set(meta.id, path);

export const metaById = new Map(CATALOG.map((m) => [m.id, m]));

export function lessonsOf(level: CefrLevel): LessonMeta[] {
  return CATALOG.filter((m) => m.level === level);
}

export async function loadLesson(id: string): Promise<Lesson | null> {
  const path = pathById.get(id);
  return path ? loaders[path]() : null;
}

/** Search titles (English and Uzbek), summaries and tags; every word must match somewhere. */
export function searchLessons(query: string): LessonMeta[] {
  const words = query.toLowerCase().replace(/[‘’`]/g, "'").split(/\s+/).filter(Boolean);
  if (!words.length) return CATALOG;
  return CATALOG.filter((m) => {
    const hay = [m.title, m.titleUz, m.summary, m.level, ...m.tags].join(' ').toLowerCase().replace(/[‘’`]/g, "'");
    return words.every((w) => hay.includes(w));
  });
}

/** Next lesson in curriculum order (across levels), or null at the very end. */
export function nextLesson(id: string): LessonMeta | null {
  const i = CATALOG.findIndex((m) => m.id === id);
  return i >= 0 && i < CATALOG.length - 1 ? CATALOG[i + 1] : null;
}
