/** Draws the weather and the night over the map (Scenario.weather), and the places to hold (Scenario.goals). */
import type { Camera } from '../gpu/renderer';
import type { Scenario, WeatherDef } from '../sim/types';
import type { WorldView } from '../sim/view';

/** Each kind fades in and out over this many seconds of battle. */
const FADE = 8;
const strength = (v: WeatherDef, t: number) => Math.max(0, Math.min(1, v.from <= 0 ? 1 : (t - v.from) / FADE, (v.to - t) / FADE));

/** Is any of this weather moving on the screen just now? */
export const moving = (sc: Scenario, t: number) => (sc.weather ?? []).some((v) => v.kind !== 'night' && strength(v, t) > 0);

/** Pseudo-random number in 0-1 for drop i. */
const rnd = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

export function drawWeather(ctx: CanvasRenderingContext2D, sc: Scenario, t: number, now: number, cam: Camera) {
  const cv = ctx.canvas, W = cv.width, H = cv.height, dpr = W / cv.clientWidth;
  for (const v of sc.weather ?? []) {
    const s = strength(v, t);
    if (s <= 0) continue;
    ctx.save();
    if (v.kind === 'night') { ctx.fillStyle = `rgba(8, 14, 44, ${0.55 * s})`; ctx.fillRect(0, 0, W, H); }
    else if (v.kind === 'fog' || v.kind === 'sandstorm') {
      const c = v.kind === 'fog' ? '226, 230, 232' : '196, 158, 98';
      ctx.fillStyle = `rgba(${c}, ${0.2 * s})`; ctx.fillRect(0, 0, W, H);
      // Drifting banks, fixed to the ground so that they move with the map.
      const size = 520 * dpr;
      for (let i = 0; i < 16; i++) {
        const drift = now * (v.kind === 'fog' ? 9 : 60) * dpr * (0.6 + rnd(i, 1));
        const wrap = (p: number, n: number) => ((p % n) + n) % n;
        const x = wrap(rnd(i, 2) * W * 2 + drift - cam.x * cam.zoom * 0.9, W + size * 2) - size, y = wrap(rnd(i, 3) * H * 2 - cam.y * cam.zoom * 0.9, H + size * 2) - size;
        const r = size * (0.5 + rnd(i, 4) * 0.6), g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${c}, ${0.4 * s})`); g.addColorStop(1, `rgba(${c}, 0)`);
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    } else {
      const rain = v.kind === 'rain', n = Math.round((W * H) / (dpr * dpr) / (rain ? 3800 : 4500) * s);
      ctx.fillStyle = rain ? `rgba(40, 52, 70, ${0.22 * s})` : `rgba(232, 238, 245, ${0.18 * s})`; ctx.fillRect(0, 0, W, H);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const sp = rain ? 900 + rnd(i, 5) * 400 : 40 + rnd(i, 5) * 50;
        const y = ((rnd(i, 6) * H + now * sp * dpr) % (H + 40)) - 20, x = ((rnd(i, 7) * W + (rain ? now * 160 * dpr : Math.sin(now + i) * 14 * dpr)) % W + W) % W;
        if (rain) { ctx.moveTo(x, y); ctx.lineTo(x - 2.6 * dpr, y - 15 * dpr); }
        else { const r = (1 + rnd(i, 8) * 1.6) * dpr; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
      }
      if (rain) { ctx.strokeStyle = 'rgba(205, 220, 240, 0.5)'; ctx.lineWidth = dpr; ctx.stroke(); } else { ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'; ctx.fill(); }
    }
    ctx.restore();
  }
}

/** The places to hold: a ring that fills up while the right side holds it. */
export function drawGoals(ctx: CanvasRenderingContext2D, w: WorldView, cam: Camera) {
  const goals = w.scenario.goals;
  if (!goals?.length) return;
  const cv = ctx.canvas, dpr = cv.width / cv.clientWidth;
  ctx.save();
  goals.forEach((g, i) => {
    const x = (g.x - cam.x) * cam.zoom + cv.width / 2, y = (g.y - cam.y) * cam.zoom + cv.height / 2, r = g.r * cam.zoom;
    const colour = w.factions.find((f) => f.side === g.side)?.color ?? '#ffd24a', done = Math.min(1, (w.goalHeld[i] ?? 0) / g.seconds);
    ctx.lineWidth = 2 * dpr; ctx.strokeStyle = 'rgba(255, 236, 170, 0.8)'; ctx.setLineDash([8 * dpr, 6 * dpr]);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (done > 0) { ctx.lineWidth = 5 * dpr; ctx.strokeStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + done * Math.PI * 2); ctx.stroke(); }
    ctx.font = `600 ${13 * dpr}px Georgia, serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(20, 18, 14, 0.8)'; ctx.fillStyle = '#ffeaaa';
    ctx.strokeText(g.name, x, y - r - 7 * dpr); ctx.fillText(g.name, x, y - r - 7 * dpr);
  });
  ctx.restore();
}
