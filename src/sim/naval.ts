/**
 * Naval combat. A ship is one circle of a regiment (a squadron) with a `ship` entry on its unit type. Ships are long
 * hulls, not round soldiers, so they have their own movement, collisions and fighting here:
 *
 * - they row with a limited turning circle, keep off the shore and foul each other when crowded;
 * - a ram that strikes the enemy's side with enough closing speed holes him; holed ships founder into awash wrecks;
 * - a hull sliding close along another snaps its oars, which leaves it slow and unable to turn;
 * - ships that stick together are fought out by their marines, and the loser's ship is taken as a prize;
 * - archers on deck thin out enemy marines, and men from lost ships take to the water;
 * - a swell (scenario.naval.swell) makes tall ships slow to answer the helm and pushes them downwind.
 *
 * No browser code: it runs inside World.step().
 */
import type { World, Regiment } from './world';
import { loadFields, saveFields } from './history';

/** Kept here as numbers so this file does not import world.ts at run time. */
const ACTIVE = 1, ROUTING = 2, DROWNED = 3, FLED = 4, SURRENDERED = 5;
const EV_RAM = 19, EV_CRY = 12, EV_HORN = 13, EV_HIT = 1;
const DT = 1 / 30;

/** Swimmers alive at once, and the numbers kept for each: x, y, age (-1 = free), faction, how long he lasts. */
export const MAX_SWIMMERS = 2400;
export const SWIM_FIELDS = 5;
/** Per-ship numbers for drawing: share of oars left, seconds since it was holed (0 = afloat), captor faction + 1. */
export const SHIP_FIELDS = 3;

enum Mode { Row = 0, Backing = 1, Locked = 2 }

const CELL = 48;
/** What a keyframe leaves out (see sim/history.ts). */
const NOT_SAVED = new Set(['w', 'rand', 'units', 'sides', 'grid']);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Squared distance from a point to the segment (ax,ay)-(bx,by). */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
  const ex = px - ax - dx * t, ey = py - ay - dy * t;
  return ex * ex + ey * ey;
}

export class Fleet {
  /** Ship regiments by side, to decide the battle. */
  readonly sides = new Set<number>();
  private units: number[] = [];
  private speed: Float32Array;
  private marines: Float32Array;
  private mode: Uint8Array;
  private partner: Int32Array;
  private timer: Float32Array;
  private target: Int32Array;
  private think: Float32Array;
  private ramCd: Float32Array;
  private shootCd: Float32Array;
  private hunters: Uint8Array;
  private grid = new Map<number, number[]>();
  private swimNext = 0;
  private swellAnnounced = false;

  constructor(private w: World, private rand: () => number) {
    const n = w.n;
    this.speed = new Float32Array(n); this.marines = new Float32Array(n); this.mode = new Uint8Array(n);
    this.partner = new Int32Array(n).fill(-1); this.timer = new Float32Array(n); this.target = new Int32Array(n).fill(-1);
    this.think = new Float32Array(n); this.ramCd = new Float32Array(n); this.shootCd = new Float32Array(n);
    this.hunters = new Uint8Array(n);
    for (const r of w.regiments) {
      const ship = r.type.ship;
      if (!ship) continue;
      this.sides.add(r.side);
      for (const u of r.units) {
        this.units.push(u);
        this.marines[u] = ship.marines;
        this.think[u] = this.rand();
        this.shootCd[u] = this.rand() * 6;
        w.ship[u * SHIP_FIELDS] = 1;
      }
    }
  }

  save() { return saveFields(this, NOT_SAVED, () => -1); }
  load(bag: Record<string, unknown>) { loadFields(this, bag, () => null); }

  /** Is this a ship still under its own crew? */
  private afloat(u: number) {
    const s = this.w.state[u];
    return s === ACTIVE || s === ROUTING;
  }

  private water(x: number, y: number) {
    const t = this.w.terrain;
    return t.depth(x, y) > 1;
  }

  // ---------------------------------------------------------------- squadrons

  /** Put a squadron on station before the battle starts. */
  deploy(r: Regiment) {
    const w = this.w;
    for (const u of r.units) {
      const [x, y] = this.station(r, w.slot[u]);
      w.x[u] = x + (this.rand() - 0.5) * 4; w.y[u] = y + (this.rand() - 0.5) * 4;
      w.facing[u] = r.facing;
    }
  }

  /** Once a step per ship regiment: where the squadron's line is, and whether it has had enough. */
  command(r: Regiment) {
    const w = this.w, ship = r.type.ship!;
    let fighting = 0;
    for (const u of r.units) if (w.state[u] === ACTIVE) fighting++;
    if (!r.routed && (r.morale < 0.15 && r.type.discipline < 1 || fighting < r.initial * 0.2 && r.initial > 4)) {
      r.routed = true; r.routedAt = w.time;
      for (const u of r.units) {
        if (w.state[u] !== ACTIVE) continue;
        w.state[u] = ROUTING;
        if (this.mode[u] === Mode.Locked && this.rand() < 0.5) this.unlock(u);
      }
      w.emit(EV_HORN, r.cx, r.cy);
      // Panic spreads: squadrons close by lose heart too.
      for (const o of w.regiments) {
        if (o === r || o.side !== r.side || !o.type.ship || o.routed) continue;
        if (Math.hypot(o.cx - r.cx, o.cy - r.cy) < 350) o.morale -= 0.22 * (1 - o.type.discipline);
      }
    }
    if (r.routed || w.time < (r.def.delay ?? 0)) return;
    // The line moves as a body until its ships break away to fight.
    if ((r.order === 'advance' || r.order === 'charge') && r.waypoint && !r.reachedWaypoint) {
      const dx = r.waypoint.x - r.ax, dy = r.waypoint.y - r.ay, d = Math.hypot(dx, dy);
      if (d < 8) r.reachedWaypoint = true;
      else {
        const v = Math.min(d, ship.cruise * (r.order === 'charge' ? 1.15 : 0.85) * DT);
        r.ax += (dx / d) * v; r.ay += (dy / d) * v;
        r.facing = Math.atan2(dy, dx);
      }
    } else if (r.order === 'withdraw' && r.waypoint) {
      const dx = r.waypoint.x - r.ax, dy = r.waypoint.y - r.ay, d = Math.hypot(dx, dy);
      if (d > 3) { const v = Math.min(d, ship.cruise * 0.45 * DT); r.ax += (dx / d) * v; r.ay += (dy / d) * v; }
    }
  }

  /** Where ship number `slot` of the squadron keeps station: files abreast, ranks a ship's length apart. */
  private station(r: Regiment, slot: number): [number, number] {
    const width = Math.max(1, r.def.width), ranks = Math.ceil(r.initial / width);
    const file = slot % width, rank = Math.floor(slot / width);
    const ahead = ((ranks - 1) / 2 - rank) * (r.type.ship!.length + 16), right = (file - (width - 1) / 2) * r.spacing;
    const c = Math.cos(r.facing), s = Math.sin(r.facing);
    return [r.ax + c * ahead - s * right, r.ay + s * ahead + c * right];
  }

  // ---------------------------------------------------------------- per step

  step() {
    const w = this.w;
    const sea = w.scenario.naval;
    const swell = sea?.swell && w.time >= sea.swell.at && w.time < sea.swell.at + sea.swell.for ? sea.swell : null;
    if (swell && !this.swellAnnounced) {
      this.swellAnnounced = true;
      if (swell.text) w.messages.push(swell.text);
    }
    this.fillGrid();
    this.hunters.fill(0);
    for (const u of this.units) if (this.target[u] >= 0 && this.afloat(u)) this.hunters[this.target[u]]++;
    for (const u of this.units) {
      const st = w.state[u];
      if (st === DROWNED) { w.ship[u * SHIP_FIELDS + 1] += DT; continue; }
      if (st === SURRENDERED) { this.drift(u, swell); continue; }
      if (st !== ACTIVE && st !== ROUTING) continue;
      this.ramCd[u] -= DT; this.shootCd[u] -= DT; this.think[u] -= DT; this.timer[u] -= DT;
      if (this.mode[u] === Mode.Locked) { w.regiments[w.reg[u]].engaged++; this.board(u); }
      else this.row(u, swell);
      if (this.shootCd[u] <= 0) this.shoot(u);
    }
    this.collide();
    this.swim();
  }

  private key(x: number, y: number) { return Math.floor(y / CELL) * 4096 + Math.floor(x / CELL); }

  private fillGrid() {
    const w = this.w;
    this.grid.clear();
    for (const u of this.units) {
      const st = w.state[u];
      // Wrecks and prizes stay in the way.
      if (st !== ACTIVE && st !== ROUTING && st !== SURRENDERED && !(st === DROWNED && w.ship[u * SHIP_FIELDS + 1] < 90)) continue;
      const k = this.key(w.x[u], w.y[u]);
      const c = this.grid.get(k);
      if (c) c.push(u); else this.grid.set(k, [u]);
    }
  }

  private near(x: number, y: number, radius: number, f: (v: number) => void) {
    const x0 = Math.floor((x - radius) / CELL), x1 = Math.floor((x + radius) / CELL);
    const y0 = Math.floor((y - radius) / CELL), y1 = Math.floor((y + radius) / CELL);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const c = this.grid.get(cy * 4096 + cx);
      if (c) for (const v of c) f(v);
    }
  }

  /** The best enemy to go for: close, showing his side, and not already set upon by everyone. */
  private hunt(u: number, range: number) {
    const w = this.w, x = w.x[u], y = w.y[u], side = w.side[u];
    let best = -1, score = Infinity;
    this.near(x, y, range, (v) => {
      if (w.side[v] === side || !this.afloat(v)) return;
      const dx = w.x[v] - x, dy = w.y[v] - y, d = Math.hypot(dx, dy);
      if (d > range) return;
      const bearing = Math.atan2(dy, dx);
      const exposed = Math.abs(Math.sin(bearing - w.facing[v]));
      const s = d - exposed * 45 + this.hunters[v] * 40 + Math.abs(wrap(bearing - w.facing[u])) * 40;
      if (s < score) { score = s; best = v; }
    });
    return best;
  }

  /** Row: choose a heading and speed, keep off the shore and clear of friends, and move. */
  private row(u: number, swell: { wx: number; wy: number } | null) {
    const w = this.w, r = w.regiments[w.reg[u]], ship = r.type.ship!;
    const x = w.x[u], y = w.y[u], oars = w.ship[u * SHIP_FIELDS], routing = w.state[u] === ROUTING;
    let heading = w.facing[u], want = heading, pace = 0;
    const started = w.time >= (r.def.delay ?? 0);

    if (this.mode[u] === Mode.Backing) {
      pace = -1.8;
      if (this.timer[u] <= 0) this.mode[u] = Mode.Row;
    } else if (routing) {
      // Run for the open sea along the side's escape route.
      const route = w.scenario.naval?.flee?.[w.side[u]] ?? [{ x: x - 500 * Math.cos(r.def.facing), y: y - 500 * Math.sin(r.def.facing) }];
      let p = route[route.length - 1];
      for (let k = 0; k < route.length - 1; k++) {
        // Head for the first mark not yet passed.
        const a = route[k], b = route[k + 1];
        if ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y) < 0) { p = a; break; }
      }
      const lane = ((u * 40503) % 997) / 997 - 0.5;
      want = Math.atan2(p.y + lane * 260 - y, p.x - x);
      pace = ship.cruise;
      const last = route[route.length - 1];
      if (Math.hypot(last.x - x, last.y - y) < 260 || x < 30 || y < 30 || x > w.terrain.def.width - 30 || y > w.terrain.def.height - 30) {
        w.state[u] = FLED;
        return;
      }
    } else {
      const backing = r.order === 'withdraw' && !r.leave;
      if (this.think[u] <= 0) {
        this.think[u] = 1 + this.rand();
        const range = r.order === 'charge' ? 450 : r.order === 'advance' ? 240 : r.order === 'withdraw' || !started ? 40 : 110;
        this.target[u] = this.hunt(u, range);
      }
      let v = this.target[u];
      if (v >= 0 && !this.afloat(v)) v = this.target[u] = -1;
      if (v >= 0) {
        // Lead him, so the beak arrives where his side will be.
        const d = Math.hypot(w.x[v] - x, w.y[v] - y);
        const lead = Math.min(4, d / ship.sprint);
        want = Math.atan2(w.y[v] + w.vy[v] * lead - y, w.x[v] + w.vx[v] * lead - x);
        const lined = Math.abs(wrap(want - heading)) < 0.5;
        pace = d < 140 && lined ? ship.sprint : ship.cruise * 0.85;
      } else {
        const [sx, sy] = this.station(r, w.slot[u]);
        const dx = sx - x, dy = sy - y, d = Math.hypot(dx, dy);
        const ahead = dx * Math.cos(heading) + dy * Math.sin(heading);
        if (backing) {
          // Backing water: stern first, beaks still to the enemy.
          want = r.def.facing;
          pace = Math.abs(wrap(want - heading)) < 0.6 && ahead < -4 ? -1.4 : 0;
        } else if (d > 14 && (ahead > 0 || d > 60)) {
          want = Math.atan2(dy, dx);
          pace = Math.min(ship.cruise * 1.1, 0.8 + d / 22);
        } else {
          want = r.facing;
          pace = Math.max(0, Math.min(ship.cruise, ahead / 6));
        }
      }
    }

    // Shore: if the water ahead runs out, take the nearest heading that stays afloat.
    const half = ship.length / 2;
    if (pace > 0) {
      const clear = (a: number) => this.water(x + Math.cos(a) * (half + 14), y + Math.sin(a) * (half + 14))
        && this.water(x + Math.cos(a) * (half + 45), y + Math.sin(a) * (half + 45));
      if (!clear(want)) {
        const first = u & 1 ? 1 : -1;
        for (let k = 1; k <= 9; k++) {
          const a = want + first * k * 0.35, b = want - first * k * 0.35;
          if (clear(a)) { want = a; break; }
          if (clear(b)) { want = b; break; }
        }
        pace *= 0.7;
      }
      // A friend dead ahead: ease the stroke and edge round him.
      const c = Math.cos(heading), s = Math.sin(heading);
      let block = 0, turn = 0;
      this.near(x, y, 55, (v) => {
        if (v === u || w.side[v] !== w.side[u]) return;
        const dx = w.x[v] - x, dy = w.y[v] - y, f = dx * c + dy * s, l = dy * c - dx * s;
        if (f < 4 || f > ship.length + 16 || Math.abs(l) > ship.beam + 6) return;
        block = Math.max(block, 1 - (f - ship.length * 0.6) / (ship.length * 0.8));
        turn += l > 0 ? -0.18 : 0.18;
      });
      want += Math.max(-0.45, Math.min(0.45, turn));
      pace *= Math.max(0.25, 1 - Math.min(1, block));
    }

    const tall = swell && ship.tall;
    const rate = ship.turn * (0.25 + 0.75 * oars) * (tall ? 0.45 : 1);
    heading += Math.max(-rate * DT, Math.min(rate * DT, wrap(want - heading)));
    w.facing[u] = heading;
    pace *= (0.2 + 0.8 * oars) * (tall ? 0.8 : 1);
    this.speed[u] += Math.max(-1.2 * DT, Math.min(0.7 * DT, pace - this.speed[u]));
    let vx = Math.cos(heading) * this.speed[u], vy = Math.sin(heading) * this.speed[u];
    if (tall) { vx += swell.wx; vy += swell.wy; }
    w.vx[u] = vx; w.vy[u] = vy;
    this.moveTo(u, x + vx * DT, y + vy * DT);
  }

  /** Move a hull if there is water there for it; otherwise it grounds and stops. */
  private moveTo(u: number, nx: number, ny: number) {
    const w = this.w;
    const half = w.typeList[w.type[u]].ship!.length / 2 - 4;
    const c = Math.cos(w.facing[u]) * half, s = Math.sin(w.facing[u]) * half;
    const free = (px: number, py: number) => this.water(px, py) && this.water(px + c, py + s) && this.water(px - c, py - s);
    // A ship already touching bottom may move its middle towards open water.
    if (free(nx, ny) || !free(w.x[u], w.y[u]) && this.water(nx, ny)) { w.x[u] = nx; w.y[u] = ny; }
    else if (free(nx, w.y[u])) { w.x[u] = nx; this.speed[u] *= 0.9; }
    else if (free(w.x[u], ny)) { w.y[u] = ny; this.speed[u] *= 0.9; }
    else {
      this.speed[u] *= 0.5;
      if (this.mode[u] === Mode.Row && this.rand() < 0.02) { this.mode[u] = Mode.Backing; this.timer[u] = 4; }
    }
  }

  private drift(u: number, swell: { wx: number; wy: number } | null) {
    const w = this.w;
    w.vx[u] *= 0.97; w.vy[u] *= 0.97;
    this.moveTo(u, w.x[u] + (w.vx[u] + (swell?.wx ?? 0) * 0.5) * DT, w.y[u] + (w.vy[u] + (swell?.wy ?? 0) * 0.5) * DT);
  }

  // ---------------------------------------------------------------- contact

  private collide() {
    const w = this.w;
    for (const a of this.units) {
      if (!this.afloat(a)) continue;
      const sa = w.typeList[w.type[a]].ship!;
      this.near(w.x[a], w.y[a], sa.length, (b) => {
        if (b === a || this.afloat(b) && b < a) return; // each live pair once
        const sb = w.typeList[w.type[b]].ship!;
        const dx = w.x[b] - w.x[a], dy = w.y[b] - w.y[a];
        const reach = (sa.length + sb.length) / 2;
        if (dx * dx + dy * dy > reach * reach) return;
        const enemy = w.side[a] !== w.side[b] && this.afloat(a) && this.afloat(b);
        if (enemy && (this.ram(a, b) || this.ram(b, a))) return;
        this.bump(a, b, enemy);
      });
    }
  }

  /** Does a's beak strike b? */
  private ram(a: number, b: number) {
    const w = this.w;
    if (this.ramCd[a] > 0 || this.mode[a] !== Mode.Row || !this.afloat(a) || !this.afloat(b)) return false;
    const sa = w.typeList[w.type[a]].ship!, sb = w.typeList[w.type[b]].ship!;
    const ha = w.facing[a], hb = w.facing[b];
    const bx = w.x[a] + Math.cos(ha) * sa.length / 2, by = w.y[a] + Math.sin(ha) * sa.length / 2;
    const l = sb.length / 2 - 1, c = Math.cos(hb), s = Math.sin(hb);
    if (segDist2(bx, by, w.x[b] - c * l, w.y[b] - s * l, w.x[b] + c * l, w.y[b] + s * l) > (sb.beam / 2 + 2) ** 2) return false;
    const closing = (w.vx[a] - w.vx[b]) * Math.cos(ha) + (w.vy[a] - w.vy[b]) * Math.sin(ha);
    if (closing < 2.2) return false;
    const angle = Math.abs(Math.sin(hb - ha));
    const blow = (closing - 1.5) * 36 * (0.2 + 0.8 * angle) * sa.ramPower * (0.7 + this.rand() * 0.6);
    this.ramCd[a] = 6;
    w.hitFlash[b] = 1; w.hitFlash[a] = Math.max(w.hitFlash[a], 0.3);
    w.emit(EV_RAM, bx, by);
    w.splash(bx, by, 7);
    this.speed[a] *= 0.1; this.speed[b] *= 0.4;
    w.vx[a] *= 0.1; w.vy[a] *= 0.1;
    // Meeting beak to beak hurts both.
    w.hp[a] = Math.max(1, w.hp[a] - blow * (0.05 + 0.3 * (1 - angle)));
    this.holed(b, blow);
    if (!this.afloat(b) || this.rand() < sa.backs) { this.mode[a] = Mode.Backing; this.timer[a] = 5 + this.rand() * 3; }
    else this.lock(a, b);
    return true;
  }

  /** Hulls touching: shove apart, snap oars if they slide past, grapple if they lie together. */
  private bump(a: number, b: number, enemy: boolean) {
    const w = this.w;
    const sa = w.typeList[w.type[a]].ship!, sb = w.typeList[w.type[b]].ship!;
    const la = sa.length / 2 - 3, lb = sb.length / 2 - 3;
    const ca = Math.cos(w.facing[a]), sna = Math.sin(w.facing[a]), cb = Math.cos(w.facing[b]), snb = Math.sin(w.facing[b]);
    // Closest approach of the two keels, from three points along each.
    let best = Infinity, px = 0, py = 0;
    for (let k = -1; k <= 1; k++) {
      let x = w.x[a] + ca * la * k, y = w.y[a] + sna * la * k;
      let d = segDist2(x, y, w.x[b] - cb * lb, w.y[b] - snb * lb, w.x[b] + cb * lb, w.y[b] + snb * lb);
      if (d < best) { best = d; px = x - w.x[b]; py = y - w.y[b]; }
      x = w.x[b] + cb * lb * k; y = w.y[b] + snb * lb * k;
      d = segDist2(x, y, w.x[a] - ca * la, w.y[a] - sna * la, w.x[a] + ca * la, w.y[a] + sna * la);
      if (d < best) { best = d; px = w.x[a] - x; py = w.y[a] - y; }
    }
    const hull = (sa.beam + sb.beam) / 2 + 0.8, oarReach = hull + 4;
    if (best > oarReach * oarReach) return;

    if (enemy && this.ramCd[a] <= 0 && this.ramCd[b] <= 0 && Math.abs(Math.cos(w.facing[a] - w.facing[b])) > 0.85
      && Math.hypot(w.vx[a] - w.vx[b], w.vy[a] - w.vy[b]) > 3) {
      // Sliding past: the faster ship ships her oars in time, the other has them snapped off.
      const [fast, slow] = Math.abs(this.speed[a]) >= Math.abs(this.speed[b]) ? [a, b] : [b, a];
      this.ramCd[a] = this.ramCd[b] = 6;
      w.ship[slow * SHIP_FIELDS] *= 0.3;
      w.ship[fast * SHIP_FIELDS] *= 0.92;
      w.hitFlash[slow] = 0.6;
      w.emit(EV_HIT, w.x[slow], w.y[slow]);
      return;
    }
    if (best > hull * hull) return;
    const d = Math.sqrt(best) || 1;
    const nx = best ? px / d : -sna, ny = best ? py / d : ca; // from b towards a
    const push = Math.min(1.5 * DT * 4, (hull - d) * 0.3);
    const fixedB = !this.afloat(b) || this.mode[b] === Mode.Locked;
    if (this.mode[a] !== Mode.Locked) this.moveTo(a, w.x[a] + nx * push * (fixedB ? 2 : 1), w.y[a] + ny * push * (fixedB ? 2 : 1));
    if (!fixedB) this.moveTo(b, w.x[b] - nx * push, w.y[b] - ny * push);
    if (enemy) {
      if (this.mode[a] === Mode.Row && this.mode[b] === Mode.Row && this.rand() < 0.006) this.lock(a, b);
    } else if (w.side[a] === w.side[b] && this.afloat(b) && this.rand() < 0.004) {
      // Crowded ships tangle their oars.
      w.ship[a * SHIP_FIELDS] *= 0.85; w.ship[b * SHIP_FIELDS] *= 0.85;
    }
  }

  /** Take a blow to the hull; a holed ship founders. */
  private holed(u: number, blow: number) {
    const w = this.w;
    w.hp[u] -= blow;
    if (w.hp[u] > 0) return;
    if (w.protectedCommander(u)) { w.hp[u] = 1; return; }
    this.unlock(u);
    this.overboard(u, 9);
    w.ship[u * SHIP_FIELDS] = 0;
    w.ship[u * SHIP_FIELDS + 1] = 0.01;
    w.kill(u, DROWNED);
  }

  // ---------------------------------------------------------------- boarding

  private lock(a: number, b: number) {
    if (this.mode[a] === Mode.Locked || this.mode[b] === Mode.Locked) return;
    this.mode[a] = this.mode[b] = Mode.Locked;
    this.partner[a] = b; this.partner[b] = a;
    this.timer[a] = this.timer[b] = 25 + this.rand() * 25;
    this.speed[a] = this.speed[b] = 0;
    this.w.emit(EV_CRY, this.w.x[a], this.w.y[a]);
  }

  private unlock(u: number) {
    const v = this.partner[u];
    this.partner[u] = -1; this.mode[u] = Mode.Row;
    if (v >= 0 && this.partner[v] === u) { this.partner[v] = -1; this.mode[v] = Mode.Backing; this.timer[v] = 4; }
  }

  /** Marines fight across the rails; the side that runs out of them loses its ship. */
  private board(u: number) {
    const w = this.w, v = this.partner[u];
    w.vx[u] *= 0.9; w.vy[u] *= 0.9;
    if (v < 0 || !this.afloat(v)) { this.unlock(u); this.mode[u] = Mode.Backing; this.timer[u] = 4; return; }
    if (this.timer[u] <= 0) { this.unlock(u); this.mode[u] = Mode.Backing; this.timer[u] = 5; return; }
    const ship = w.typeList[w.type[u]].ship!;
    this.marines[v] -= this.marines[u] * ship.fight * 0.011 * DT * (0.5 + this.rand());
    if (this.rand() < DT * 1.5) { w.emit(EV_HIT, w.x[u], w.y[u]); w.hitFlash[v] = 0.5; }
    if (this.marines[v] <= 2 && !w.protectedCommander(v)) this.take(v, u);
  }

  /** v's crew gives up to u. */
  private take(v: number, u: number) {
    const w = this.w, r = w.regiments[w.reg[v]];
    this.unlock(u);
    this.marines[u] = Math.max(2, this.marines[u] - 3); // a prize crew goes across
    w.state[v] = SURRENDERED;
    w.ship[v * SHIP_FIELDS + 2] = w.faction[u] + 1;
    r.morale -= ((1.15 - r.type.discipline) / r.initial) * 2.6;
    if (v === r.commanderUnit && r.def.commander) w.messages.push(`${r.def.commander} has been taken.`);
  }

  // ---------------------------------------------------------------- arrows and swimmers

  private shoot(u: number) {
    const w = this.w;
    this.shootCd[u] = 4 + this.rand() * 4;
    if (this.marines[u] < 4 || w.time < (w.regiments[w.reg[u]].def.delay ?? 0)) return;
    const ship = w.typeList[w.type[u]].ship!;
    let t = this.mode[u] === Mode.Locked ? this.partner[u] : this.target[u];
    if (t < 0 || !this.afloat(t)) t = this.hunt(u, 90);
    if (t < 0 || Math.hypot(w.x[t] - w.x[u], w.y[t] - w.y[u]) > 110) return;
    for (let k = 0; k < ship.volley; k++) w.arrow(u, w.x[t] + (this.rand() - 0.5) * 6, w.y[t] + (this.rand() - 0.5) * 6);
  }

  /** An arrow comes down at (x, y): it may find a marine on an enemy deck. */
  missile(x: number, y: number, side: number) {
    const w = this.w;
    let done = false;
    this.near(x, y, 25, (v) => {
      if (done || w.side[v] === side || !this.afloat(v)) return;
      const s = w.typeList[w.type[v]].ship!, l = s.length / 2;
      const c = Math.cos(w.facing[v]), sn = Math.sin(w.facing[v]);
      if (segDist2(x, y, w.x[v] - c * l, w.y[v] - sn * l, w.x[v] + c * l, w.y[v] + sn * l) > (s.beam / 2) ** 2) return;
      done = true;
      if (this.rand() < 0.06) this.marines[v] = Math.max(1, this.marines[v] - 1);
    });
  }

  private overboard(u: number, count: number) {
    const w = this.w, sw = w.swim;
    for (let k = 0; k < count; k++) {
      const o = this.swimNext * SWIM_FIELDS;
      this.swimNext = (this.swimNext + 1) % MAX_SWIMMERS;
      sw[o] = w.x[u] + (this.rand() - 0.5) * 30;
      sw[o + 1] = w.y[u] + (this.rand() - 0.5) * 18;
      sw[o + 2] = 0;
      sw[o + 3] = w.faction[u];
      sw[o + 4] = 14 + this.rand() * 30;
    }
  }

  /** Those who can swim make for their own shore; the rest thrash and go under. */
  private swim() {
    const w = this.w, sw = w.swim, flee = w.scenario.naval;
    for (let k = 0; k < MAX_SWIMMERS; k++) {
      const o = k * SWIM_FIELDS;
      if (sw[o + 2] < 0) continue;
      sw[o + 2] += DT;
      if (sw[o + 2] > sw[o + 4]) { sw[o + 2] = -1; continue; }
      const shore = flee?.shore?.[w.factions[sw[o + 3]].side];
      if (!shore) continue;
      const dx = shore.x - sw[o], dy = shore.y - sw[o + 1], d = Math.hypot(dx, dy) || 1;
      const nx = sw[o] + (dx / d) * shore.speed * DT, ny = sw[o + 1] + (dy / d) * shore.speed * DT;
      if (w.terrain.depth(nx, ny) > 0) { sw[o] = nx; sw[o + 1] = ny; }
      else sw[o + 2] = -1; // ashore
    }
  }
}
