// Seasonal photography. Every file is referenced by URL only (no eager download):
// the browser fetches just the one size and format it needs for the current season.

import type { Season } from './season';
import { PHOTO_META, type PhotoMeta } from './photoMeta';

const urls = import.meta.glob('./photos/*.{avif,webp,jpg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export type PhotoSlot = 'bg' | 'panel';

export interface SeasonPhoto extends PhotoMeta {
  avif: string; // srcset
  webp: string; // srcset
  jpg: string; // fallback src
}

function srcset(key: string, ext: 'avif' | 'webp'): string {
  const entries = Object.entries(urls)
    .map(([path, url]) => {
      const m = path.match(new RegExp(`/${key}-(\\d+)\\.${ext}$`));
      return m ? { w: Number(m[1]), url } : null;
    })
    .filter((e): e is { w: number; url: string } => e !== null)
    .sort((a, b) => a.w - b.w);
  return entries.map((e) => `${e.url} ${e.w}w`).join(', ');
}

const cache = new Map<string, SeasonPhoto>();

export function seasonPhoto(season: Season, slot: PhotoSlot): SeasonPhoto {
  const key = `${season}-${slot}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const jpg = Object.entries(urls).find(([p]) => p.includes(`/${key}-`) && p.endsWith('.jpg'))?.[1] ?? '';
  const photo: SeasonPhoto = { ...PHOTO_META[key], avif: srcset(key, 'avif'), webp: srcset(key, 'webp'), jpg };
  cache.set(key, photo);
  return photo;
}
