/** The automatic camera: finds where the fighting is, stays there for a while, then shows the whole field again. */
import type { WorldView } from '../sim/view';
import { State } from '../sim/world';

export interface Shot { x: number; y: number; /** Metres that must be visible. */ span: [number, number] }

export class Director {
  on = false;
  private shot: Shot | null = null;
  private left = 0;
  private count = 0;
  private last = -1;

  start() { this.on = true; this.shot = null; this.left = 0; this.count = 0; }

  /** The shot to move towards. `dt` is real seconds. */
  next(w: WorldView, dt: number): Shot | null {
    this.left -= dt;
    if (this.shot && this.left > 0) {
      // Go along with the men in view.
      const r = w.regiments[this.last];
      if (r && this.count % 3 !== 0 && r.alive) { this.shot.x = r.cx; this.shot.y = r.cy; }
      return this.shot;
    }
    const here = w.regiments.filter((r) => r.arrived && r.alive && !r.type.jet);
    if (!here.length) return this.shot;
    const all = this.wide(here);
    this.count++;
    // Every third shot is the whole field, so that nobody loses the thread.
    if (this.count % 3 === 0 || this.count === 1) { this.shot = all; this.left = 6; this.last = -1; this.count = this.count === 1 ? 3 : this.count; return this.shot; }
    let best = -1, top = 0;
    for (const r of here) {
      if (r.routed && !r.engaged) continue;
      let near = Infinity;
      for (const o of here) if (o.side !== r.side && !o.routed) near = Math.min(near, Math.hypot(o.cx - r.cx, o.cy - r.cy));
      // Hand-to-hand fighting first, then those about to meet; not the same men twice in a row.
      const score = (r.engaged * 3 + (r.charging ? 20 : 0) + (r.def.commander ? 6 : 0) + 400 * Math.sqrt(r.initial) / (near + 60)) * (r.index === this.last ? 0.2 : 1);
      if (score > top) { top = score; best = r.index; }
    }
    if (best < 0) { this.shot = all; this.left = 6; return this.shot; }
    const r = w.regiments[best];
    this.last = best;
    const size = Math.max(70, 2.2 * Math.hypot(...this.extent(w, best)));
    this.shot = { x: r.cx, y: r.cy, span: [size * 1.5, size] };
    this.left = 9;
    return this.shot;
  }

  private extent(w: WorldView, i: number): [number, number] {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const u of w.regiments[i].units) if (w.state[u] === State.Active) { x0 = Math.min(x0, w.x[u]); x1 = Math.max(x1, w.x[u]); y0 = Math.min(y0, w.y[u]); y1 = Math.max(y1, w.y[u]); }
    return x1 >= x0 ? [x1 - x0, y1 - y0] : [40, 40];
  }

  private wide(rs: WorldView['regiments'][number][]): Shot {
    const xs = rs.map((r) => r.cx), ys = rs.map((r) => r.cy);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, span: [Math.max(200, (x1 - x0) * 1.25), Math.max(140, (y1 - y0) * 1.35)] };
  }
}
