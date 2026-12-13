import { useEffect, useState } from 'react';
import { useTheme } from '@/context/ThemeContext';
import { useSeason } from '../SeasonContext';
import { tashkentMonth, type Season } from '../season';
import { seasonPhoto, type PhotoSlot } from '../photos';
import { SeasonalParticles } from './SeasonalParticles';
import { SeasonalInteractions } from './SeasonalInteractions';
import { SeasonIcon, SnowflakeArt } from './art';

/**
 * Full-screen environment behind the app, bottom to top: fallback gradient →
 * seasonal photograph (blurred preview first) → readability veil → seasonal
 * light → falling snow / petals / leaves. Plus the click-burst layer above the
 * UI. Rendered once, in App. Nothing here intercepts clicks.
 */
export function SeasonalBackdrop() {
  const { season, theme, motion } = useSeason();
  const { resolved } = useTheme();
  const mode = resolved === 'dark' ? theme.dark : theme.light;
  return (
    <>
      <div aria-hidden className="season-backdrop print:hidden">
        <SeasonPhoto key={season} season={season} slot="bg" className="season-photo--bg" sizes="100vw" eager />
        <div className="season-veil season-veil--soft" />
        <div className="season-veil season-veil--dense" />
        <div className="season-light" />
        {season === 'winter' && (
          <>
            <div className="season-mist" />
            <div className="season-frost-edge" />
          </>
        )}
        {motion && <SeasonalParticles kind={theme.particle} colors={mode.particles} density={theme.density} extra={mode.extra} extraColors={mode.extraColors} />}
      </div>
      {motion && <SeasonalInteractions kind={theme.particle} colors={mode.extraColors} glow={mode.glow} />}
      <SeasonGreeting />
    </>
  );
}

/** A responsive seasonal photograph: AVIF → WebP → JPEG, with an instant blurred preview. */
function SeasonPhoto({ season, slot, className = '', sizes, eager = false }: { season: Season; slot: PhotoSlot; className?: string; sizes: string; eager?: boolean }) {
  const photo = seasonPhoto(season, slot);
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  return (
    <div className={`season-photo ${className} is-${state}`}>
      <div className="season-photo__preview" style={{ backgroundImage: `url(${photo.lqip})`, backgroundPosition: photo.position }} />
      {state !== 'failed' && (
        <picture>
          <source type="image/avif" srcSet={photo.avif} sizes={sizes} />
          <source type="image/webp" srcSet={photo.webp} sizes={sizes} />
          <img
            src={photo.jpg}
            alt=""
            decoding="async"
            loading={eager ? 'eager' : 'lazy'}
            // React 18 only passes the lowercase attribute through
            {...{ fetchpriority: eager ? 'low' : 'auto' }}
            style={{ objectPosition: photo.position }}
            onLoad={() => setState('loaded')}
            onError={() => setState('failed')} // the gradient underneath stays as the fallback
          />
        </picture>
      )}
    </div>
  );
}

/** Photograph filling a bold brand panel (the auth side panel). */
export function SeasonalPanelPhoto() {
  const { season } = useSeason();
  return <SeasonPhoto key={season} season={season} slot="panel" className="season-photo--panel" sizes="(min-width: 1024px) 48vw, 100vw" />;
}

/** "Photo: … · author · licence" line, as the photos' Creative Commons licences require. */
export function SeasonPhotoCredit({ slot = 'bg', className = '' }: { slot?: PhotoSlot; className?: string }) {
  const { season } = useSeason();
  const { credit } = seasonPhoto(season, slot);
  return (
    <p className={`text-[11px] leading-snug ${className}`}>
      Photo:{' '}
      <a href={credit.source} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:opacity-80">
        {credit.title}
      </a>{' '}
      · {credit.artist} ·{' '}
      <a href={credit.licenseUrl} target="_blank" rel="noreferrer" className="hover:opacity-80">
        {credit.license}
      </a>
    </p>
  );
}

/**
 * On pages that scroll the window (landing), the photo is shown boldly at the
 * top and the veil thickens as the visitor scrolls into the content.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useSeasonScrollVeil() {
  useEffect(() => {
    const root = document.documentElement;
    let raf = 0;
    const update = () => {
      raf = 0;
      const p = Math.min(1, window.scrollY / (window.innerHeight * 0.7));
      root.style.setProperty('--season-scroll', p.toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    root.dataset.seasonHero = '';
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      delete root.dataset.seasonHero;
      root.style.removeProperty('--season-scroll');
    };
  }, []);
}

/** Small "Winter Edition" pill. */
export function SeasonBadge({ withTagline = false, className = '' }: { withTagline?: boolean; className?: string }) {
  const { season, theme } = useSeason();
  return (
    <span className={`season-badge ${className}`} title={theme.tagline}>
      <SeasonIcon season={season} className="season-badge__icon h-3.5 w-3.5" />
      <span>{theme.label}</span>
      {withTagline && <span className="hidden font-normal opacity-75 sm:inline">· {theme.tagline}</span>}
    </span>
  );
}

/** Full-screen loading state in the season's style. */
export function SeasonalLoader({ label = 'Loading…' }: { label?: string }) {
  const { season } = useSeason();
  return (
    <div role="status" className="flex flex-col items-center gap-3">
      <span className="season-loader">
        {season === 'winter' ? <SnowflakeArt className="h-9 w-9" strokeWidth={4} /> : <SeasonIcon season={season} className="h-7 w-7" />}
      </span>
      <span className="text-xs font-medium text-navy-500">{label}</span>
    </div>
  );
}

const SEEN_KEY = 'cefr-edge-season-seen';

/** Once per season, a short "Winter Edition has arrived" note glides in and out. */
function SeasonGreeting() {
  const { season, theme, examActive } = useSeason();
  const [show, setShow] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (examActive) return;
    // Winter spans New Year: January and February belong to the previous December's winter
    const now = new Date();
    const year = now.getFullYear() - (season === 'winter' && tashkentMonth(now) <= 2 ? 1 : 0);
    const stamp = `${season}-${year}`;
    let seen: string | null = null;
    try {
      seen = localStorage.getItem(SEEN_KEY);
    } catch {
      /* storage unavailable */
    }
    if (seen === stamp) return;
    const a = window.setTimeout(() => {
      try {
        localStorage.setItem(SEEN_KEY, stamp); // only once it has really been shown
      } catch {
        /* storage unavailable */
      }
      setMounted(true);
      setShow(true);
    }, 900);
    const b = window.setTimeout(() => setShow(false), 6200);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [season, examActive]);

  return (
    <div aria-live="polite" className={`season-greeting print:hidden ${show ? 'is-shown' : ''}`}>
      {mounted && (
        <>
          <span className="season-greeting__icon">
            <SeasonIcon season={season} className="h-4 w-4" />
          </span>
          <span>
            <strong className="block text-sm font-bold text-navy-800">{theme.label} has arrived</strong>
            <span className="text-xs text-navy-500">{theme.tagline}</span>
          </span>
        </>
      )}
    </div>
  );
}
