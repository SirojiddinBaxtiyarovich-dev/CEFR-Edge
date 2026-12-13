// Canvas drawing helpers shared by the ambient layer and the interaction layer.

/** Snowflake: bright core with a faint cool rim, so it reads on light and dark photos alike. */
export function makeSnowSprite(rgb: string): HTMLCanvasElement {
  const s = document.createElement('canvas');
  s.width = s.height = 64;
  const g = s.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgb(${rgb} / 1)`);
  grad.addColorStop(0.42, `rgb(${rgb} / 0.92)`);
  grad.addColorStop(0.62, 'rgb(120 150 185 / 0.22)');
  grad.addColorStop(1, 'rgb(120 150 185 / 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return s;
}

export function makeGlowSprite(rgb: string, soft: boolean): HTMLCanvasElement {
  const s = document.createElement('canvas');
  s.width = s.height = 64;
  const g = s.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgb(${rgb} / 1)`);
  grad.addColorStop(soft ? 0.22 : 0.45, `rgb(${rgb} / ${soft ? 0.5 : 0.9})`);
  grad.addColorStop(1, `rgb(${rgb} / 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return s;
}

/** Six-armed ice crystal centred on the origin. */
export function drawCrystal(g: CanvasRenderingContext2D, r: number) {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    g.moveTo(0, 0);
    g.lineTo(cx * r, cy * r);
    const bx = cx * r * 0.58;
    const by = cy * r * 0.58;
    for (const side of [-1, 1]) {
      const ba = a + (side * Math.PI) / 4;
      g.moveTo(bx, by);
      g.lineTo(bx + Math.cos(ba) * r * 0.34, by + Math.sin(ba) * r * 0.34);
    }
  }
  g.stroke();
}

/** Four-pointed glint / sparkle. */
export function drawGlint(g: CanvasRenderingContext2D, r: number) {
  g.beginPath();
  g.moveTo(0, -r);
  g.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0);
  g.quadraticCurveTo(r * 0.12, r * 0.12, 0, r);
  g.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0);
  g.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r);
  g.fill();
}

export function drawPetal(g: CanvasRenderingContext2D, s: number) {
  g.beginPath();
  g.moveTo(0, -s);
  g.bezierCurveTo(s * 0.9, -s * 0.6, s * 0.6, s * 0.8, 0, s * 0.55);
  g.bezierCurveTo(-s * 0.6, s * 0.8, -s * 0.9, -s * 0.6, 0, -s);
  g.fill();
}

export function drawLeaf(g: CanvasRenderingContext2D, s: number) {
  g.beginPath();
  g.moveTo(0, -s);
  g.bezierCurveTo(s * 0.75, -s * 0.55, s * 0.7, s * 0.45, 0, s);
  g.bezierCurveTo(-s * 0.7, s * 0.45, -s * 0.75, -s * 0.55, 0, -s);
  g.fill();
  const a = g.globalAlpha;
  g.globalAlpha = a * 0.45;
  g.beginPath();
  g.moveTo(0, -s * 0.85);
  g.lineTo(0, s * 1.25);
  g.stroke();
  g.globalAlpha = a;
}

/** Butterfly seen from above; `flap` 0..1 closes the wings. */
export function drawButterfly(g: CanvasRenderingContext2D, s: number, flap: number, rgb: string) {
  const open = 0.25 + 0.75 * (1 - flap);
  g.fillStyle = `rgb(${rgb})`;
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side * open, 1);
    g.beginPath();
    g.ellipse(s * 0.55, -s * 0.35, s * 0.6, s * 0.45, -0.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(s * 0.42, s * 0.35, s * 0.4, s * 0.32, 0.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.fillStyle = 'rgb(60 40 30 / 0.85)';
  g.beginPath();
  g.ellipse(0, 0, s * 0.09, s * 0.55, 0, 0, Math.PI * 2);
  g.fill();
}
