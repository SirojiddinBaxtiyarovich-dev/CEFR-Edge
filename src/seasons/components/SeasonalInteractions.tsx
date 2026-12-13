import { useEffect, useRef } from 'react';
import type { ParticleKind } from '../themes';
import { drawCrystal, drawGlint, drawLeaf, drawPetal, makeGlowSprite } from './shapes';

// Interaction layer above the UI (pointer-events: none):
//  • clicking a button or link bursts a few seasonal particles from the click point
//  • cards get a soft light that follows the pointer (CSS vars --mx / --my)
// The canvas only animates while it has particles, so it costs nothing at rest.

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  size: number;
  life: number;
  ttl: number;
  color: number;
  shape: 'dot' | 'glint' | 'crystal' | 'petal' | 'leaf';
  gravity: number;
}

const MAX_BITS = 220;
const INTERACTIVE = 'button, a[href], [role="button"], [role="switch"], [role="radio"], summary, label[for]';

function shapeFor(kind: ParticleKind, trail: boolean): Bit['shape'] {
  if (trail) return kind === 'petals' ? 'petal' : kind === 'leaves' ? 'dot' : 'glint';
  const r = Math.random();
  switch (kind) {
    case 'snow':
      return r < 0.45 ? 'crystal' : r < 0.75 ? 'glint' : 'dot';
    case 'petals':
      return r < 0.75 ? 'petal' : 'glint';
    case 'leaves':
      return r < 0.7 ? 'leaf' : 'dot';
    default:
      return r < 0.6 ? 'glint' : 'dot';
  }
}

export function SeasonalInteractions({ kind, colors, glow }: { kind: ParticleKind; colors: string[]; glow: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colorKey = [...colors, glow].join('|');

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const palette = colorKey.split('|');
    const sprites = palette.map((c) => makeGlowSprite(c, true));
    const bits: Bit[] = [];
    let w = 0;
    let h = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      const step = Math.min((now - last) / 1000, 0.05);
      last = now;
      g.clearRect(0, 0, w, h);
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.life += step;
        if (b.life >= b.ttl) {
          bits.splice(i, 1);
          continue;
        }
        b.vx *= Math.pow(0.12, step);
        b.vy = b.vy * Math.pow(0.12, step) + b.gravity * step;
        b.x += b.vx * step;
        b.y += b.vy * step;
        b.rot += b.spin * step;
        const k = 1 - b.life / b.ttl;
        g.globalAlpha = Math.min(1, k * 1.4);
        const rgb = palette[b.color];
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.rot);
        const s = b.size * (0.6 + 0.4 * k);
        if (b.shape === 'dot') {
          g.drawImage(sprites[b.color], -s * 1.8, -s * 1.8, s * 3.6, s * 3.6);
        } else if (b.shape === 'glint') {
          g.drawImage(sprites[b.color], -s * 1.5, -s * 1.5, s * 3, s * 3);
          g.fillStyle = `rgb(${rgb})`;
          drawGlint(g, s);
        } else if (b.shape === 'crystal') {
          g.strokeStyle = `rgb(${rgb})`;
          g.lineWidth = 1.2;
          g.lineCap = 'round';
          drawCrystal(g, s);
        } else if (b.shape === 'petal') {
          g.fillStyle = `rgb(${rgb})`;
          g.scale(1, 0.5 + 0.5 * Math.abs(Math.cos(b.life * 6)));
          drawPetal(g, s);
        } else {
          g.fillStyle = `rgb(${rgb})`;
          g.strokeStyle = 'rgb(90 40 10)';
          g.lineWidth = 0.8;
          g.scale(Math.cos(b.life * 5), 1);
          drawLeaf(g, s * 0.7);
        }
        g.restore();
      }
      g.globalAlpha = 1;
      raf = bits.length ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const add = (b: Bit) => {
      if (bits.length >= MAX_BITS) bits.shift();
      bits.push(b);
    };

    // --- click burst --------------------------------------------------------
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target?.closest?.(INTERACTIVE)) return;
      const n = kind === 'snow' ? 12 : 10;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + Math.random() * 0.5;
        const speed = 140 + Math.random() * 230;
        const shape = shapeFor(kind, false);
        add({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - 60,
          rot: Math.random() * 6,
          spin: (Math.random() - 0.5) * 8,
          size: shape === 'crystal' ? 5 + Math.random() * 4 : shape === 'leaf' ? 9 + Math.random() * 5 : shape === 'petal' ? 5 + Math.random() * 3 : 2.5 + Math.random() * 3,
          life: 0,
          ttl: 0.8 + Math.random() * 0.6,
          color: Math.random() < 0.3 ? palette.length - 1 : Math.floor(Math.random() * (palette.length - 1)),
          shape,
          gravity: kind === 'sunlight' ? -40 : kind === 'snow' ? 140 : 260,
        });
      }
      wake();
    };

    // --- card spotlight -----------------------------------------------------
    let lastCard: HTMLElement | null = null;
    let pending: PointerEvent | null = null;
    let moveRaf = 0;
    const flushMove = () => {
      moveRaf = 0;
      const e = pending;
      if (!e) return;
      const card = (e.target as Element | null)?.closest?.('.card') as HTMLElement | null;
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      }
      lastCard = card;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pending = e;
      if (!moveRaf) moveRaf = requestAnimationFrame(flushMove);
    };

    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(moveRaf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      lastCard?.style.removeProperty('--mx');
    };
  }, [kind, colorKey]);

  return <canvas ref={ref} aria-hidden className="season-interactions print:hidden" />;
}
