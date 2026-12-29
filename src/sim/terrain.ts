import { GROUND, type TerrainDef } from './types';
import { Works, WorkState } from './works';

/** Water shallower than this can be waded. */
export const FORD_DEPTH = 1.1;
/** Smallest navigation grid cell in metres; big maps use coarser cells (see Terrain.nav). */
const NAV_MIN = 8;
/** House grid cell in metres. */
const SOLID = 2;
/** Trench cover grid cell in metres. */
const COVER = 4;

/** Heightmap queries, the breakable-ice grid, and regiment path finding. */
export class Terrain {
  readonly def: TerrainDef;
  readonly cellW: number;
  readonly cellH: number;
  readonly maxSlope: number;
  /** Ice grid: 1 = intact ice / land, 0 = broken (open water). */
  readonly iceCell: number;
  readonly iceCols: number;
  readonly iceRows: number;
  readonly ice: Uint8Array;
  readonly iceLoad: Float32Array;
  iceDirty = true;
  /** Per heightmap cell: 1 = too steep to climb. */
  private steep: Uint8Array;
  /** Coarse navigation grid: 0 = open, 1 = blocked. */
  readonly navCols: number;
  readonly navRows: number;
  private nav: Uint8Array;
  /** The navigation grid without the works. */
  private baseNav: Uint8Array;
  /** Navigation cell size in metres: 8 m, coarser on very large maps so path finding stays fast. */
  readonly navCell: number;
  /** Trench cover: 1 where a man stands in or just behind a trench. */
  readonly coverCols: number;
  private cover: Uint8Array | null = null;
  private wire = new Set<number>();
  /** 1 where a house stands (cells of SOLID metres), or null when the map has none. */
  private solid: Uint8Array | null = null;
  private readonly solidCols: number;
  /** Walls, palisades and gates, which can be breached. */
  readonly works: Works;

  constructor(def: TerrainDef) {
    this.def = def;
    this.cellW = def.width / (def.cols - 1);
    this.cellH = def.height / (def.rows - 1);
    this.maxSlope = def.maxSlope ?? 0.6;
    // Only frozen maps need a fine ice grid.
    this.iceCell = def.frozen ? 4 : 64;
    this.iceCols = Math.ceil(def.width / this.iceCell);
    this.iceRows = Math.ceil(def.height / this.iceCell);
    this.ice = new Uint8Array(this.iceCols * this.iceRows).fill(1);
    this.iceLoad = new Float32Array(this.iceCols * this.iceRows);

    const { cols, rows, elevation: e } = def;
    const scale = def.mapScale ?? 1; // heights are real metres; horizontal distances on a scaled map are not
    this.steep = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const l = e[r * cols + Math.max(0, c - 1)], rr = e[r * cols + Math.min(cols - 1, c + 1)];
        const u = e[Math.max(0, r - 1) * cols + c], d = e[Math.min(rows - 1, r + 1) * cols + c];
        const gx = (rr - l) / (2 * this.cellW * scale), gy = (d - u) / (2 * this.cellH * scale);
        if (Math.hypot(gx, gy) > this.maxSlope) this.steep[r * cols + c] = 1;
      }
    }

    this.solidCols = Math.ceil(def.width / SOLID);
    if (def.buildings?.length) {
      const rowsS = Math.ceil(def.height / SOLID);
      this.solid = new Uint8Array(this.solidCols * rowsS);
      for (const b of def.buildings) {
        const co = Math.cos(b.rot ?? 0), si = Math.sin(b.rot ?? 0), reach = Math.hypot(b.w, b.h) / 2 + SOLID;
        for (let r = Math.max(0, Math.floor((b.y - reach) / SOLID)); r <= Math.min(rowsS - 1, Math.floor((b.y + reach) / SOLID)); r++) {
          for (let c = Math.max(0, Math.floor((b.x - reach) / SOLID)); c <= Math.min(this.solidCols - 1, Math.floor((b.x + reach) / SOLID)); c++) {
            const dx = (c + 0.5) * SOLID - b.x, dy = (r + 0.5) * SOLID - b.y;
            if (Math.abs(dx * co + dy * si) < b.w / 2 && Math.abs(dy * co - dx * si) < b.h / 2) this.solid[r * this.solidCols + c] = 1;
          }
        }
      }
    }

    const NAV = (this.navCell = Math.max(NAV_MIN, Math.ceil(Math.sqrt((def.width * def.height) / 300000))));
    this.navCols = Math.ceil(def.width / NAV);
    this.navRows = Math.ceil(def.height / NAV);
    this.nav = new Uint8Array(this.navCols * this.navRows);
    for (let r = 0; r < this.navRows; r++) {
      for (let c = 0; c < this.navCols; c++) {
        // A nav cell is open if most of its sample points are walkable.
        let open = 0;
        for (let k = 0; k < 9; k++) {
          const x = (c + 0.17 + (k % 3) * 0.33) * NAV, y = (r + 0.17 + Math.floor(k / 3) * 0.33) * NAV;
          if (this.walkable(x, y)) open++;
        }
        this.nav[r * this.navCols + c] = open >= 5 ? 0 : 1;
      }
    }
    // Walls block the nav cells they cross.
    for (const [x1, y1, x2, y2] of def.walls ?? []) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      for (let d = 0; d <= len; d += 2) {
        const x = x1 + ((x2 - x1) * d) / len, y = y1 + ((y2 - y1) * d) / len;
        const c = Math.floor(x / NAV), r = Math.floor(y / NAV);
        if (c >= 0 && r >= 0 && c < this.navCols && r < this.navRows) this.nav[r * this.navCols + c] = 1;
      }
    }
    this.works = new Works(def.works);
    this.baseNav = this.nav.slice();
    this.blockWorks();
    // Trenches and sandbags give cover within a few metres of their line.
    this.coverCols = Math.ceil(def.width / COVER) + 1;
    for (const [x1, y1, x2, y2] of def.wire ?? []) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      for (let d = 0; d <= len; d += 2) {
        const x = x1 + ((x2 - x1) * d) / len, y = y1 + ((y2 - y1) * d) / len;
        this.wire.add(Math.floor(y / COVER) * this.coverCols + Math.floor(x / COVER));
      }
    }
    const dugIn = [...(def.trenches ?? []), ...(def.sandbags ?? [])];
    if (dugIn.length) {
      const coverRows = Math.ceil(def.height / COVER) + 1;
      this.cover = new Uint8Array(this.coverCols * coverRows);
      for (const [x1, y1, x2, y2] of dugIn) {
        const len = Math.hypot(x2 - x1, y2 - y1);
        for (let d = 0; d <= len; d += 2) {
          const x = x1 + ((x2 - x1) * d) / len, y = y1 + ((y2 - y1) * d) / len;
          for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
            const c = Math.floor(x / COVER) + ox, r = Math.floor(y / COVER) + oy;
            if (c >= 0 && r >= 0 && c < this.coverCols && r < coverRows) this.cover[r * this.coverCols + c] = 1;
          }
        }
      }
    }
  }

  /** Path-finding cells the standing works cross are blocked. */
  private blockWorks() {
    const NAV = this.navCell;
    this.nav.set(this.baseNav);
    this.works.pieces.forEach((p, i) => {
      if (!this.works.standing(i)) return;
      const len = Math.hypot(p.x2 - p.x1, p.y2 - p.y1);
      for (let d = 0; d <= len; d += 2) {
        const c = Math.floor((p.x1 + ((p.x2 - p.x1) * d) / len) / NAV), r = Math.floor((p.y1 + ((p.y2 - p.y1) * d) / len) / NAV);
        if (c >= 0 && r >= 0 && c < this.navCols && r < this.navRows) this.nav[r * this.navCols + c] = 1;
      }
    });
    // A way through always stays a way through, however the pieces fall across the grid.
    this.works.pieces.forEach((_, i) => {
      if (this.works.standing(i)) return;
      const [mx, my] = this.works.mid(i);
      for (let r = Math.floor((my - 5) / NAV); r <= Math.floor((my + 5) / NAV); r++) {
        for (let c = Math.floor((mx - 5) / NAV); c <= Math.floor((mx + 5) / NAV); c++) {
          if (c >= 0 && r >= 0 && c < this.navCols && r < this.navRows) this.nav[r * this.navCols + c] = this.baseNav[r * this.navCols + c];
        }
      }
    });
  }

  /** Breach or bridge a piece of wall, palisade or gate. */
  openWork(i: number, how: WorkState) {
    if (!this.works.standing(i)) return;
    this.works.state[i] = how;
    this.works.version++;
    this.blockWorks();
  }

  /** Puts the ice and the walls back as they were (a jump back in time). */
  restore(ice: Uint8Array, works: Uint8Array, hp: number[]) {
    this.ice.set(ice);
    this.iceDirty = true;
    if (!this.works.any) return;
    this.works.state.set(works);
    this.works.pieces.forEach((p, i) => { p.hp = hp[i]; });
    this.works.version++;
    this.blockWorks();
  }

  /** True if (x,y) is tangled in barbed wire. */
  inWire(x: number, y: number): boolean {
    return this.wire.size > 0 && this.wire.has(Math.floor(y / COVER) * this.coverCols + Math.floor(x / COVER));
  }

  /** True if (x,y) is in or right behind a trench. */
  inTrench(x: number, y: number): boolean {
    if (!this.cover) return false;
    const c = Math.floor(x / COVER), r = Math.floor(y / COVER);
    return c >= 0 && r >= 0 && c < this.coverCols && this.cover[r * this.coverCols + c] === 1;
  }

  heightAt(x: number, y: number): number {
    const d = this.def;
    const fx = Math.min(Math.max(x / this.cellW, 0), d.cols - 1.001);
    const fy = Math.min(Math.max(y / this.cellH, 0), d.rows - 1.001);
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const e = d.elevation, c = d.cols;
    const a = e[iy * c + ix], b = e[iy * c + ix + 1];
    const cc = e[(iy + 1) * c + ix], dd = e[(iy + 1) * c + ix + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + dd * tx) * ty;
  }

  /** Slope vector (dh/dx, dh/dy). */
  gradient(x: number, y: number): [number, number] {
    const s = 1.5;
    return [
      (this.heightAt(x + s, y) - this.heightAt(x - s, y)) / (2 * s),
      (this.heightAt(x, y + s) - this.heightAt(x, y - s)) / (2 * s),
    ];
  }

  isWater(x: number, y: number): boolean {
    return this.heightAt(x, y) < this.def.seaLevel;
  }

  depth(x: number, y: number): number {
    return Math.max(0, this.def.seaLevel - this.heightAt(x, y));
  }

  /** What covers the ground here (GROUND). */
  groundAt(x: number, y: number): number {
    const g = this.def.ground;
    if (!g) return 0;
    const c = Math.min(this.def.cols - 1, Math.max(0, Math.round(x / this.cellW)));
    return g[Math.min(this.def.rows - 1, Math.max(0, Math.round(y / this.cellH))) * this.def.cols + c];
  }

  /** How forest, marsh and roads change the pace. `heavy` = horses and vehicles. */
  pace(x: number, y: number, heavy: boolean): number {
    const g = this.groundAt(x, y);
    return g === GROUND.forest ? (heavy ? 0.45 : 0.75) : g === GROUND.marsh ? (heavy ? 0.35 : 0.5) : g === GROUND.road || g === GROUND.bridge ? 1.2 : 1;
  }

  iceIndex(x: number, y: number): number {
    const cx = Math.min(this.iceCols - 1, Math.max(0, Math.floor(x / this.iceCell)));
    const cy = Math.min(this.iceRows - 1, Math.max(0, Math.floor(y / this.iceCell)));
    return cy * this.iceCols + cx;
  }

  onIce(x: number, y: number): boolean {
    return !!this.def.frozen && this.isWater(x, y) && this.ice[this.iceIndex(x, y)] === 1;
  }

  private isSteep(x: number, y: number): boolean {
    const c = Math.min(this.def.cols - 1, Math.max(0, Math.round(x / this.cellW)));
    const r = Math.min(this.def.rows - 1, Math.max(0, Math.round(y / this.cellH)));
    return this.steep[r * this.def.cols + c] === 1;
  }

  /** True where a unit can stand: not a cliff, and land, a ford or intact ice. */
  walkable(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x > this.def.width || y > this.def.height) return false;
    if (this.solid && this.solid[Math.floor(y / SOLID) * this.solidCols + Math.floor(x / SOLID)] === 1) return false;
    if (this.def.ground && this.groundAt(x, y) === GROUND.bridge) return true;
    const d = this.depth(x, y);
    if (d > FORD_DEPTH) return !!this.def.frozen && this.ice[this.iceIndex(x, y)] === 1;
    return !this.isSteep(x, y);
  }

  private navOpen(c: number, r: number) {
    return c >= 0 && r >= 0 && c < this.navCols && r < this.navRows && this.nav[r * this.navCols + c] === 0;
  }

  /** True if a straight walk from a to b stays on open nav cells. */
  lineClear(ax: number, ay: number, bx: number, by: number): boolean {
    const d = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(d / (this.navCell * 0.5));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!this.navOpen(Math.floor((ax + (bx - ax) * t) / this.navCell), Math.floor((ay + (by - ay) * t) / this.navCell))) return false;
    }
    return true;
  }

  private nearestOpen(c: number, r: number): [number, number] {
    if (this.navOpen(c, r)) return [c, r];
    for (let rad = 1; rad < 40; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        if (this.navOpen(c + dx, r + dy)) return [c + dx, r + dy];
      }
    }
    return [c, r];
  }

  /**
   * A* on the nav grid. Returns world waypoints (string-pulled), excluding the
   * start, or null when no route exists.
   */
  findPath(ax: number, ay: number, bx: number, by: number): { x: number; y: number }[] | null {
    if (this.lineClear(ax, ay, bx, by)) return [{ x: bx, y: by }];
    const W = this.navCols, H = this.navRows, NAV = this.navCell;
    const [sc, sr] = this.nearestOpen(Math.floor(ax / NAV), Math.floor(ay / NAV));
    const [gc, gr] = this.nearestOpen(Math.floor(bx / NAV), Math.floor(by / NAV));
    const start = sr * W + sc, goal = gr * W + gc;
    const g = new Float32Array(W * H).fill(Infinity);
    const from = new Int32Array(W * H).fill(-1);
    const closed = new Uint8Array(W * H);
    const heapF: number[] = [], heapI: number[] = [];
    const push = (f: number, i: number) => {
      heapF.push(f); heapI.push(i);
      let k = heapF.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heapF[p] <= heapF[k]) break;
        [heapF[p], heapF[k]] = [heapF[k], heapF[p]]; [heapI[p], heapI[k]] = [heapI[k], heapI[p]];
        k = p;
      }
    };
    const pop = () => {
      const i = heapI[0];
      const lf = heapF.pop()!, li = heapI.pop()!;
      if (heapF.length) {
        heapF[0] = lf; heapI[0] = li;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < heapF.length && heapF[l] < heapF[m]) m = l;
          if (r < heapF.length && heapF[r] < heapF[m]) m = r;
          if (m === k) break;
          [heapF[m], heapF[k]] = [heapF[k], heapF[m]]; [heapI[m], heapI[k]] = [heapI[k], heapI[m]];
          k = m;
        }
      }
      return i;
    };
    const hdist = (i: number) => Math.hypot((i % W) - gc, Math.floor(i / W) - gr);
    g[start] = 0;
    push(hdist(start), start);
    let found = false, iter = 0;
    while (heapF.length && iter++ < 80000) {
      const cur = pop();
      if (closed[cur]) continue;
      if (cur === goal) { found = true; break; }
      closed[cur] = 1;
      const cc = cur % W, cr = Math.floor(cur / W);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nc = cc + dx, nr = cr + dy;
        if (!this.navOpen(nc, nr)) continue;
        if (dx && dy && (!this.navOpen(cc + dx, cr) || !this.navOpen(cc, cr + dy))) continue;
        const ni = nr * W + nc;
        const ng = g[cur] + (dx && dy ? 1.4142 : 1);
        if (ng < g[ni]) { g[ni] = ng; from[ni] = cur; push(ng + hdist(ni), ni); }
      }
    }
    if (!found) return null;
    const cells: number[] = [];
    for (let i = goal; i !== -1 && i !== start; i = from[i]) cells.push(i);
    cells.reverse();
    const pts = cells.map((i) => ({ x: ((i % W) + 0.5) * NAV, y: (Math.floor(i / W) + 0.5) * NAV }));
    pts.push({ x: bx, y: by });
    const out: { x: number; y: number }[] = [];
    let px = ax, py = ay, k = 0;
    while (k < pts.length) {
      let far = k;
      for (let j = pts.length - 1; j > k; j--) if (this.lineClear(px, py, pts[j].x, pts[j].y)) { far = j; break; }
      out.push(pts[far]);
      px = pts[far].x; py = pts[far].y;
      k = far + 1;
    }
    return out;
  }

  /** Free distance to each side of (x,y), across `facing`, up to maxHalf. */
  freeSpan(x: number, y: number, facing: number, maxHalf: number): [number, number] {
    const rx = -Math.sin(facing), ry = Math.cos(facing);
    let left = 0, right = 0;
    for (let d = 2; d <= maxHalf; d += 2) { if (!this.walkable(x - rx * d, y - ry * d) || this.works.blocks(x - rx * (d - 2), y - ry * (d - 2), x - rx * d, y - ry * d)) break; left = d; }
    for (let d = 2; d <= maxHalf; d += 2) { if (!this.walkable(x + rx * d, y + ry * d) || this.works.blocks(x + rx * (d - 2), y + ry * (d - 2), x + rx * d, y + ry * d)) break; right = d; }
    return [left, right];
  }
}
