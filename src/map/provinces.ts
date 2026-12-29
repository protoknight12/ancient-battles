/**
 * Named provinces and regions, Hearts of Iron style.
 *
 * Each province is the area around its seed point: a spot belongs to the
 * nearest seed of the same kind (land or water), measured after the spot is
 * nudged by smooth noise so the borders wander like hand-drawn ones. The same
 * maths runs in the terrain shader (borders) and here (hover, labels), so the
 * two agree. The noise uses an integer hash so the GPU and JavaScript give
 * identical values.
 */
import type { ProvinceMapDef } from '../sim/types';
import type { Terrain } from '../sim/terrain';

export const MAX_PROVINCES = 64;
/** Cells along each side of the grid of nearest seeds (Provinces.near). */
export const NEAR = 256;
/** Size of the noise features that bend the borders, in metres. */
const WARP_SCALE = 160;

function pcg(v: number): number {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
function ihash(ix: number, iy: number, k: number): number {
  return pcg((Math.imul(ix >>> 0, 1597334677) ^ pcg((iy + k) >>> 0)) >>> 0) / 4294967295;
}
function inoise(x: number, y: number, k: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = ihash(ix, iy, k), b = ihash(ix + 1, iy, k), c = ihash(ix, iy + 1, k), d = ihash(ix + 1, iy + 1, k);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

export interface RegionLabel {
  name: string;
  water: boolean;
  /** Points along the label's baseline curve, world metres. */
  path: { x: number; y: number }[];
  /** Cumulative length along `path`. */
  len: number[];
  /** Font size in world metres. */
  font: number;
  /** Extra space between letters, as a fraction of the font size. */
  spacing: number;
}

export const LABEL_FONT = 'Georgia, "Times New Roman", serif';
export const LABEL_SPACING = 0.42;

export class Provinces {
  readonly def: ProvinceMapDef;
  /** Uniform block for the shader: meta (count, wiggle, scale, 0) then x, y, region, water per seed. */
  readonly gpuData = new Float32Array(4 + MAX_PROVINCES * 4);
  /**
   * Which seeds can matter in each cell of a coarse grid: the 4 nearest of the land and then of the water, as rgba bytes
   * (255 = none), two rows of `NEAR` per map row. Saves the shader from trying all 64 for every pixel.
   */
  readonly near = new Uint8Array(NEAR * NEAR * 2 * 4).fill(255);
  readonly regionOf: number[];
  readonly water: boolean[];
  labels: RegionLabel[] = [];
  private wiggle: number;

  constructor(def: ProvinceMapDef, private terrain: Terrain) {
    if (def.provinces.length > MAX_PROVINCES) throw new Error(`At most ${MAX_PROVINCES} provinces per map`);
    this.def = def;
    this.wiggle = def.wiggle ?? 40;
    this.regionOf = def.provinces.map((p) => {
      const r = def.regions.findIndex((rg) => rg.id === p.region);
      if (r < 0) throw new Error(`Province "${p.name}" has unknown region "${p.region}"`);
      return r;
    });
    this.water = this.regionOf.map((r) => !!def.regions[r].water);
    const g = this.gpuData;
    g[0] = def.provinces.length; g[1] = this.wiggle; g[2] = WARP_SCALE;
    def.provinces.forEach((p, i) => {
      g.set([p.x, p.y, this.regionOf[i], this.water[i] ? 1 : 0], 4 + i * 4);
    });
    this.buildNear();
    this.buildLabels();
  }

  private buildNear() {
    const t = this.terrain.def, ps = this.def.provinces;
    const d = new Float64Array(ps.length);
    for (let r = 0; r < NEAR; r++) for (let c = 0; c < NEAR; c++) {
      const [x, y] = this.warp(((c + 0.5) / NEAR) * t.width, ((r + 0.5) / NEAR) * t.height);
      ps.forEach((p, i) => { d[i] = (x - p.x) ** 2 + (y - p.y) ** 2; });
      for (const water of [false, true]) {
        const best: number[] = [];
        for (let i = 0; i < ps.length; i++) {
          if (this.water[i] !== water) continue;
          let k = best.length;
          while (k > 0 && d[best[k - 1]] > d[i]) k--;
          if (k < 4) { best.splice(k, 0, i); if (best.length > 4) best.pop(); }
        }
        this.near.set(best, ((r * 2 + (water ? 1 : 0)) * NEAR + c) * 4);
      }
    }
  }

  private warp(x: number, y: number): [number, number] {
    const px = x / WARP_SCALE, py = y / WARP_SCALE;
    const a = inoise(px, py, 17) * 0.65 + inoise(px * 2.3, py * 2.3, 29) * 0.35;
    const b = inoise(px, py, 41) * 0.65 + inoise(px * 2.3, py * 2.3, 53) * 0.35;
    return [x + (a - 0.5) * 2 * this.wiggle, y + (b - 0.5) * 2 * this.wiggle];
  }

  /** Index of the province at a world point, or -1 (off the map, or no province of that kind). */
  at(x: number, y: number): number {
    const t = this.terrain.def;
    if (x < 0 || y < 0 || x > t.width || y > t.height) return -1;
    const isWater = this.terrain.isWater(x, y);
    const [wx, wy] = this.warp(x, y);
    let best = -1, bd = Infinity;
    const ps = this.def.provinces;
    for (let i = 0; i < ps.length; i++) {
      if (this.water[i] !== isWater) continue;
      const d = (wx - ps[i].x) ** 2 + (wy - ps[i].y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  name(i: number) { return this.def.provinces[i].name; }
  regionName(i: number) { return this.def.regions[this.regionOf[i]].name; }

  /**
   * Fits one curved label per region: the main axis of the region's largest
   * connected piece, bent to follow its middle, sized to fill about 80% of it.
   */
  private buildLabels() {
    const t = this.terrain.def;
    const step = Math.max(t.width, t.height) / 320;
    const cols = Math.ceil(t.width / step), rows = Math.ceil(t.height / step);
    const reg = new Int16Array(cols * rows).fill(-1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const p = this.at((c + 0.5) * step, (r + 0.5) * step);
      if (p >= 0) reg[r * cols + c] = this.regionOf[p];
    }
    const measure = document.createElement('canvas').getContext('2d')!;
    measure.font = `100px ${LABEL_FONT}`;
    const seen = new Uint8Array(cols * rows);
    const best: number[][] = this.def.regions.map(() => []);
    // Largest connected piece of each region.
    for (let s = 0; s < reg.length; s++) {
      if (reg[s] < 0 || seen[s]) continue;
      const id = reg[s], piece: number[] = [], stack = [s];
      seen[s] = 1;
      while (stack.length) {
        const k = stack.pop()!;
        piece.push(k);
        const c = k % cols, r = (k / cols) | 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = c + dc, nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          const n = nr * cols + nc;
          if (!seen[n] && reg[n] === id) { seen[n] = 1; stack.push(n); }
        }
      }
      if (piece.length > best[id].length) best[id] = piece;
    }

    this.labels = [];
    this.def.regions.forEach((rg, ri) => {
      const cells = best[ri];
      if (cells.length < 12) return;
      const xs = cells.map((k) => ((k % cols) + 0.5) * step), ys = cells.map((k) => (((k / cols) | 0) + 0.5) * step);
      const n = cells.length;
      const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
      let sxx = 0, syy = 0, sxy = 0;
      for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      let ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      // Keep text readable: never more than ~60° from horizontal and never upside down.
      let ax = Math.cos(ang), ay = Math.sin(ang);
      if (ax < 0) { ax = -ax; ay = -ay; }
      ang = Math.atan2(ay, ax);
      const lim = Math.PI / 3;
      if (Math.abs(ang) > lim) { ang = Math.sign(ang) * lim; ax = Math.cos(ang); ay = Math.sin(ang); }
      const px = -ay, py = ax;
      const ts = xs.map((x, i) => (x - mx) * ax + (ys[i] - my) * ay);
      const ss = xs.map((x, i) => (x - mx) * px + (ys[i] - my) * py);
      const sorted = [...ts].sort((a, b) => a - b);
      const t0 = sorted[Math.floor(n * 0.04)], t1 = sorted[Math.floor(n * 0.96)];
      const L = t1 - t0;
      if (L <= 0) return;
      // Middle of each slice across the axis, then a least-squares parabola through them.
      const bins = 10;
      const sum = new Float64Array(bins), cnt = new Float64Array(bins);
      for (let i = 0; i < n; i++) {
        const b = Math.floor(((ts[i] - t0) / L) * bins);
        if (b < 0 || b >= bins) continue;
        sum[b] += ss[i]; cnt[b]++;
      }
      const pts: [number, number][] = [];
      for (let b = 0; b < bins; b++) if (cnt[b] >= 3) pts.push([t0 + ((b + 0.5) / bins) * L, sum[b] / cnt[b]]);
      let qa = 0, qb = 0, qc = 0;
      if (pts.length >= 3) [qa, qb, qc] = fitQuadratic(pts);
      // Gentle bends only.
      const sag = Math.abs(qa) * (L / 2) ** 2;
      if (sag > 0.12 * L) qa *= (0.12 * L) / sag;
      const thickness = (n * step * step) / L;

      const name = rg.name.toUpperCase();
      let adv = 0;
      for (const ch of name) adv += measure.measureText(ch).width / 100;
      adv += LABEL_SPACING * (name.length - 1);
      const font = Math.max(step * 1.5, Math.min((0.72 * L) / adv, 0.5 * thickness, L * 0.35));

      const path: { x: number; y: number }[] = [], len: number[] = [];
      const ext = 0.15 * L;
      for (let k = 0; k <= 48; k++) {
        const tt = t0 - ext + ((L + 2 * ext) * k) / 48;
        const s = qa * tt * tt + qb * tt + qc;
        const p = { x: mx + ax * tt + px * s, y: my + ay * tt + py * s };
        len.push(k === 0 ? 0 : len[k - 1] + Math.hypot(p.x - path[k - 1].x, p.y - path[k - 1].y));
        path.push(p);
      }
      this.labels.push({ name, water: !!rg.water, path, len, font, spacing: LABEL_SPACING });
    });
  }
}

function fitQuadratic(pts: [number, number][]): [number, number, number] {
  // Normal equations for s = a t² + b t + c.
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
  for (const [t, y] of pts) {
    const t2 = t * t;
    s0++; s1 += t; s2 += t2; s3 += t2 * t; s4 += t2 * t2;
    y0 += y; y1 += y * t; y2 += y * t2;
  }
  const m = [[s4, s3, s2, y2], [s3, s2, s1, y1], [s2, s1, s0, y0]];
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    if (Math.abs(m[i][i]) < 1e-12) return [0, 0, y0 / s0];
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c];
    }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}
