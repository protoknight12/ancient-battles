/** Draws region names across the map (on a 2D canvas over the WebGPU view). */
import type { Camera } from '../gpu/renderer';
import { LABEL_FONT, type Provinces, type RegionLabel } from './provinces';

/** On-screen letter height (CSS px) range in which a region name is shown. */
const FADE_IN = [9, 14];
const FADE_OUT = [70, 110];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function drawRegionLabels(ctx: CanvasRenderingContext2D, prov: Provinces | null, cam: Camera, show: boolean) {
  const cv = ctx.canvas;
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!prov || !show) return;
  const dpr = cv.width / cv.clientWidth;
  for (const lb of prov.labels) {
    const css = (lb.font * cam.zoom) / dpr;
    const alpha = smooth(FADE_IN[0], FADE_IN[1], css) * (1 - smooth(FADE_OUT[0], FADE_OUT[1], css));
    if (alpha < 0.01) continue;
    drawCurved(ctx, lb, cam, alpha);
  }
}

function drawCurved(ctx: CanvasRenderingContext2D, lb: RegionLabel, cam: Camera, alpha: number) {
  const cv = ctx.canvas;
  const sx = (x: number) => (x - cam.x) * cam.zoom + cv.width / 2;
  const sy = (y: number) => (y - cam.y) * cam.zoom + cv.height / 2;
  const px = lb.font * cam.zoom;
  ctx.font = `${lb.water ? 'italic ' : ''}600 ${px}px ${LABEL_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = lb.water ? `rgba(18, 48, 92, ${0.55 * alpha})` : `rgba(38, 26, 14, ${0.58 * alpha})`;
  // Lay the letters out along the curve, centred on it.
  const chars = [...lb.name];
  const widths = chars.map((c) => ctx.measureText(c).width / cam.zoom);
  const gap = lb.spacing * lb.font;
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  const pathLen = lb.len[lb.len.length - 1];
  let d = (pathLen - total) / 2;
  let seg = 0;
  for (let i = 0; i < chars.length; i++) {
    const mid = d + widths[i] / 2;
    while (seg < lb.len.length - 2 && lb.len[seg + 1] < mid) seg++;
    const a = lb.path[seg], b = lb.path[seg + 1];
    const f = Math.min(1, Math.max(0, (mid - lb.len[seg]) / Math.max(1e-6, lb.len[seg + 1] - lb.len[seg])));
    const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
    ctx.save();
    ctx.translate(sx(x), sy(y));
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
    d += widths[i] + gap;
  }
}
