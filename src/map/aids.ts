/** Helps for reading the map: a small overview map, a scale bar, the height colours, and arrows for the marches. */
import type { Camera } from '../gpu/renderer';
import type { WorldView } from '../sim/view';
import type { Scenario } from '../sim/types';
import { tr } from '../i18n';

/** The height colours of the map; keep in step with `ramp` in gpu/shaders.ts. */
const RAMP: [number, number, number, number][] = [
  [0, 0.45, 0.62, 0.36], [20, 0.55, 0.70, 0.40], [80, 0.71, 0.78, 0.47], [200, 0.86, 0.84, 0.55], [400, 0.88, 0.75, 0.48],
  [700, 0.78, 0.60, 0.40], [1000, 0.62, 0.47, 0.36], [1500, 0.62, 0.58, 0.56], [2200, 0.96, 0.96, 0.97]];
function ramp(h: number): [number, number, number] {
  let k = 1;
  while (k < RAMP.length - 1 && h > RAMP[k][0]) k++;
  const a = RAMP[k - 1], b = RAMP[k], t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
  return [0, 1, 2].map((i) => (a[i + 1] + (b[i + 1] - a[i + 1]) * t) * 255) as [number, number, number];
}

const el = (cls: string, text = '') => { const e = document.createElement('div'); e.className = cls; e.textContent = text; return e; };

export class MapAids {
  private mini = document.createElement('canvas');
  private base: HTMLCanvasElement | null = null;
  private scaleText = el('');
  private scaleLine = document.createElement('i');
  private heights = el('aid-box aid-heights');
  private w = 0; private h = 0;
  on = true;

  /** `look(x, y)`: the person points at a place on the small map (world metres). */
  constructor(private root: HTMLElement, look: (x: number, y: number) => void) {
    this.mini.id = 'mini';
    const scale = el('aid-box aid-scale');
    scale.append(this.scaleText, this.scaleLine);
    const col = el('aid-col');
    col.append(this.heights, scale);
    root.append(this.mini, col);
    const go = (e: PointerEvent) => {
      const b = this.mini.getBoundingClientRect();
      look(((e.clientX - b.left) / b.width) * this.w, ((e.clientY - b.top) / b.height) * this.h);
    };
    this.mini.addEventListener('pointerdown', (e) => { this.mini.setPointerCapture(e.pointerId); go(e); });
    this.mini.addEventListener('pointermove', (e) => { if (e.buttons) go(e); });
  }

  /** `rampOf` turns a height above the sea into the number the map's colours use (Renderer.tint). */
  load(sc: Scenario, tint: { base: number; scale: number }) {
    const t = sc.terrain;
    this.w = t.width; this.h = t.height;
    const small = window.innerWidth <= 760, k = Math.min((small ? 104 : 170) / t.width, (small ? 90 : 130) / t.height);
    const W = Math.max(30, Math.round(t.width * k)), H = Math.max(24, Math.round(t.height * k));
    const base = this.base = document.createElement('canvas');
    base.width = W * 2; base.height = H * 2;
    const ctx = base.getContext('2d')!, img = ctx.createImageData(W * 2, H * 2);
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y < H * 2; y++) for (let x = 0; x < W * 2; x++) {
      const c = Math.round((x / (W * 2 - 1)) * (t.cols - 1)), r = Math.round((y / (H * 2 - 1)) * (t.rows - 1)), i = r * t.cols + c;
      const at = (rr: number, cc: number) => t.elevation[Math.min(t.rows - 1, Math.max(0, rr)) * t.cols + Math.min(t.cols - 1, Math.max(0, cc))];
      const h = t.elevation[i] - t.seaLevel;
      if (h >= 0) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
      let [R, G, B] = h < 0 ? (t.frozen ? [214, 230, 238] : [84, 140, 176]) : ramp((h - tint.base) * tint.scale);
      if (h >= 0) {
        const cell = (t.width / (t.cols - 1)) * (t.mapScale ?? 1), step = Math.max(1, Math.round(t.cols / W / 2));
        const s = 1 - Math.max(-0.35, Math.min(0.35, ((at(r + step, c + step) - at(r - step, c - step)) / (2.8 * step * cell)) * 1.4));
        R *= s; G *= s; B *= s;
      }
      const o = (y * W * 2 + x) * 4;
      img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.mini.width = W * 2; this.mini.height = H * 2;
    this.mini.style.width = W + 'px'; this.mini.style.height = H + 'px';
    // The height colours, highest on top. Flat maps have nothing to explain.
    this.heights.replaceChildren();
    if (hi - lo > 3) {
      const bar = el('bar-h'), nums = el('nums');
      const stops = Array.from({ length: 9 }, (_, i) => { const h = hi - ((hi - lo) * i) / 8; return `rgb(${ramp((h - tint.base) * tint.scale).map(Math.round).join()}) ${(i / 8) * 100}%`; });
      bar.style.background = `linear-gradient(${stops.join()})`;
      for (const h of [hi, (hi + lo) / 2, lo]) nums.append(el('', tr('{0} m', Math.round(h + Math.max(0, t.seaLevel)).toLocaleString())));
      this.heights.append(bar, nums);
      this.heights.title = tr('Height above the sea');
    }
    this.heights.classList.toggle('hidden', hi - lo <= 3);
  }

  update(world: WorldView, cam: Camera, view: HTMLCanvasElement, hidden: boolean) {
    this.root.classList.toggle('hidden', !this.on || hidden);
    if (!this.on || hidden || !this.base) return;
    const dpr = view.width / view.clientWidth, real = world.terrain.def.mapScale ?? 1;
    // The longest round distance that fits in 110 px.
    const max = (110 * dpr * real) / cam.zoom, p = 10 ** Math.floor(Math.log10(max)), n = [5, 2, 1].find((v) => v * p <= max)! * p;
    this.scaleLine.style.width = `${(n / real) * cam.zoom / dpr}px`;
    this.scaleText.textContent = n >= 1000 ? tr('{0} km', n / 1000) : tr('{0} m', n);
    const ctx = this.mini.getContext('2d')!, W = this.mini.width, H = this.mini.height, k = W / this.w;
    ctx.drawImage(this.base, 0, 0);
    for (const r of world.regiments) {
      if (!r.arrived || r.alive === 0) continue;
      ctx.fillStyle = world.factions[r.faction].color; ctx.strokeStyle = '#14120e'; ctx.lineWidth = 1;
      const s = 7;
      ctx.globalAlpha = r.routed || r.surrendered ? 0.45 : 1;
      ctx.fillRect(r.cx * k - s / 2, r.cy * k - s / 2, s, s); ctx.strokeRect(r.cx * k - s / 2, r.cy * k - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    const vw = view.width / cam.zoom, vh = view.height / cam.zoom;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.strokeRect((cam.x - vw / 2) * k, (cam.y - vh / 2) * (H / this.h), vw * k, vh * (H / this.h));
  }
}

export type ArrowMode = 'off' | 'past' | 'plan' | 'both';
interface Track { name: string; regs: number[]; pts: { t: number; x: number; y: number }[] }

/** Arrows for the marches: one for each division, or for each regiment in a battle without divisions. */
export class Marches {
  mode: ArrowMode = 'off';
  private tracks: Track[] = [];

  load(sc: Scenario, w: WorldView) {
    const groups = new Map<string, Track>();
    w.regiments.forEach((r, i) => {
      if (r.type.static || r.type.jet) return;
      const key = r.def.division ?? '\u0000' + r.def.name;
      const g = groups.get(key) ?? { name: key, regs: [], pts: [] };
      g.regs.push(i); groups.set(key, g);
    });
    this.tracks = [...groups.values()];
    void sc;
  }

  private centre(g: Track, w: WorldView) {
    let x = 0, y = 0, n = 0;
    for (const i of g.regs) { const r = w.regiments[i]; if (r.arrived && r.alive) { x += r.cx * r.alive; y += r.cy * r.alive; n += r.alive; } }
    return n ? { x: x / n, y: y / n } : null;
  }

  /** Note where everybody is. Call a few times a second; after a jump back the later part is forgotten. */
  note(w: WorldView) {
    for (const g of this.tracks) {
      while (g.pts.length && g.pts[g.pts.length - 1].t > w.time) g.pts.pop();
      const last = g.pts[g.pts.length - 1];
      if (last && w.time - last.t < 3) continue;
      const c = this.centre(g, w);
      if (c) g.pts.push({ t: w.time, ...c });
    }
  }

  draw(ctx: CanvasRenderingContext2D, w: WorldView, cam: Camera) {
    if (this.mode === 'off') return;
    const cv = ctx.canvas, dpr = cv.width / cv.clientWidth;
    const sx = (x: number) => (x - cam.x) * cam.zoom + cv.width / 2, sy = (y: number) => (y - cam.y) * cam.zoom + cv.height / 2;
    const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * cam.zoom;
    for (const g of this.tracks) {
      const now = this.centre(g, w);
      if (!now) continue;
      const colour = w.factions[w.regiments[g.regs[0]].faction].color;
      if (this.mode !== 'plan') {
        // Keep only points a fair way apart: men who mill about leave no scribble.
        const pts = [g.pts[0] ?? now];
        for (const p of g.pts) if (far(p, pts[pts.length - 1]) > 34 * dpr) pts.push(p);
        if (far(now, pts[pts.length - 1]) > 12 * dpr) pts.push({ t: w.time, ...now });
        if (pts.length > 1 && far(pts[0], now) > 40 * dpr) arrow(ctx, pts.map((p) => [sx(p.x), sy(p.y)]), colour, dpr, false);
      }
      if (this.mode !== 'past') {
        const pts = [now];
        // The plan of the largest regiment stands for the whole division.
        const r = g.regs.map((i) => w.regiments[i]).filter((v) => v.arrived && v.alive).sort((a, b) => b.initial - a.initial).find((v) => !v.def.follow) ?? w.regiments[g.regs[0]];
        if (r.routed || r.surrendered) continue;
        const done = (r.def.orders ?? []).filter((o) => o.at <= w.time);
        const next = (r.def.orders ?? []).filter((o) => o.at > w.time);
        const place = (o: { waypoint?: { x: number; y: number }; target?: string }) => {
          const foe = o.target ? w.regiments.find((v) => v.def.name === o.target) : undefined;
          return o.waypoint ?? (foe && { x: foe.cx, y: foe.cy });
        };
        const current = done.length ? place(done[done.length - 1]) : r.def.waypoint;
        const off = { x: now.x - r.cx, y: now.y - r.cy };
        for (const p of [current, ...next.map(place)]) if (p) { const q = { x: p.x + off.x, y: p.y + off.y }; if (far(q, pts[pts.length - 1]) > 40 * dpr) pts.push(q); }
        if (pts.length > 1) arrow(ctx, pts.map((p) => [sx(p.x), sy(p.y)]), colour, dpr, true);
      }
    }
  }
}

/** A tapering arrow through the points (screen pixels); a plan is an outline with a dashed edge. */
function arrow(ctx: CanvasRenderingContext2D, raw: number[][], colour: string, dpr: number, plan: boolean) {
  // Round the corners off (Chaikin).
  let p = raw;
  for (let k = 0; k < 2 && p.length > 2; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      if (i > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  const len = [0];
  for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const total = len[len.length - 1], head = Math.min(20 * dpr, total * 0.4), W = 5.5 * dpr;
  const left: number[][] = [], right: number[][] = [];
  let end = p[p.length - 1], dir = [1, 0];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    let at = p[i];
    const last = len[i] >= total - head;
    if (last) { const s = p[Math.max(0, i - 1)], k = i ? (total - head - len[i - 1]) / (len[i] - len[i - 1] || 1) : 0; at = [s[0] + (p[i][0] - s[0]) * k, s[1] + (p[i][1] - s[1]) * k]; }
    const w = W * (0.35 + 0.65 * Math.min(1, len[i] / total));
    left.push([at[0] - dir[1] * w, at[1] + dir[0] * w]); right.push([at[0] + dir[1] * w, at[1] - dir[0] * w]);
    if (last) { end = at; break; }
  }
  const tip = p[p.length - 1], tl = Math.hypot(tip[0] - end[0], tip[1] - end[1]) || 1, d = [(tip[0] - end[0]) / tl, (tip[1] - end[1]) / tl], hw = 12 * dpr;
  ctx.beginPath();
  left.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
  ctx.lineTo(end[0] - d[1] * hw, end[1] + d[0] * hw); ctx.lineTo(tip[0], tip[1]); ctx.lineTo(end[0] + d[1] * hw, end[1] - d[0] * hw);
  for (const q of right.reverse()) ctx.lineTo(q[0], q[1]);
  ctx.closePath();
  ctx.save();
  ctx.fillStyle = colour; ctx.globalAlpha = plan ? 0.22 : 0.6; ctx.fill();
  ctx.globalAlpha = 0.95; ctx.lineWidth = (plan ? 2 : 1.2) * dpr;
  if (plan) ctx.setLineDash([7 * dpr, 5 * dpr]);
  ctx.strokeStyle = plan ? colour : '#14120e'; ctx.stroke();
  ctx.restore();
}
