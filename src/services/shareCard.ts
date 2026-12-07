import type { MockExamReport } from '@/types';

const W = 1080;
const H = 1920;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A 1080×1920 story image of the exam result, for Instagram / Telegram stories. */
export async function makeShareCard(report: MockExamReport, name: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await document.fonts?.ready;
  const font = (weight: number, size: number) => `${weight} ${size}px Inter, "Segoe UI", system-ui, sans-serif`;

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0b1f3a');
  bg.addColorStop(0.55, '#0e3b4f');
  bg.addColorStop(1, '#0f766e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, a] of [[900, 260, 360, 0.18], [120, 1500, 420, 0.14], [980, 1700, 260, 0.12]] as const) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(45,212,191,${a})`);
    g.addColorStop(1, 'rgba(45,212,191,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5eead4';
  ctx.font = font(800, 44);
  ctx.fillText('SpeakUz AI', W / 2, 170);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = font(500, 34);
  ctx.fillText('Speaking Mock Exam result', W / 2, 225);

  // Band ring
  const cx = W / 2;
  const cy = 620;
  const r = 250;
  ctx.lineWidth = 36;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  const ring = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ring.addColorStop(0, '#5eead4');
  ring.addColorStop(1, '#22d3ee');
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (report.band / 9) * Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 190);
  ctx.fillText(report.band.toFixed(1), cx, cy + 60);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = font(600, 32);
  ctx.fillText('IELTS band', cx, cy + 120);

  // CEFR pill
  const pill = `CEFR ${report.cefrLevel}`;
  ctx.font = font(800, 56);
  const pw = ctx.measureText(pill).width + 100;
  roundRect(ctx, cx - pw / 2, 950, pw, 100, 50);
  ctx.fillStyle = '#5eead4';
  ctx.fill();
  ctx.fillStyle = '#0b1f3a';
  ctx.fillText(pill, cx, 1020);

  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 54);
  ctx.fillText(name.length > 26 ? name.slice(0, 25) + '…' : name, cx, 1150);

  // Criteria
  const rows: [string, number][] = [
    ['Fluency', report.criteria.fluency.band],
    ['Vocabulary', report.criteria.lexical.band],
    ['Grammar', report.criteria.grammar.band],
    ['Pronunciation', report.criteria.pronunciation.band],
  ];
  roundRect(ctx, 110, 1220, W - 220, 420, 40);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  rows.forEach(([label, band], i) => {
    const y = 1300 + i * 90;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = font(600, 36);
    ctx.fillText(label, 170, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = font(800, 36);
    ctx.fillText(band.toFixed(1), W - 170, y);
    roundRect(ctx, 170, y + 22, W - 340, 14, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    roundRect(ctx, 170, y + 22, Math.max(14, ((W - 340) * band) / 9), 14, 7);
    ctx.fillStyle = '#5eead4';
    ctx.fill();
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = font(500, 32);
  ctx.fillText(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), cx, 1730);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 38);
  ctx.fillText("Siz ham sinab ko'ring → SpeakUz AI", cx, 1800);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png'),
  );
}

/** Share through the phone's share sheet when possible, otherwise download the PNG. */
export async function shareOrDownload(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'My SpeakUz AI result' });
      return;
    } catch {
      /* cancelled: fall back to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
