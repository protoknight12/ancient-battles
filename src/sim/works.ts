/**
 * Fortifications that block the way and can be broken: stone walls, palisades and gates. Each drawn line is cut into
 * short pieces with their own hit points, so a breach is local. Part of Terrain; no browser code.
 */
import type { WorkDef, WorkKind } from './types';

/** Longest piece in metres: two 8 m path-finding cells, so one fallen piece always opens a way through. */
const PIECE = 16;
/** Cell size of the lookup grid in metres. */
const CELL = 32;
/** Two free wall ends this close (metres) have a gateway between them. */
const OPENING = 40;

/** Hit points of one piece, and the share of a man's melee blow that does anything to it. */
export const WORK_STATS: Record<WorkKind, { hp: number; hack: number; width: number }> = {
  wall: { hp: 3000, hack: 0.02, width: 2.4 },
  palisade: { hp: 800, hack: 0.2, width: 1.2 },
  gate: { hp: 600, hack: 0.2, width: 1.6 },
};

export enum WorkState { Standing = 0, Breached = 1, /** A siege tower has put a bridge over it. */ Bridged = 2 }

export interface Piece { kind: WorkKind; x1: number; y1: number; x2: number; y2: number; hp: number; side?: number; name?: string }

/** True if segment a-b crosses segment c-d. */
function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
}

export class Works {
  readonly pieces: Piece[] = [];
  readonly state: Uint8Array;
  /** Bumped whenever a piece falls or is bridged. */
  version = 0;
  private cells = new Map<number, number[]>();
  /** Middles of the gateways left open between two lines (free ends facing each other within OPENING metres). */
  private openings: [number, number][] = [];

  constructor(defs: WorkDef[] = []) {
    for (const d of defs) {
      const n = Math.max(1, Math.ceil(Math.hypot(d.x2 - d.x1, d.y2 - d.y1) / PIECE));
      for (let i = 0; i < n; i++) {
        this.pieces.push({
          kind: d.kind, hp: d.hp ?? WORK_STATS[d.kind].hp, side: d.side, name: d.name,
          x1: d.x1 + ((d.x2 - d.x1) * i) / n, y1: d.y1 + ((d.y2 - d.y1) * i) / n,
          x2: d.x1 + ((d.x2 - d.x1) * (i + 1)) / n, y2: d.y1 + ((d.y2 - d.y1) * (i + 1)) / n,
        });
      }
    }
    this.state = new Uint8Array(this.pieces.length);
    const ends = defs.flatMap((d, k) => [{ k, x: d.x1, y: d.y1 }, { k, x: d.x2, y: d.y2 }]);
    const free = ends.filter((a) => !ends.some((b) => b.k !== a.k && Math.hypot(a.x - b.x, a.y - b.y) < 2));
    free.forEach((a, i) => {
      for (const b of free.slice(i + 1)) if (a.k !== b.k && Math.hypot(a.x - b.x, a.y - b.y) < OPENING) this.openings.push([(a.x + b.x) / 2, (a.y + b.y) / 2]);
    });
    this.pieces.forEach((p, i) => {
      for (let cy = Math.floor((Math.min(p.y1, p.y2) - 4) / CELL); cy <= Math.floor((Math.max(p.y1, p.y2) + 4) / CELL); cy++) {
        for (let cx = Math.floor((Math.min(p.x1, p.x2) - 4) / CELL); cx <= Math.floor((Math.max(p.x1, p.x2) + 4) / CELL); cx++) {
          const k = cy * 4096 + cx;
          let l = this.cells.get(k);
          if (!l) this.cells.set(k, (l = []));
          l.push(i);
        }
      }
    });
  }

  get any() { return this.pieces.length > 0; }

  standing(i: number) { return this.state[i] === WorkState.Standing; }

  /** Pieces (standing or not) within a few metres of (x, y). */
  near(x: number, y: number): readonly number[] | undefined {
    return this.cells.get(Math.floor(y / CELL) * 4096 + Math.floor(x / CELL));
  }

  /** True if a standing piece crosses the short segment a-b (a few metres at most). */
  blocks(ax: number, ay: number, bx: number, by: number): boolean {
    const l = this.near(ax, ay);
    if (!l) return false;
    for (const i of l) {
      const p = this.pieces[i];
      if (this.state[i] === WorkState.Standing && crosses(ax, ay, bx, by, p.x1, p.y1, p.x2, p.y2)) return true;
    }
    return false;
  }

  /** The first standing piece on the straight line from a to b (any length), or -1. */
  between(ax: number, ay: number, bx: number, by: number): number {
    let best = -1, bd = Infinity;
    this.pieces.forEach((p, i) => {
      if (this.state[i] !== WorkState.Standing || !crosses(ax, ay, bx, by, p.x1, p.y1, p.x2, p.y2)) return;
      const d = ((p.x1 + p.x2) / 2 - ax) ** 2 + ((p.y1 + p.y2) / 2 - ay) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  mid(i: number): [number, number] {
    const p = this.pieces[i];
    return [(p.x1 + p.x2) / 2, (p.y1 + p.y2) / 2];
  }

  /** The nearest way through (gateway, breach or bridge) within `max` metres, or null. */
  gap(x: number, y: number, max: number): [number, number] | null {
    let best: [number, number] | null = null, bd = max * max;
    for (let i = 0; i < this.pieces.length; i++) {
      if (this.state[i] === WorkState.Standing) continue;
      const m = this.mid(i), d = (m[0] - x) ** 2 + (m[1] - y) ** 2;
      if (d < bd) { bd = d; best = m; }
    }
    for (const m of this.openings) {
      const d = (m[0] - x) ** 2 + (m[1] - y) ** 2;
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
}
