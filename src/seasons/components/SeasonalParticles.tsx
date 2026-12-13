import { useEffect, useRef } from 'react';
import type { ExtraKind, ParticleKind } from '../themes';
import { drawButterfly, drawCrystal, drawGlint, drawLeaf, drawPetal, makeGlowSprite, makeSnowSprite } from './shapes';

// One <canvas> for the whole ambient scene: no per-particle DOM nodes, frame rate
// capped, paused while the tab is hidden, fewer particles on small or low-power
// devices. The scene reacts to wind gusts, the pointer and scrolling.

interface Particle {
  x: number;
  y: number;
  size: number;
  depth: number; // 0.3 (far) → 1 (near); >1 = blurred foreground
  vy: number;
  vx: number;
  sway: number;
  freq: number;
  phase: number;
  rot: number;
  spin: number;
  alpha: number;
  color: number;
  crystal: boolean;
  pushX: number; // pointer push, decays
  pushY: number;
}

interface Extra {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  life: number; // seconds into its cycle
  span: number; // cycle length
  color: number;
  heading: number;
}

const FRAME_MS = 1000 / 50;
const MAX = { desktop: { snow: 190, other: 46 }, mobile: { snow: 70, other: 18 } };
const EXTRA_COUNT: Record<ExtraKind, [number, number]> = {
  stars: [70, 30],
  glints: [16, 7],
  fireflies: [18, 8],
  butterflies: [4, 2],
  motes: [26, 10],
  none: [0, 0],
};
const POINTER_R = 130;

function spawn(kind: ParticleKind, w: number, h: number, colors: number, anywhere: boolean): Particle {
  const fore = Math.random() < (kind === 'snow' ? 0.035 : 0.06);
  const depth = fore ? 1.4 + Math.random() * 0.5 : 0.3 + Math.random() * 0.7;
  const p: Particle = {
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : -30,
    size: 1,
    depth,
    vy: 0,
    vx: 0,
    sway: 0,
    freq: 0.3 + Math.random() * 0.6,
    phase: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 1.4,
    alpha: 1,
    color: Math.floor(Math.random() * colors),
    crystal: false,
    pushX: 0,
    pushY: 0,
  };
  switch (kind) {
    case 'snow':
      p.crystal = !fore && Math.random() < 0.07 && depth > 0.6;
      p.size = fore ? 7 + Math.random() * 7 : p.crystal ? 5 + Math.random() * 5 : 0.9 + depth * 2.8;
      p.vy = fore ? 95 + Math.random() * 40 : 16 + depth * 46;
      p.vx = 5 + Math.random() * 7;
      p.sway = 8 + Math.random() * 24;
      p.alpha = fore ? 0.22 : p.crystal ? 0.75 : 0.35 + depth * 0.6;
      p.spin *= 0.5;
      break;
    case 'petals':
      p.size = fore ? 13 + Math.random() * 5 : 4.5 + depth * 5;
      p.vy = fore ? 70 : 18 + depth * 26;
      p.vx = 12 + Math.random() * 18;
      p.sway = 16 + Math.random() * 28;
      p.alpha = fore ? 0.35 : 0.55 + depth * 0.4;
      break;
    case 'leaves':
      p.size = fore ? 20 + Math.random() * 6 : 8 + depth * 9;
      p.vy = fore ? 90 : 26 + depth * 32;
      p.vx = 8 + Math.random() * 16;
      p.sway = 30 + Math.random() * 44;
      p.alpha = fore ? 0.4 : 0.6 + depth * 0.35;
      p.spin *= 1.7;
      break;
    case 'sunlight':
      if (!anywhere) p.y = h + 30;
      // pollen and dust drifting through warm sunlight
      p.size = fore ? 5 + Math.random() * 4 : 1 + Math.random() * 2.4;
      p.vy = -(4 + depth * 8);
      p.vx = 3 + (Math.random() - 0.3) * 8;
      p.sway = 10 + Math.random() * 18;
      p.alpha = fore ? 0.18 : 0.3 + depth * 0.4;
      p.freq *= 0.5;
      break;
  }
  return p;
}

function spawnExtra(kind: ExtraKind, w: number, h: number, colors: number, fresh: boolean): Extra {
  const e: Extra = {
    x: Math.random() * w,
    y: Math.random() * h,
    vx: 0,
    vy: 0,
    size: 1,
    phase: Math.random() * Math.PI * 2,
    life: fresh ? Math.random() * 3 : 0,
    span: 3,
    color: Math.floor(Math.random() * colors),
    heading: Math.random() * Math.PI * 2,
  };
  switch (kind) {
    case 'stars':
      e.y = Math.random() * h * 0.75;
      e.size = Math.random() < 0.12 ? 2.2 + Math.random() * 1.6 : 0.6 + Math.random() * 1.1;
      e.span = 2 + Math.random() * 4; // twinkle period
      break;
    case 'glints':
      e.size = 3 + Math.random() * 5;
      e.span = 1.6 + Math.random() * 2.2;
      break;
    case 'fireflies':
      e.size = 2 + Math.random() * 2;
      e.y = h * 0.25 + Math.random() * h * 0.75;
      e.span = 2.5 + Math.random() * 3;
      break;
    case 'butterflies': {
      const fromLeft = Math.random() < 0.5;
      e.x = fresh ? Math.random() * w : fromLeft ? -40 : w + 40;
      e.y = h * 0.15 + Math.random() * h * 0.7;
      e.vx = (fromLeft ? 1 : -1) * (38 + Math.random() * 30);
      e.size = 7 + Math.random() * 5;
      e.span = 0.18 + Math.random() * 0.1; // flap period
      break;
    }
    case 'motes':
      e.size = 1 + Math.random() * 2.2;
      e.vx = 4 + Math.random() * 8;
      e.vy = -2 - Math.random() * 5;
      e.span = 3 + Math.random() * 4;
      break;
  }
  return e;
}

export function SeasonalParticles({ kind, colors, density, extra, extraColors }: { kind: ParticleKind; colors: string[]; density: number; extra: ExtraKind; extraColors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colorKey = colors.join('|');
  const extraKey = extraColors.join('|');

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;

    const palette = colorKey.split('|');
    const xPalette = extraKey.split('|');
    const sprites = palette.map((c) => (kind === 'snow' ? makeSnowSprite(c) : makeGlowSprite(c, kind === 'sunlight')));
    const softSprites = palette.map((c) => makeGlowSprite(c, true));
    const xSprites = xPalette.map((c) => makeGlowSprite(c, true));
    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    let extras: Extra[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mobile = w < 640;
      const lowPower = (navigator.hardwareConcurrency || 8) <= 4;
      const scale = lowPower ? 0.6 : 1;
      const caps = mobile ? MAX.mobile : MAX.desktop;
      const cap = kind === 'snow' ? caps.snow : caps.other;
      const target = Math.round(Math.min(cap, ((w * h) / 10_000) * density) * scale);
      particles = particles.slice(0, target);
      while (particles.length < target) particles.push(spawn(kind, w, h, palette.length, true));
      const xTarget = Math.round(EXTRA_COUNT[extra][mobile ? 1 : 0] * scale);
      extras = [];
      for (let i = 0; i < xTarget; i++) extras.push(spawnExtra(extra, w, h, xPalette.length, true));
    };
    resize();
    window.addEventListener('resize', resize);

    // --- Pointer, scroll and wind -------------------------------------------
    const pointer = { x: -9999, y: -9999, active: false };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onLeave = () => (pointer.active = false);
    let scrollKick = 0;
    const onWheel = (e: WheelEvent) => {
      scrollKick = Math.max(-260, Math.min(260, scrollKick + e.deltaY * 0.9));
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('wheel', onWheel, { passive: true });

    let gustStart = performance.now() / 1000 + 4;
    let gustDur = 4;
    let gustAmp = 0;
    const gustAt = (t: number) => {
      if (t > gustStart + gustDur) {
        gustStart = t + 7 + Math.random() * 9;
        gustDur = 3 + Math.random() * 3;
        gustAmp = (kind === 'sunlight' ? 30 : 70) + Math.random() * 70;
      }
      if (t < gustStart) return 0;
      return gustAmp * Math.sin((Math.PI * (t - gustStart)) / gustDur) ** 2;
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(now - last, 100);
      last = now;
      acc += dt;
      if (acc < FRAME_MS) return;
      const step = acc / 1000;
      acc = 0;
      const t = now / 1000;
      const gust = gustAt(t);
      const kick = scrollKick * step;
      scrollKick *= Math.pow(0.04, step); // ease out quickly

      g.clearRect(0, 0, w, h);

      // ----- extras behind the particles -----
      for (let i = 0; i < extras.length; i++) {
        const e = extras[i];
        e.life += step;
        const rgb = xPalette[e.color];
        if (extra === 'stars') {
          const tw = 0.35 + 0.65 * Math.abs(Math.sin((t * Math.PI) / e.span + e.phase));
          g.globalAlpha = tw * 0.9;
          if (e.size > 2) {
            g.save();
            g.translate(e.x, e.y);
            g.fillStyle = `rgb(${rgb})`;
            drawGlint(g, e.size * (0.8 + tw * 0.6));
            g.restore();
          } else {
            g.fillStyle = `rgb(${rgb})`;
            g.fillRect(e.x, e.y, e.size, e.size);
          }
        } else if (extra === 'glints') {
          if (e.life > e.span) {
            extras[i] = spawnExtra(extra, w, h, xPalette.length, false);
            continue;
          }
          const k = Math.sin((Math.PI * e.life) / e.span);
          g.globalAlpha = k * 0.9;
          g.save();
          g.translate(e.x, e.y);
          g.rotate(e.life * 0.8);
          g.drawImage(xSprites[e.color], -e.size * 1.6, -e.size * 1.6, e.size * 3.2, e.size * 3.2);
          g.fillStyle = `rgb(${rgb})`;
          drawGlint(g, e.size * (0.4 + k * 0.8));
          g.restore();
        } else if (extra === 'fireflies' || extra === 'motes') {
          if (extra === 'fireflies') {
            e.heading += (Math.sin(t * 0.7 + e.phase) * 1.4 - 0.2) * step;
            e.x += Math.cos(e.heading) * 16 * step + gust * 0.15 * step;
            e.y += Math.sin(e.heading) * 10 * step;
          } else {
            e.x += (e.vx + gust * 0.35) * step;
            e.y += e.vy * step + Math.sin(t * 0.6 + e.phase) * 6 * step;
          }
          if (e.x < -30 || e.x > w + 30 || e.y < -30 || e.y > h + 30) {
            extras[i] = spawnExtra(extra, w, h, xPalette.length, false);
            if (extra === 'motes') extras[i].x = -20;
            continue;
          }
          const pulse = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / e.span + e.phase);
          g.globalAlpha = extra === 'fireflies' ? 0.15 + pulse * 0.85 : 0.25 + pulse * 0.45;
          const d = e.size * (extra === 'fireflies' ? 7 : 4);
          g.drawImage(xSprites[e.color], e.x - d / 2, e.y - d / 2, d, d);
        } else if (extra === 'butterflies') {
          e.x += (e.vx + gust * 0.3) * step;
          e.y += Math.sin(t * 1.3 + e.phase) * 26 * step;
          if (e.x < -60 || e.x > w + 60) {
            extras[i] = spawnExtra(extra, w, h, xPalette.length, false);
            continue;
          }
          const flap = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / e.span + e.phase);
          g.globalAlpha = 0.8;
          g.save();
          g.translate(e.x, e.y);
          g.rotate((e.vx > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.sin(t * 1.3 + e.phase) * 0.35);
          drawButterfly(g, e.size, flap, rgb);
          g.restore();
        }
      }

      // ----- main particles -----
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const dz = Math.min(p.depth, 1.6);
        p.y += p.vy * step - kick * dz * (kind === 'sunlight' ? 0.4 : 0.55);
        p.x += (p.vx + gust * dz) * step;
        p.rot += (p.spin + (gust / 90) * Math.sign(p.spin || 1)) * step;
        let sx = p.x + Math.sin(t * p.freq + p.phase) * p.sway;

        // pointer pushes nearby particles aside
        if (pointer.active && p.depth <= 1) {
          const dx = sx + p.pushX - pointer.x;
          const dy = p.y + p.pushY - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < POINTER_R * POINTER_R && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const f = (1 - d / POINTER_R) * 260 * step;
            p.pushX += (dx / d) * f;
            p.pushY += (dy / d) * f;
          }
        }
        p.pushX *= Math.pow(0.25, step);
        p.pushY *= Math.pow(0.25, step);
        sx += p.pushX;
        const sy = p.y + p.pushY;

        const out = kind === 'sunlight' ? sy < -60 : sy > h + 40;
        if (out || sx > w + 60 || sy < -200) {
          particles[i] = spawn(kind, w, h, palette.length, false);
          if (sx > w + 60) particles[i].x = -30 + Math.random() * w * 0.4;
          continue;
        }

        const rgb = palette[p.color];
        if ((kind === 'snow' && !p.crystal) || kind === 'sunlight') {
          g.globalAlpha = kind === 'sunlight' ? p.alpha * (0.6 + 0.4 * Math.sin(t * 0.8 + p.phase)) : p.alpha;
          const d = p.size * (kind === 'sunlight' ? 3 : p.depth > 1 ? 3 : 2.4);
          g.drawImage(p.depth > 1 ? softSprites[p.color] : sprites[p.color], sx - d / 2, sy - d / 2, d, d);
          continue;
        }

        g.save();
        g.translate(sx, sy);
        g.rotate(p.rot);
        g.globalAlpha = p.alpha;
        if (kind === 'snow') {
          g.strokeStyle = `rgb(${rgb})`;
          g.lineWidth = 1.1;
          g.lineCap = 'round';
          drawCrystal(g, p.size);
        } else if (kind === 'petals') {
          g.scale(1, 0.4 + 0.6 * Math.abs(Math.cos(t * p.freq * 2 + p.phase))); // tumbling
          g.fillStyle = `rgb(${rgb})`;
          drawPetal(g, p.size);
        } else {
          g.scale(Math.cos(t * p.freq * 1.6 + p.phase), 1); // flipping leaf
          g.fillStyle = `rgb(${rgb})`;
          g.strokeStyle = 'rgb(90 40 10)';
          g.lineWidth = 0.8;
          drawLeaf(g, p.size * 0.6);
        }
        g.restore();
      }
      g.globalAlpha = 1;
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    document.addEventListener('visibilitychange', onVisibility);
    start();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [kind, colorKey, density, extra, extraKey]);

  return <canvas ref={ref} aria-hidden className="season-particles" />;
}
