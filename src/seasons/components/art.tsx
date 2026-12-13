import type { CSSProperties } from 'react';
import { Flower2, Leaf, Snowflake, Sun } from 'lucide-react';
import type { Season } from '../season';

/** Detailed six-armed snowflake, drawn with thin strokes so it scales cleanly. */
export function SnowflakeArt({ className = '', strokeWidth = 1.2, style }: { className?: string; strokeWidth?: number; style?: CSSProperties }) {
  const arm = (
    <g>
      <line x1="50" y1="50" x2="50" y2="6" />
      <polyline points="40,16 50,24 60,16" />
      <polyline points="42,28 50,34 58,28" />
      <line x1="50" y1="12" x2="45" y2="7" />
      <line x1="50" y1="12" x2="55" y2="7" />
    </g>
  );
  return (
    <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className} style={style}>
      {[0, 60, 120, 180, 240, 300].map((r) => (
        <g key={r} transform={`rotate(${r} 50 50)`}>
          {arm}
        </g>
      ))}
      <polygon points="50,42 57,46 57,54 50,58 43,54 43,46" />
    </svg>
  );
}

const ICONS: Record<Season, typeof Snowflake> = { winter: Snowflake, spring: Flower2, summer: Sun, autumn: Leaf };

export function SeasonIcon({ season, className = '' }: { season: Season; className?: string }) {
  const Icon = ICONS[season];
  return <Icon className={className} aria-hidden />;
}
