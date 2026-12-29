import type { Formation, FactionDef, Order, RegimentDef, Scenario, UnitType, Weapon } from './types';
import { GROUND } from './types';
import { MISSILES, penetrationChance, WOUND, type Missile } from './damage';
import { UNIT_TYPES } from './unitTypes';
import { Terrain } from './terrain';
import { WORK_STATS, WorkState } from './works';
import { factionStats } from './view';
import { gasDensity } from './gas';
import { loadFields, saveFields, type Keyframe } from './history';
import { Fleet, MAX_SWIMMERS, SHIP_FIELDS, SWIM_FIELDS } from './naval';

export enum State { Dead = 0, Active = 1, Routing = 2, Drowned = 3, Fled = 4, Surrendered = 5, Waiting = 6 }

/** Sound/visual events the simulation reports each step. */
export enum Ev {
  HitMetal = 1, HitBlock = 2, Bow = 3, Sling = 4, Javelin = 5, ArrowFlesh = 6, ArrowShield = 7,
  ArrowGround = 8, Death = 9, IceCrack = 10, Splash = 11, Cry = 12, Horn = 13, Crossbow = 14, Trumpet = 15,
  Rifle = 16, Cannon = 17, Shell = 18, Ram = 19,
}

/** Projectile kinds (World.pkind), also used by the renderer. */
export enum PK { Arrow = 1, Javelin = 2, Stone = 3, Bullet = 4, Shell = 5, Gun = 6, Bomb = 7, TankShell = 8, Rocket = 9, Boulder = 10, Bolt = 11 }

/** What each projectile does when it lands (see damage.ts). */
const MISSILE_OF: Record<number, Missile> = {
  [PK.Arrow]: 'arrow', [PK.Javelin]: 'javelin', [PK.Stone]: 'stone', [PK.Bullet]: 'bullet', [PK.Shell]: 'shell',
  [PK.Gun]: 'air-gun', [PK.Bomb]: 'bomb', [PK.TankShell]: 'tank-shell', [PK.Rocket]: 'rocket', [PK.Boulder]: 'boulder', [PK.Bolt]: 'bolt',
};

export const DT = 1 / 30;
/** Units at least this heavy (kg, rider plus horse) can break thin ice. */
const HEAVY = 700;
const MAX_PROJECTILES = 30000;
const MAX_EVENTS = 4096;
/** Gun smoke puffs alive at once (black powder: every shot leaves a cloud). */
export const MAX_PUFFS = 6000;
/** Seconds a puff of smoke lingers. */
export const PUFF_LIFE = 3.5;
const GRID = 2;
/** Radians per second a hull and a turret can turn. */
const HULL_RATE = 0.8, TURRET_RATE = 1.2;
const SCAN = 12; // how far a soldier looks for someone to fight
/** Coarse cells (in GRID cells per side) that record which sides are present, so a soldier with no enemy
 *  anywhere near can skip the fine search (target finding done per cell, after Schaep's battle-simulator research). */
const COARSE = 8;

type CavPhase = 'approach' | 'withdraw' | 'reform';

export interface Regiment {
  def: RegimentDef;
  index: number;
  faction: number;
  side: number;
  type: UnitType;
  typeIndex: number;
  mounted: boolean;
  units: number[];
  initial: number;
  alive: number;
  morale: number;
  routed: boolean;
  routedAt: number;
  rallied: boolean;
  surrendered: boolean;
  arrived: boolean;
  /** Formation anchor (centre) and facing. */
  ax: number; ay: number; facing: number;
  spacing: number;
  /** Files actually used (narrowed by terrain), lateral shift of the block. */
  width: number; shift: number;
  /** Local slot offsets [forward, right] for each slot index. */
  slots: Float32Array;
  order: Order;
  orderIdx: number;
  waypoint: { x: number; y: number } | null;
  leave: boolean;
  forcedTarget: string | null;
  /** How well they still fight: 1, or less when an order says that they are hemmed in (OrderChange.vigour). */
  vigour: number;
  reachedWaypoint: boolean;
  /** A holding regiment joins the fight once enemies come close. */
  triggered: boolean;
  engaged: number;
  target: Regiment | null;
  cx: number; cy: number;
  path: { x: number; y: number }[];
  pathFor: { x: number; y: number } | null;
  pathT: number;
  cav: CavPhase;
  cavT: number;
  cavHome: { x: number; y: number } | null;
  leader: Regiment | null;
  commanderUnit: number;
  charging: boolean;
  /** The reserve that has come up to replace this regiment. */
  relievedBy: Regiment | null;
  committed: boolean;
  /** Current formation (def.formation is the battle formation it returns to). */
  form: Formation;
  formT: number;
  /** Outward facing per slot (orb), or null when all face the regiment's front. */
  slotFace: Float32Array | null;
  /** Number of men the slots were laid out for. */
  layoutN: number;
  /** Enemies fighting us from the front, right, rear and left (last step) and how long we've been surrounded. */
  threat: Float32Array;
  surroundT: number;
  /** Flanking manoeuvre: where we are heading before turning in, or null. */
  flankPt: { x: number; y: number } | null;
  flankT: number;
  /** Rout: where the broken men are running to, the route there, and how far along it the crowd is. */
  fleePt: { x: number; y: number } | null;
  fleePath: { x: number; y: number }[];
  fleeIdx: number;
  /** Seconds a rifle regiment has spent in its firing position since its last order. */
  fireT: number;
  /** The way to the enemy is shut by a wall or gate: the men hack at it. */
  walled: boolean;
  /** Seconds a siege tower has stood against a wall. */
  dockT: number;
  /** Travel speed set by the current order (e.g. by railway), or 0 for the unit's own. */
  speedOverride: number;
  /** cos and sin of `facing`, cached for slotPos (recomputed when facing changes). */
  trigFor: number; cosF: number; sinF: number;
}

/** Per-formation spacing (in body radii), march speed, frontal shield bonus and how far men leave their place to fight. */
const FORM: Record<Formation, { spacing: number; speed: number; block: number; leash: number }> = {
  line: { spacing: 2.3, speed: 1, block: 0, leash: 1.8 },
  phalanx: { spacing: 2.05, speed: 0.85, block: 0.1, leash: 1.0 },
  shieldwall: { spacing: 2.05, speed: 0.75, block: 0.15, leash: 0.8 },
  column: { spacing: 2.3, speed: 1.1, block: 0, leash: 2 },
  orb: { spacing: 2.2, speed: 0.4, block: 0.1, leash: 0.8 },
  crescent: { spacing: 2.4, speed: 0.95, block: 0, leash: 2.5 },
  wedge: { spacing: 2.3, speed: 1, block: 0, leash: 3 },
  loose: { spacing: 3.4, speed: 1, block: 0, leash: 99 },
};
const GRID_FORMS = new Set<Formation>(['line', 'phalanx', 'shieldwall', 'column', 'crescent']);

/** What a keyframe leaves out: what never changes during a battle, and what every step rebuilds. */
const NOT_SAVED = new Set(['scenario', 'terrain', 'factions', 'typeList', 'regiments', 'fleet', 'homeDir', 'messages', 'side', 'faction', 'reg', 'type', 'radius', 'mass',
  'attackersNext', 'regPass', 'heavyLoad', 'evCount', 'evType', 'evX', 'evY', 'cellStart', 'cellItems', 'cellOf', 'cellKey', 'fill',
  'gX', 'gY', 'gKey', 'gTag', 'gRad', 'gMass', 'coarse', 'coarseUsed', 'coarseN', 'announced', 'airOnly', 'weatherPace', 'weatherKey', 'clearRange']);
const REG_NOT_SAVED = new Set(['def', 'type', 'units']);
interface WorldState { world: Record<string, unknown>; regs: Record<string, unknown>[]; fleet: Record<string, unknown> | null; ice: Uint8Array; works: Uint8Array; hp: number[]; announced: string[] }

const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

/** "the Spartans", but "Godfrey's knights": a name with a possessive takes no article. */
const theName = (n: string) => (/'s? /.test(n) ? n : 'the ' + n);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** `winner` when the battle ended with neither side beaten. (-1 is both destroyed.) */
export const STALEMATE = -2;

export class World {
  readonly scenario: Scenario;
  readonly terrain: Terrain;
  readonly factions: FactionDef[];
  readonly typeList: UnitType[];
  /** Scenario rangeFactor: distances in the soldier AI shrink with it on maps drawn at a reduced scale. */
  readonly rangeK: number;
  readonly regiments: Regiment[] = [];
  /** Naval combat, when the battle has ships (sim/naval.ts). */
  private fleet: Fleet | null = null;
  /** Per unit, for drawing ships (see SHIP_FIELDS), and the men in the water. */
  readonly ship: Float32Array;
  readonly swim: Float32Array;
  readonly n: number;
  time = 0;
  winner: number | null = null;
  private heavyLoad = new Float32Array(0);
  /** When the battle was decided; the routed keep fleeing for a while afterwards. */
  wonAt = 0;
  winText = '';
  private lull = 0;
  /** Random numbers (mulberry32). The state is a plain number so that a keyframe can save it. */
  private seed = 1;
  private rand = () => {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Direction of each side's rear (unit vector). */
  private homeDir = new Map<number, { x: number; y: number }>();
  /** Captions raised by the simulation (commander deaths etc.). */
  readonly messages: string[] = [];
  /** Announcements made only once a battle (the first breach of each wall). */
  private announced = new Set<string>();

  // Unit state
  readonly x: Float32Array; readonly y: Float32Array;
  readonly vx: Float32Array; readonly vy: Float32Array;
  readonly facing: Float32Array;
  readonly hp: Float32Array;
  readonly cd: Float32Array; readonly rcd: Float32Array;
  readonly ammo: Int16Array;
  readonly state: Uint8Array;
  readonly side: Uint8Array;
  readonly faction: Uint8Array;
  readonly reg: Uint16Array;
  readonly type: Uint8Array;
  readonly slot: Int32Array;
  readonly hitFlash: Float32Array;
  /** Turreted vehicles: where the gun points (`facing` is the hull), the flash of the last shot, and whom it is laid on. */
  readonly turret: Float32Array; readonly muzzle: Float32Array;
  private aimAt: Int32Array;
  readonly tgt: Int32Array;
  readonly attackers: Uint8Array;
  private attackersNext: Uint8Array;
  private radius: Float32Array;
  private regPass = new Uint8Array(0);
  private mass: Float32Array;

  // Projectiles
  pCount = 0;
  readonly px0 = new Float32Array(MAX_PROJECTILES); readonly py0 = new Float32Array(MAX_PROJECTILES);
  readonly px1 = new Float32Array(MAX_PROJECTILES); readonly py1 = new Float32Array(MAX_PROJECTILES);
  readonly pt = new Float32Array(MAX_PROJECTILES); readonly pdur = new Float32Array(MAX_PROJECTILES);
  readonly pdmg = new Float32Array(MAX_PROJECTILES); readonly pside = new Uint8Array(MAX_PROJECTILES);
  readonly pkind = new Uint8Array(MAX_PROJECTILES);
  readonly pblast = new Float32Array(MAX_PROJECTILES);

  // Gun smoke (a ring buffer; age < 0 = unused)
  readonly puffX = new Float32Array(MAX_PUFFS); readonly puffY = new Float32Array(MAX_PUFFS);
  readonly puffAge = new Float32Array(MAX_PUFFS).fill(-1); readonly puffSize = new Float32Array(MAX_PUFFS);
  private puffNext = 0;

  // Events (consumed by the audio engine)
  evCount = 0;
  readonly evType = new Uint8Array(MAX_EVENTS);
  readonly evX = new Float32Array(MAX_EVENTS);
  readonly evY = new Float32Array(MAX_EVENTS);

  // Spatial hash
  /** Spatial hash: cells of GRID metres over the map (rCols x rRows), hashed onto a table of buckets sized to the
   *  number of soldiers (not the map), so building it costs the same on a 12 km map as on a 1 km one.
   *  cellKey holds each soldier's real cell, so a query skips the others that share his bucket. */
  private rCols: number; private rRows: number; private hMask: number;
  private cellStart: Int32Array; private cellItems: Int32Array; private cellOf: Int32Array; private cellKey: Int32Array; private fill: Int32Array;
  /** Copies of what the collision pass needs, in bucket order (gX[k] is soldier cellItems[k]), so neighbours are read
   *  from contiguous memory. gKey is the real cell; gTag packs side (bits 0-3), fleeing (4) and passing through friends (5). */
  private gX: Float32Array; private gY: Float32Array; private gKey: Int32Array; private gTag: Uint8Array; private gRad: Float32Array; private gMass: Float32Array;
  /** Bit per side present (fighting or fleeing) in each coarse cell, and the cells set this step. */
  private cCols: number; private cRows: number; private coarse: Uint8Array; private coarseUsed: Int32Array; private coarseN = 0;

  /** Largest body radius on this field (collision and hit searches must reach that far). */
  private bigRadius = 1.1;

  constructor(scenario: Scenario, seed = 1) {
    this.scenario = scenario;
    this.seed = seed;
    this.terrain = new Terrain(scenario.terrain);
    this.factions = scenario.factions;
    // Scenario-wide speed and range factors (compressed marches, maps drawn at reduced scale).
    const sf = scenario.speedFactor ?? 1, rf = scenario.rangeFactor ?? 1, df = scenario.damageFactor ?? 1;
    this.rangeK = rf;
    this.typeList = Object.values(UNIT_TYPES).map((t) => (sf === 1 && rf === 1 && df === 1 ? t : {
      ...t, speed: t.speed * sf, meleeDamage: t.meleeDamage * df,
      ranged: t.ranged && { ...t.ranged, range: t.ranged.range * rf, spread: t.ranged.spread * rf, damage: t.ranged.damage * df, blast: t.ranged.blast && t.ranged.blast * rf },
    }));
    const n = scenario.regiments.reduce((s, r) => s + r.count, 0);
    this.n = n;
    this.x = new Float32Array(n); this.y = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n);
    this.facing = new Float32Array(n); this.hp = new Float32Array(n);
    this.cd = new Float32Array(n); this.rcd = new Float32Array(n);
    this.ammo = new Int16Array(n); this.state = new Uint8Array(n);
    this.side = new Uint8Array(n); this.faction = new Uint8Array(n);
    this.reg = new Uint16Array(n); this.type = new Uint8Array(n);
    this.slot = new Int32Array(n); this.hitFlash = new Float32Array(n);
    this.tgt = new Int32Array(n).fill(-1);
    this.turret = new Float32Array(n); this.muzzle = new Float32Array(n); this.aimAt = new Int32Array(n).fill(-1);
    this.attackers = new Uint8Array(n); this.attackersNext = new Uint8Array(n);
    this.radius = new Float32Array(n); this.mass = new Float32Array(n);
    const afloat = scenario.regiments.some((r) => UNIT_TYPES[r.unitType]?.ship);
    this.ship = new Float32Array(afloat ? n * SHIP_FIELDS : 1);
    this.swim = new Float32Array(afloat ? MAX_SWIMMERS * SWIM_FIELDS : SWIM_FIELDS).fill(-1);

    this.rCols = Math.ceil(scenario.terrain.width / GRID) + 1;
    this.rRows = Math.ceil(scenario.terrain.height / GRID) + 1;
    let buckets = 1024;
    while (buckets < n * 2) buckets *= 2;
    this.hMask = buckets - 1;
    this.cellStart = new Int32Array(buckets + 1);
    this.fill = new Int32Array(buckets);
    this.cellItems = new Int32Array(n);
    this.cellOf = new Int32Array(n);
    this.cellKey = new Int32Array(n);
    this.gX = new Float32Array(n); this.gY = new Float32Array(n); this.gKey = new Int32Array(n);
    this.gTag = new Uint8Array(n); this.gRad = new Float32Array(n); this.gMass = new Float32Array(n);
    this.cCols = Math.ceil(this.rCols / COARSE) + 1;
    this.cRows = Math.ceil(this.rRows / COARSE) + 1;
    this.coarse = new Uint8Array(this.cCols * this.cRows);
    this.coarseUsed = new Int32Array(n);

    let u = 0;
    scenario.regiments.forEach((def, ri) => {
      const type = this.typeList.find((t) => t.id === def.unitType)!;
      if (!UNIT_TYPES[def.unitType]) throw new Error(`Unknown unit type "${def.unitType}" in regiment ${def.name}`);
      if (!type) throw new Error(`Unknown unit type "${def.unitType}" in regiment ${def.name}`);
      const fi = this.factions.findIndex((f) => f.id === def.faction);
      if (fi < 0) throw new Error(`Unknown faction "${def.faction}" in regiment ${def.name}`);
      const form: Formation = def.formation ?? 'line';
      const loose = form === 'loose';
      const spacing = def.spacing ?? (type.ship ? type.ship.beam + 12 : type.radius * FORM[form].spacing);
      const r: Regiment = {
        def, index: ri, faction: fi, side: this.factions[fi].side, type, typeIndex: this.typeList.indexOf(type),
        mounted: type.mount !== 'none', units: [], initial: def.count, alive: def.count, morale: 1,
        routed: false, routedAt: 0, rallied: false, surrendered: false, arrived: !(def.arrive && def.arrive > 0),
        ax: def.x, ay: def.y, facing: def.facing, spacing, width: def.width, shift: 0, slots: new Float32Array(0),
        order: def.order, orderIdx: 0, waypoint: def.waypoint ?? null, leave: false, forcedTarget: null, vigour: 1,
        reachedWaypoint: !def.waypoint, triggered: false, engaged: 0, target: null, cx: def.x, cy: def.y,
        path: [], pathFor: null, pathT: 0, cav: 'approach', cavT: 0, cavHome: null, leader: null,
        commanderUnit: -1, charging: false, relievedBy: null, committed: false,
        form, formT: 0, slotFace: null, layoutN: def.count, threat: new Float32Array(4), surroundT: 0, flankPt: null, flankT: 0, fleePt: null, fleePath: [], fleeIdx: 0,
        fireT: 0, walled: false, dockT: 0, speedOverride: 0, trigFor: NaN, cosF: 1, sinF: 0,
      };
      this.layout(r);
      this.regiments.push(r);
      for (let i = 0; i < def.count; i++, u++) {
        r.units.push(u);
        this.slot[u] = i;
        const [sx, sy] = this.slotPos(r, i);
        const jitter = loose ? 0.8 : 0.15;
        this.x[u] = sx + (this.rand() - 0.5) * jitter;
        this.y[u] = sy + (this.rand() - 0.5) * jitter;
        this.facing[u] = def.facing; this.turret[u] = def.facing;
        this.hp[u] = type.hp;
        this.cd[u] = this.rand() * type.meleeCooldown;
        this.rcd[u] = this.rand() * (type.ranged?.cooldown ?? 1);
        this.ammo[u] = type.ranged?.ammo ?? 0;
        this.state[u] = r.arrived ? State.Active : State.Waiting;
        this.side[u] = r.side;
        this.faction[u] = fi;
        this.reg[u] = ri;
        this.type[u] = r.typeIndex;
        this.radius[u] = type.radius;
        if (type.radius > this.bigRadius) this.bigRadius = type.radius;
        this.mass[u] = type.mass;
      }
      if (def.commander) {
        // The commander stands in the front rank, centre.
        const cu = r.units[Math.floor(Math.min(def.width, def.count) / 2)];
        r.commanderUnit = cu;
        this.hp[cu] *= 3;
      }
    });
    this.regPass = new Uint8Array(this.regiments.length);
    if (afloat) {
      this.fleet = new Fleet(this, this.rand);
      for (const r of this.regiments) if (r.type.ship) this.fleet.deploy(r);
    }
    for (const r of this.regiments) {
      if (r.def.follow) r.leader = this.regiments.find((o) => o.def.name === r.def.follow) ?? null;
    }
    // Deploy side by side, not on top of each other.
    const from = this.regiments.map((r) => [r.ax, r.ay]);
    for (let k = 0; k < 120; k++) this.separate(0.5);
    for (const r of this.regiments) {
      const dx = r.ax - from[r.index][0], dy = r.ay - from[r.index][1];
      for (const u of r.units) { this.x[u] += dx; this.y[u] += dy; }
    }
    // Each side's "rear": from the enemy's deployment towards its own. Broken men run this way.
    const cen = new Map<number, { x: number; y: number; n: number }>();
    for (const r of this.regiments) {
      const c = cen.get(r.side) ?? { x: 0, y: 0, n: 0 };
      c.x += r.def.x * r.initial; c.y += r.def.y * r.initial; c.n += r.initial;
      cen.set(r.side, c);
    }
    for (const [side, c] of cen) {
      let ex = 0, ey = 0, en = 0;
      for (const [s2, o] of cen) if (s2 !== side) { ex += o.x; ey += o.y; en += o.n; }
      const dx = c.x / c.n - (en ? ex / en : 0), dy = c.y / c.n - (en ? ey / en : 0), l = Math.hypot(dx, dy);
      if (this.regiments.every((r) => r.side !== side || r.type.flies)) this.airOnly.add(side);
      this.homeDir.set(side, en && l > 1 ? { x: dx / l, y: dy / l } : { x: 0, y: 0 });
    }
  }

  // ---------------------------------------------------------------- formation

  /** Recompute local slot offsets for the current width and formation. */
  private layout(r: Regiment) {
    const n = Math.max(1, r.layoutN), sp = r.spacing;
    const s = new Float32Array(Math.max(r.initial, n) * 2);
    r.slotFace = null;
    if (r.form === 'wedge') {
      // Point forward: rank k holds 1+2k men until the full width is reached.
      let i = 0, rank = 0;
      while (i < n) {
        const w = Math.min(1 + 2 * rank, Math.max(1, r.width));
        for (let f = 0; f < w && i < n; f++, i++) {
          s[i * 2] = -rank * sp * 0.9;
          s[i * 2 + 1] = (f - (w - 1) / 2) * sp;
        }
        rank++;
      }
      const depth = (rank - 1) * sp * 0.9;
      for (let k = 0; k < n; k++) s[k * 2] += depth / 2;
    } else if (r.form === 'orb') {
      // Rings facing outwards, outer ring first (slot 0 is the front).
      const rings: { rad: number; cap: number }[] = [];
      let total = 0;
      for (let k = 0; total < n; k++) {
        const rad = sp * (0.6 + k);
        const cap = k === 0 ? 1 : Math.floor((2 * Math.PI * rad) / sp);
        rings.push({ rad, cap }); total += cap;
      }
      const face = new Float32Array(Math.max(r.initial, n));
      let i = 0;
      for (let k = rings.length - 1; k >= 0 && i < n; k--) {
        const { rad, cap } = rings[k];
        const m = Math.min(cap, n - i);
        for (let j = 0; j < m; j++, i++) {
          const a = (j / m) * Math.PI * 2 + k * 0.37;
          s[i * 2] = Math.cos(a) * rad;
          s[i * 2 + 1] = Math.sin(a) * rad;
          face[i] = a;
        }
      }
      r.slotFace = face;
    } else {
      const w = Math.max(1, this.formWidth(r));
      const ranks = Math.ceil(n / w);
      const half = ((w - 1) / 2) * sp || 1;
      for (let i = 0; i < n; i++) {
        const file = i % w, rank = Math.floor(i / w);
        s[i * 2] = ((ranks - 1) / 2 - rank) * sp;
        s[i * 2 + 1] = (file - (w - 1) / 2) * sp;
        if (r.form === 'crescent') s[i * 2] += 0.35 * half * (s[i * 2 + 1] / half) ** 2; // wings forward
        if (r.form === 'loose') {
          s[i * 2] += (this.rand() - 0.5) * sp * 0.5;
          s[i * 2 + 1] += (this.rand() - 0.5) * sp * 0.5;
        }
      }
    }
    r.slots = s;
  }

  /** Files in the current formation: a column is a few men wide. */
  private formWidth(r: Regiment) {
    return r.form === 'column' ? Math.min(r.width, r.def.width, r.mounted ? 4 : 8) : r.width;
  }

  /** Switch formation: new spacing and slots; the men walk to their new places. */
  private setForm(r: Regiment, form: Formation) {
    if (r.form === form) return;
    r.form = form; r.formT = 0;
    r.spacing = r.def.spacing ?? r.type.radius * FORM[form].spacing;
    if (form !== 'column') r.width = r.def.width;
    this.closeRanks(r, true);
    if (form !== 'column' && form !== 'orb') this.fitToTerrain(r);
  }

  /**
   * Fill the gaps left by the fallen. In ranked formations each file closes up from behind,
   * so men step forward rather than sideways; after heavy losses the block is re-laid smaller.
   */
  private closeRanks(r: Regiment, relayout = false) {
    const live: number[] = [];
    for (const u of r.units) if (this.state[u] === State.Active) live.push(u);
    if (!live.length) return;
    if (relayout || live.length < r.layoutN * 0.8 || !GRID_FORMS.has(r.form)) {
      live.sort((a, b) => this.slot[a] - this.slot[b]);
      if (relayout || live.length < r.layoutN * 0.8) { r.layoutN = live.length; this.layout(r); }
      live.forEach((u, k) => { this.slot[u] = k; });
      return;
    }
    const w = Math.max(1, this.formWidth(r));
    const files = new Map<number, number[]>();
    for (const u of live) {
      const f = this.slot[u] % w;
      let l = files.get(f); if (!l) files.set(f, (l = [])); l.push(u);
    }
    for (const [f, l] of files) {
      l.sort((a, b) => this.slot[a] - this.slot[b]);
      l.forEach((u, rank) => { this.slot[u] = rank * w + f; });
    }
  }

  slotPos(r: Regiment, i: number): [number, number] {
    const f = r.slots[i * 2], l = r.slots[i * 2 + 1] + r.shift;
    if (r.facing !== r.trigFor) { r.trigFor = r.facing; r.cosF = Math.cos(r.facing); r.sinF = Math.sin(r.facing); }
    const c = r.cosF, s = r.sinF;
    return [r.ax + c * f - s * l, r.ay + s * f + c * l];
  }

  /**
   * Regiments of one side keep their own ground: where two blocks overlap, the smaller one edges away (along its
   * front if it can, so lines stay level). Skirmishers, followers, orbs and men passing through are left alone.
   */
  private separate(step: number) {
    const apart = (r: Regiment) => !r.type.ship && !r.type.static && !r.type.siege && r.alive > 0 && r.arrived && !r.routed && !r.surrendered && !r.leader && !r.type.flies
      && r.form !== 'loose' && r.form !== 'orb' && r.form !== 'column' && r.order !== 'withdraw' && (!r.mounted || r.cav === 'approach');
    const half = (r: Regiment) => {
      const w = Math.max(1, Math.min(this.formWidth(r), r.layoutN));
      return [(Math.ceil(r.layoutN / w) * r.spacing) / 2, (w * r.spacing) / 2];
    };
    for (let i = 0; i < this.regiments.length; i++) {
      for (let j = i + 1; j < this.regiments.length; j++) {
        const a = this.regiments[i], b = this.regiments[j];
        if (a.side !== b.side || !apart(a) || !apart(b)) continue;
        let m = a.alive < b.alive ? a : b, o = m === a ? b : a;
        if (m.engaged && !o.engaged) [m, o] = [o, m];
        if (m.engaged) continue;
        const c = Math.cos(o.facing), s = Math.sin(o.facing), dx = m.ax - o.ax, dy = m.ay - o.ay;
        const [od, ow] = half(o), [md, mw] = half(m);
        const k = Math.abs(Math.cos(m.facing - o.facing)), q = Math.abs(Math.sin(m.facing - o.facing));
        const fwd = dx * c + dy * s, lat = dy * c - dx * s + m.shift - o.shift;
        const inD = od + md * k + mw * q - Math.abs(fwd), inW = ow + mw * k + md * q - Math.abs(lat);
        if (inD <= 0 || inW <= 0) continue;
        const sideways: [number, number] = lat < 0 ? [s, -c] : [-s, c], back: [number, number] = fwd < 0 ? [-c, -s] : [c, s];
        const tries: [[number, number], number][] = inW <= inD * 2 ? [[sideways, inW], [back, inD]] : [[back, inD], [sideways, inW]];
        for (const [[ux, uy], depth] of tries) {
          const d = Math.min(step, depth), nx = m.ax + ux * d, ny = m.ay + uy * d;
          if (!this.terrain.walkable(nx, ny)) continue;
          m.ax = nx; m.ay = ny;
          break;
        }
      }
    }
  }

  /** Squeeze the formation where the ground is narrow (a pass, a shore). */
  private fitToTerrain(r: Regiment) {
    if (r.form === 'orb' || r.type.ship || r.type.flies || r.type.static || r.type.siege) return;
    const want = r.form === 'column' ? Math.min(r.def.width, r.mounted ? 4 : 8) : r.def.width;
    const full = want * r.spacing;
    const [left, right] = this.terrain.freeSpan(r.ax, r.ay, r.facing, full / 2 + 4);
    const avail = Math.max(r.spacing, left + right - 2);
    const w = Math.max(1, Math.min(want, Math.floor(avail / r.spacing) + 1));
    const shift = (right - left) / 2;
    if (w !== r.width || Math.abs(shift - r.shift) > 1.5) {
      r.width = w;
      r.shift = Math.abs(right - left) < 2 ? 0 : Math.max(-full, Math.min(full, shift));
      this.layout(r);
    }
  }

  // ---------------------------------------------------------------- helpers

  emit(type: Ev, x: number, y: number) {
    if (this.evCount >= MAX_EVENTS) return;
    const k = this.evCount++;
    this.evType[k] = type; this.evX[k] = x; this.evY[k] = y;
  }

  private live(i: number) {
    const s = this.state[i];
    return s === State.Active || s === State.Routing;
  }

  /** Bucket of fine cell (cx, cy). */
  private bucket(cx: number, cy: number) {
    return (Math.imul(cx, 0x9e3779b1) ^ Math.imul(cy, 0x85ebca77)) & this.hMask;
  }

  private buildGrid() {
    const { rCols, rRows, cellStart, cellItems, cellOf, cellKey, n, fill, coarse, coarseUsed, cCols } = this;
    const X = this.x, Y = this.y, S = this.state, side = this.side;
    cellStart.fill(0);
    for (let k = 0; k < this.coarseN; k++) coarse[coarseUsed[k]] = 0;
    let used = 0;
    for (let i = 0; i < n; i++) {
      const st = S[i];
      if (st !== State.Active && st !== State.Routing && st !== State.Surrendered || this.typeList[this.type[i]].flies || this.typeList[this.type[i]].ship) { cellOf[i] = -1; continue; }
      const cx = Math.min(rCols - 1, Math.max(0, (X[i] / GRID) | 0));
      const cy = Math.min(rRows - 1, Math.max(0, (Y[i] / GRID) | 0));
      const c = this.bucket(cx, cy);
      cellOf[i] = c;
      cellKey[i] = cy * rCols + cx;
      cellStart[c + 1]++;
      if (st !== State.Surrendered) {
        const cc = ((cy / COARSE) | 0) * cCols + ((cx / COARSE) | 0);
        if (coarse[cc] === 0) coarseUsed[used++] = cc;
        coarse[cc] |= 1 << side[i];
      }
    }
    this.coarseN = used;
    for (let c = 1; c < cellStart.length; c++) cellStart[c] += cellStart[c - 1];
    fill.set(cellStart.subarray(0, fill.length));
    for (let i = 0; i < n; i++) {
      const c = cellOf[i];
      if (c >= 0) cellItems[fill[c]++] = i;
    }
  }

  /** Is anyone not of side `si`, fighting or fleeing, possibly within `radius` of (x, y)? (coarse cells, never a false no) */
  private enemyNear(x: number, y: number, si: number, radius: number) {
    const span = GRID * COARSE, { coarse, cCols } = this;
    const x0 = Math.max(0, ((x - radius) / span) | 0), x1 = Math.min(cCols - 1, ((x + radius) / span) | 0);
    const y0 = Math.max(0, ((y - radius) / span) | 0), y1 = Math.min(this.cRows - 1, ((y + radius) / span) | 0);
    const other = ~(1 << si) & 0xff;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (coarse[cy * cCols + cx] & other) return true;
    return false;
  }

  /**
   * Picks an enemy to fight: close, and not already mobbed by our men.
   * Keeps the current target while it is alive and close.
   */
  private chooseEnemy(i: number, radius: number): number {
    const xi = this.x[i], yi = this.y[i], si = this.side[i];
    const cur = this.tgt[i];
    if (cur >= 0 && this.live(cur) && this.side[cur] !== si) {
      const d = Math.hypot(this.x[cur] - xi, this.y[cur] - yi);
      if (d < radius && (d < this.typeList[this.type[i]].meleeReach + 1.5 || this.rand() > 0.1)) return cur;
    }
    if (!this.enemyNear(xi, yi, si, radius)) return -1;
    const { rCols, rRows, cellStart, cellItems, cellKey } = this;
    const x0 = Math.max(0, ((xi - radius) / GRID) | 0), x1 = Math.min(rCols - 1, ((xi + radius) / GRID) | 0);
    const y0 = Math.max(0, ((yi - radius) / GRID) | 0), y1 = Math.min(rRows - 1, ((yi + radius) / GRID) | 0);
    let best = -1, bestS = Infinity;
    const r2 = radius * radius;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = cy * rCols + cx, c = this.bucket(cx, cy);
        for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
          const j = cellItems[k];
          if (cellKey[j] !== key) continue;
          if (this.side[j] === si) continue;
          const st = this.state[j];
          if (st !== State.Active && st !== State.Routing) continue;
          const dx = this.x[j] - xi, dy = this.y[j] - yi, d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const score = Math.sqrt(d2) + this.attackers[j] * 1.3;
          if (score < bestS) { bestS = score; best = j; }
        }
      }
    }
    return best;
  }

  private friendNear(x: number, y: number, side: number, r: number): boolean {
    const { rCols, rRows, cellStart, cellItems, cellKey } = this;
    const x0 = Math.max(0, ((x - r) / GRID) | 0), x1 = Math.min(rCols - 1, ((x + r) / GRID) | 0);
    const y0 = Math.max(0, ((y - r) / GRID) | 0), y1 = Math.min(rRows - 1, ((y + r) / GRID) | 0);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const key = cy * rCols + cx, c = this.bucket(cx, cy);
      for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
        const j = cellItems[k];
        if (cellKey[j] !== key) continue;
        if (this.side[j] === side && this.state[j] === State.Active && (this.x[j] - x) ** 2 + (this.y[j] - y) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- regiments

  private applyOrder(r: Regiment, order: Order, wp?: { x: number; y: number }, target?: string, leave?: boolean, speed?: number) {
    const was = r.order;
    r.speedOverride = speed ? speed * (this.scenario.speedFactor ?? 1) : 0;
    r.fireT = 0;
    r.order = order;
    r.waypoint = wp ?? null;
    r.reachedWaypoint = !wp;
    r.leave = !!leave;
    r.forcedTarget = target ?? null;
    r.path = []; r.pathFor = null;
    r.triggered = order !== 'hold';
    r.cav = 'approach';
    if (order === 'shoot' && r.type.ranged) {
      // Fresh arrows brought up from the baggage train.
      for (const u of r.units) if (this.live(u)) this.ammo[u] = r.type.ranged.ammo;
    }
    if (order === 'surrender') {
      r.surrendered = true;
      for (const u of r.units) if (this.live(u)) this.state[u] = State.Surrendered;
    }
    if ((order === 'charge' || order === 'advance') && was !== order && r.alive > 0) {
      this.emit(order === 'charge' ? Ev.Cry : Ev.Horn, r.cx, r.cy);
    }
  }

  /**
   * A fixed-wing flight: always moving. It turns (with a wide radius) onto the enemy nearest its waypoint, makes a
   * strafing or bombing run straight over him, carries on past and comes round again.
   * cav: 'approach' = running in, 'withdraw' = flying out; cavT = 1 once this pass has fired.
   */
  private flyJet(r: Regiment) {
    const wp = r.waypoint ?? r.def;
    let aim: { x: number; y: number } = wp, enemy = false;
    // With a waypoint or a plan a flight keeps to its own patch; without one it hunts over the whole field.
    let bd = r.waypoint || r.def.orders ? 200 : Infinity;
    for (const o of this.regiments) {
      if (o.side === r.side || !o.alive || o.surrendered || !o.arrived || o.type.flies) continue;
      const d = Math.hypot(o.cx - wp.x, o.cy - wp.y);
      if (d < bd) { bd = d; aim = { x: o.cx, y: o.cy }; enemy = true; }
    }
    const v = r.type.speed, radius = r.type.jet === 'gun' ? 30 : 45;
    const dx = aim.x - r.ax, dy = aim.y - r.ay, d = Math.hypot(dx, dy);
    const off = wrapAngle(Math.atan2(dy, dx) - r.facing);
    let turn = 0;
    if (r.cav === 'approach') {
      const max = (v / radius) * DT;
      turn = Math.max(-max, Math.min(max, off));
      if (enemy && !r.cavT && d < 45 && Math.abs(off) < 0.2) { r.cavT = 1; this.strike(r); }
      // Past the target, or it is inside the turning circle: fly on and come round again.
      if (d < radius * 1.5 && Math.abs(off) > 1.2) r.cav = 'withdraw';
    } else if (d > radius * 3) { r.cav = 'approach'; r.cavT = 0; }
    r.charging = Math.abs(turn) > 0.5 * DT * (v / radius); // banking (the renderer narrows the wings)
    r.facing = wrapAngle(r.facing + turn);
    r.ax += Math.cos(r.facing) * v * DT; r.ay += Math.sin(r.facing) * v * DT;
  }

  /** One pass: every aircraft lays a line of cannon hits, or a stick of bombs, along the ground ahead of it. */
  private strike(r: Regiment) {
    const ranged = r.type.ranged!, gun = r.type.jet === 'gun';
    const hits = gun ? 9 : 5, step = gun ? 4.5 : 8, c = Math.cos(r.facing), s = Math.sin(r.facing);
    for (const u of r.units) {
      if (this.state[u] !== State.Active) continue;
      for (let h = 0; h < hits && this.pCount < MAX_PROJECTILES; h++) {
        const k = this.pCount++, d = 22 + h * step;
        this.px0[k] = this.x[u]; this.py0[k] = this.y[u];
        this.px1[k] = this.x[u] + c * d + (this.rand() - 0.5) * 2; this.py1[k] = this.y[u] + s * d + (this.rand() - 0.5) * 2;
        this.pt[k] = 0; this.pdur[k] = (gun ? 0.3 : 0.8) + h * (gun ? 0.08 : 0.14);
        this.pdmg[k] = ranged.damage * 0.12; this.pside[k] = this.side[u]; this.pkind[k] = gun ? PK.Gun : PK.Bomb;
        this.pblast[k] = gun ? 1.5 : 3.5;
      }
      this.emit(gun ? Ev.Rifle : Ev.Cannon, this.x[u], this.y[u]);
    }
  }

  private updateRegiments() {
    const t = this.time;
    for (const r of this.regiments) {
      // Arrivals and scripted orders.
      if (!r.arrived && t >= (r.def.arrive ?? 0)) {
        r.arrived = true;
        for (const u of r.units) if (this.state[u] === State.Waiting) this.state[u] = State.Active;
        this.emit(Ev.Horn, r.ax, r.ay);
      }
      const orders = r.def.orders;
      while (orders && r.orderIdx < orders.length && orders[r.orderIdx].at <= t) {
        const o = orders[r.orderIdx++];
        if (r.routed && !r.surrendered && (o.order === 'charge' || o.order === 'advance') && r.alive > r.initial * 0.25) {
          // Officers drive the broken men back into line (Herodotus 7.223: "with whips").
          r.routed = false; r.morale = 0.5;
          for (const u of r.units) if (this.state[u] === State.Routing) this.state[u] = State.Active;
          r.ax = r.cx; r.ay = r.cy;
        }
        if (!r.routed && !r.surrendered) this.applyOrder(r, o.order, o.waypoint, o.target, o.leave, o.speed);
        if (o.vigour !== undefined) r.vigour = o.vigour;
        if (o.panic && !r.routed && !r.surrendered) this.rout(r);
      }

      const fallsAt = r.def.commanderFalls ? r.def.commanderFallsAt : undefined;
      if (fallsAt !== undefined && t >= fallsAt && t - DT < fallsAt && this.live(r.commanderUnit)) this.kill(r.commanderUnit, State.Dead);

      let sx = 0, sy = 0, alive = 0;
      for (const u of r.units) {
        const st = this.state[u];
        if (st === State.Active || st === State.Routing || st === State.Surrendered) { sx += this.x[u]; sy += this.y[u]; alive++; }
      }
      r.alive = alive;
      if (alive) { r.cx = sx / alive; r.cy = sy / alive; }
      // The fleeing crowd moves on to the next leg of its route.
      if (r.routed && alive) {
        while (r.fleeIdx < r.fleePath.length - 1 && Math.hypot(r.fleePath[r.fleeIdx].x - r.cx, r.fleePath[r.fleeIdx].y - r.cy) < 30) r.fleeIdx++;
      }
      if (!alive || !r.arrived) continue;
      if (r.type.ship) { this.fleet!.command(r); continue; }
      if (r.type.jet) { this.flyJet(r); continue; }

      // Nearest enemy regiment still fighting, or the scripted target.
      let best: Regiment | null = null, bestD = Infinity;
      for (const o of this.regiments) {
        if (o.side === r.side || o.alive === 0 || o.routed || o.surrendered || !o.arrived || o.type.flies || o.type.ship) continue;
        if (r.forcedTarget && o.def.name === r.forcedTarget) { best = o; bestD = (o.cx - r.cx) ** 2 + (o.cy - r.cy) ** 2; break; }
        const d = (o.cx - r.cx) ** 2 + (o.cy - r.cy) ** 2;
        if (d < bestD) { bestD = d; best = o; }
      }
      r.target = best;
      const tdist = Math.sqrt(bestD);

      if (r.surrendered) {
        if (r.waypoint) this.march(r, r.waypoint.x, r.waypoint.y, 0.5, 0);
        continue;
      }

      // Morale: recover out of contact; break when it runs out; rally later.
      if (r.engaged === 0 && !r.routed) r.morale = Math.min(1, r.morale + 0.006 * DT * 30 * DT * 30);
      if (!r.routed && r.morale < 0.15 && r.type.discipline < 1) this.rout(r); // Spartans never break
      if (r.routed) {
        if (this.winner === null && !r.rallied && t - r.routedAt > 25 && tdist > Math.max(25, 70 * this.routScale) && r.type.discipline >= 0.5 && r.alive > r.initial * 0.25) {
          r.routed = false; r.rallied = true; r.morale = 0.45;
          for (const u of r.units) if (this.state[u] === State.Routing) this.state[u] = State.Active;
          r.ax = r.cx; r.ay = r.cy; r.triggered = false;
          if (!(r.order === 'withdraw' && r.leave)) {
            r.order = 'hold';
            // Go back to the plan: the latest scripted order, at the latest scripted position.
            const done = (r.def.orders ?? []).slice(0, r.orderIdx);
            const last = done[done.length - 1];
            const wp = [...done].reverse().find((o) => o.waypoint)?.waypoint;
            if (last && (last.order !== 'withdraw' || last.leave) && last.order !== 'surrender') this.applyOrder(r, last.order, last.order === 'withdraw' ? last.waypoint : wp, last.target, last.leave);
          }
          this.closeRanks(r, true);
          this.emit(Ev.Horn, r.cx, r.cy);
        }
        continue;
      }

      if (r.type.static) continue; // structures stay where they were built
      if (r.walled) this.hackWall(r);
      if (best && !r.triggered && tdist < 50) r.triggered = true;
      if (this.lull > 30 && t > 40 && r.order === 'hold') r.triggered = true;
      const started = t >= (r.def.delay ?? 0);

      // Followers march in their leader's formation until fighting starts.
      if (r.leader && !r.triggered && r.engaged === 0 && r.leader.alive > 0 && !r.leader.routed && started) {
        const L = r.leader, off = r.def.followOffset ?? { x: -10, y: 0 };
        const c = Math.cos(L.facing), s = Math.sin(L.facing);
        const tx = L.ax + c * off.x - s * off.y, ty = L.ay + s * off.x + c * off.y;
        r.ax += (tx - r.ax) * 0.2; r.ay += (ty - r.ay) * 0.2;
        r.facing = L.facing;
        if (L.engaged > 0) r.triggered = true;
        continue;
      }
      if (!started) continue;

      const contact = r.engaged > Math.max(2, r.alive * 0.06);
      r.charging = false;
      r.formT += DT;
      if (r.flankT > 0) r.flankT -= DT;
      if (r.type.siege) { this.siegeMove(r, best, tdist); continue; }
      this.chooseFormation(r, best, tdist, contact);
      if (r.form === 'orb' && r.def.formation !== 'orb') { if (best) this.turnTo(r, best.cx, best.cy); continue; } // stand and fight all round

      switch (r.order) {
        case 'hold':
          if (r.triggered && best && !contact && tdist < 60 && !r.type.ranged) this.march(r, best.cx, best.cy, 0.6, 0);
          else if (best && tdist < 120) this.turnTo(r, best.cx, best.cy, this.pivotLimit(r));
          break;
        case 'defend':
          if (r.waypoint && !r.reachedWaypoint) r.reachedWaypoint = this.march(r, r.waypoint.x, r.waypoint.y, 0.8, 0);
          else if (best && tdist < 150) this.turnTo(r, best.cx, best.cy, this.pivotLimit(r));
          break;
        case 'withdraw': {
          if (!r.waypoint) { r.order = 'hold'; break; }
          const arrived = this.march(r, r.waypoint.x, r.waypoint.y, 0.85, 0);
          // Leaving the field: gone once well clear of the enemy.
          if (r.leave && tdist > 220) { for (const u of r.units) if (this.live(u)) this.state[u] = State.Fled; break; }
          if (arrived) {
            if (r.leave) for (const u of r.units) { if (this.live(u)) this.state[u] = State.Fled; }
            r.order = r.def.reserve ? 'defend' : 'hold'; r.triggered = false; r.waypoint = null;
          }
          break;
        }
        case 'shoot':
          if (best && tdist < 160) this.turnTo(r, best.cx, best.cy);
          if (r.waypoint && !r.reachedWaypoint) r.reachedWaypoint = this.march(r, r.waypoint.x, r.waypoint.y, 0.8, 0);
          break;
        case 'skirmish': {
          if (r.waypoint && !r.reachedWaypoint) { r.reachedWaypoint = this.march(r, r.waypoint.x, r.waypoint.y, 0.8, 0); break; }
          if (!best) break;
          const range = r.type.ranged?.range ?? 60;
          const hasAmmo = r.units.some((u) => this.ammo[u] > 0 && this.state[u] === State.Active);
          if (!hasAmmo || this.lull > 30) { this.march(r, best.cx, best.cy, 0.8, 0); break; }
          // Fall back from approaching melee troops; otherwise close to shooting range.
          if (tdist < range * 0.35 && !best.type.ranged) {
            const dx = r.ax - best.cx, dy = r.ay - best.cy, l = Math.hypot(dx, dy) || 1;
            const bx = r.ax + (dx / l) * 20, by = r.ay + (dy / l) * 20;
            if (this.terrain.walkable(bx, by)) { r.ax += (dx / l) * r.type.speed * 0.9 * DT; r.ay += (dy / l) * r.type.speed * 0.9 * DT; }
            this.turnTo(r, best.cx, best.cy);
          } else if (tdist > range * 0.8) this.march(r, best.cx, best.cy, 0.8, range * 0.75);
          else this.turnTo(r, best.cx, best.cy);
          break;
        }
        case 'advance':
        case 'charge': {
          if (r.waypoint && !r.reachedWaypoint) {
            r.reachedWaypoint = this.march(r, r.waypoint.x, r.waypoint.y, 0.8, 0);
            break;
          }
          if (!best) break;
          if (r.mounted) { this.cavalry(r, best, tdist, contact); break; }
          // In contact the rear ranks push the front forward, slowly.
          if (contact) { this.march(r, best.cx, best.cy, 0.12, 0); break; }
          // Riflemen (and standoff vehicles) advance to effective range and fight it out with fire; only a 'charge' order closes in.
          if (r.order === 'advance' && (r.type.weapon === 'rifle' || r.type.standoff) && r.type.ranged && tdist < r.type.ranged.range * 0.55 && r.alive > 0) {
            r.fireT += DT;
            this.turnTo(r, best.cx, best.cy);
            break;
          }
          if (r.def.flank && this.flankManoeuvre(r, best, tdist)) break;
          const run = r.order === 'charge' || tdist < 40;
          r.charging = run && tdist < 40;
          this.march(r, best.cx, best.cy, run ? 1.0 : 0.9, 0);
          break;
        }
      }
    }

    this.separate(DT);

    // Reserves relieve worn-out or broken regiments (once a second).
    if (Math.floor(t) !== Math.floor(t - DT)) this.relieve();

    // Close the ranks every few seconds so rear ranks step into gaps.
    if (Math.floor(t / 3) !== Math.floor((t - DT) / 3)) {
      for (const r of this.regiments) if (r.alive && !r.routed) this.closeRanks(r);
    }
    // Fit formations to the ground once a second.
    if (Math.floor(t) !== Math.floor(t - DT)) for (const r of this.regiments) if (r.alive && r.arrived) this.fitToTerrain(r);
  }

  private relieve() {
    for (const res of this.regiments) {
      if (!res.def.reserve || res.committed || !res.arrived || res.alive < res.initial * 0.6 || res.routed || res.surrendered) continue;
      let worst: Regiment | null = null, worstD = Infinity;
      for (const f of this.regiments) {
        if (f.side !== res.side || f === res || f.def.reserve && !f.committed || f.relievedBy || f.surrendered || !f.arrived) continue;
        const spent = f.routed || f.alive < f.initial * (f.def.order === 'defend' ? 0.7 : 0.45);
        if (!spent || f.alive === 0 && !f.routed) continue;
        const d = Math.hypot(f.cx - res.cx, f.cy - res.cy);
        if (d < 260 && d < worstD) { worstD = d; worst = f; }
      }
      if (!worst) continue;
      res.committed = true;
      worst.relievedBy = res;
      const post = { x: worst.def.x, y: worst.def.y };
      const home = { x: res.ax, y: res.ay };
      this.applyOrder(res, 'defend', post);
      res.order = 'defend'; res.facing = worst.def.facing;
      if (!worst.routed && worst.alive > 0) {
        this.applyOrder(worst, 'withdraw', home);
        // After falling back they stand as the new reserve.
        worst.def = { ...worst.def, reserve: true, x: home.x, y: home.y };
        worst.committed = false;
        worst.relievedBy = null;
      }
      this.emit(Ev.Trumpet, res.cx, res.cy);
      this.messages.push(`${cap(theName(res.def.name))} move up to relieve ${theName(worst.def.name)}.`);
    }
  }

  /** Picks the formation for the moment: column on long marches, battle formation near the enemy, orb when surrounded. */
  private chooseFormation(r: Regiment, best: Regiment | null, tdist: number, contact: boolean) {
    const battle: Formation = r.def.formation ?? 'line';
    // Surrounded? Count the sides we are being attacked from.
    const th = r.threat, sum = th[0] + th[1] + th[2] + th[3];
    let sides = 0;
    for (let k = 0; k < 4; k++) if (th[k] > Math.max(2, sum * 0.12)) sides++;
    const canOrb = !r.mounted && r.type.discipline >= 0.8 && battle !== 'loose' && battle !== 'wedge' && r.alive >= 12;
    if (canOrb && sides >= 3 && r.engaged > 8) r.surroundT += DT;
    else r.surroundT = Math.max(0, r.surroundT - DT * 0.5);
    if (r.form !== 'orb' && r.surroundT > 2.5) {
      this.setForm(r, 'orb');
      this.messages.push(`Surrounded, ${theName(r.def.name)} form a circle facing outwards.`);
      return;
    }
    if (r.form === 'orb') {
      if (battle !== 'orb' && sides <= 1 && r.formT > 20) { r.surroundT = 0; this.setForm(r, battle); }
      return;
    }
    if (!GRID_FORMS.has(battle) || (r.leader && !r.triggered)) return;
    // March in column, deploy into battle formation when the enemy draws near.
    const dest = r.waypoint && !r.reachedWaypoint ? r.waypoint
      : (r.order === 'advance' || r.order === 'charge') && best ? { x: best.cx, y: best.cy } : null;
    const destD = dest ? Math.hypot(dest.x - r.ax, dest.y - r.ay) : 0;
    const inColumn = r.form === 'column';
    const enemyNear = !!best && tdist < (inColumn ? 160 : 200);
    const wantColumn = !!dest && destD > (inColumn ? 120 : 250) && !enemyNear && !contact && r.engaged === 0;
    if (wantColumn && r.form !== 'column' && r.formT > 3) this.setForm(r, 'column');
    else if (!wantColumn && r.form === 'column') this.setForm(r, battle);
    else if (!wantColumn && r.form !== battle && r.formT > 3) this.setForm(r, battle);
  }

  /**
   * When the enemy is busy fighting someone else, swing round to his flank or rear before going in.
   * Returns true while the manoeuvre is under way (the caller should not move the regiment itself).
   */
  private flankManoeuvre(r: Regiment, best: Regiment, tdist: number): boolean {
    if (r.flankT > 0) return false; // committed to the attack
    if (r.flankPt) {
      if (this.march(r, r.flankPt.x, r.flankPt.y, r.mounted ? 0.8 : 0.9, 0) || Math.hypot(r.flankPt.x - r.ax, r.flankPt.y - r.ay) < 12) {
        r.flankPt = null; r.flankT = 25;
        this.emit(Ev.Cry, r.cx, r.cy);
      } else if (best.engaged < 3 || tdist < 25) { r.flankPt = null; r.flankT = 10; } // the chance has gone, or he turned on us
      return !!r.flankPt;
    }
    if (tdist < 40 || tdist > 320 || best.engaged < Math.max(4, best.alive * 0.1)) return false;
    const fx = Math.cos(best.facing), fy = Math.sin(best.facing);
    const vx = r.cx - best.cx, vy = r.cy - best.cy, l = Math.hypot(vx, vy) || 1;
    if ((vx * fx + vy * fy) / l < 0.35) return false; // already on his flank or behind him
    const px = -fy, py = fx;
    const near = (vx * px + vy * py) >= 0 ? 1 : -1;
    const half = (best.width * best.spacing) / 2 + (r.mounted ? 30 : 20);
    for (const side of [near, -near]) {
      const tx = best.cx + px * side * half - fx * (r.mounted ? 25 : 8);
      const ty = best.cy + py * side * half - fy * (r.mounted ? 25 : 8);
      if (this.terrain.walkable(tx, ty) && this.terrain.findPath(r.ax, r.ay, tx, ty)) {
        r.flankPt = { x: tx, y: ty };
        return true;
      }
    }
    r.flankT = 10; // no way round: go straight in
    return false;
  }

  /** Cavalry: charge in, fight briefly, pull back, reform, charge again. */
  private cavalry(r: Regiment, best: Regiment, tdist: number, contact: boolean) {
    r.cavT += DT;
    const heavy = r.type.chargeBonus >= 2.5 && r.type.armour >= 0.35;
    switch (r.cav) {
      case 'approach':
        if (!contact && this.flankManoeuvre(r, best, tdist)) break;
        r.charging = tdist < 60;
        this.march(r, best.cx, best.cy, r.charging ? 1.0 : 0.6, 0);
        if (contact) {
          if (!r.cavHome) r.cavT = 0;
          r.cavHome = r.cavHome ?? { x: 0, y: 0 };
          // Heavy horse that is winning stays in; others disengage after a few seconds.
          const stay = heavy && (best.morale < 0.5 || r.morale > 0.8);
          if (r.cavT > (heavy ? 9 : 5) && !stay) {
            const dx = r.cx - best.cx, dy = r.cy - best.cy, l = Math.hypot(dx, dy) || 1;
            let hx = r.cx + (dx / l) * 60, hy = r.cy + (dy / l) * 60;
            if (!this.terrain.walkable(hx, hy)) { hx = r.cx + (dx / l) * 25; hy = r.cy + (dy / l) * 25; }
            r.cavHome = { x: hx, y: hy };
            r.cav = 'withdraw'; r.cavT = 0;
            r.ax = r.cx; r.ay = r.cy;
          }
        } else if (r.cavHome && r.cavT > 3) r.cavHome = null;
        break;
      case 'withdraw':
        if (!r.cavHome || this.march(r, r.cavHome.x, r.cavHome.y, 1.0, 0) || r.cavT > 15) { r.cav = 'reform'; r.cavT = 0; }
        break;
      case 'reform':
        this.turnTo(r, best.cx, best.cy);
        if (r.cavT > 3) { r.cav = 'approach'; r.cavT = 0; r.cavHome = null; this.emit(Ev.Cry, r.cx, r.cy); }
        break;
    }
  }

  /** A long line holding a position wheels only a little, or it would open gaps at its ends. */
  private pivotLimit(r: Regiment) {
    if (r.form === 'loose' || r.form === 'orb' || r.mounted || r.width < 25) return Infinity;
    return Math.hypot(r.ax - r.def.x, r.ay - r.def.y) < 30 ? 0.35 : Infinity;
  }

  private turnTo(r: Regiment, tx: number, ty: number, limit = Infinity) {
    let want = Math.atan2(ty - r.ay, tx - r.ax);
    if (limit < Math.PI) {
      const home = r.def.facing;
      want = home + Math.max(-limit, Math.min(limit, wrapAngle(want - home)));
    }
    const da = wrapAngle(want - r.facing);
    const rate = (r.mounted ? 0.5 : 0.3) * DT;
    r.facing += Math.max(-rate, Math.min(rate, da));
  }

  /** Moves the anchor toward (tx,ty) along a terrain-aware path. Returns true on arrival. */
  private march(r: Regiment, tx: number, ty: number, pace: number, stopAt: number): boolean {
    const dist = Math.hypot(tx - r.ax, ty - r.ay);
    if (dist <= Math.max(3, stopAt)) return true;
    if (r.type.flies) { // straight over everything
      const s = Math.min(dist, (r.speedOverride || r.type.speed * pace) * DT);
      this.turnTo(r, tx, ty);
      r.ax += ((tx - r.ax) / dist) * s; r.ay += ((ty - r.ay) / dist) * s;
      return false;
    }
    r.pathT -= DT;
    const moved = !r.pathFor || Math.hypot(r.pathFor.x - tx, r.pathFor.y - ty) > 15;
    if (r.pathT <= 0 || moved) {
      const path = this.terrain.findPath(r.ax, r.ay, tx, ty), works = this.terrain.works;
      r.path = path ?? [{ x: tx, y: ty }];
      r.walled = false;
      // Shut out: make for the wall or gate in the way and break it down.
      const shut = !path && works.any ? works.between(r.ax, r.ay, tx, ty) : -1;
      if (shut >= 0) {
        const [mx, my] = works.mid(shut), d = Math.hypot(mx - r.ax, my - r.ay) || 1, back = Math.min(d, 5);
        r.path = [{ x: mx - ((mx - r.ax) / d) * back, y: my - ((my - r.ay) / d) * back }];
        r.walled = r.order === 'advance' || r.order === 'charge';
      }
      r.pathFor = { x: tx, y: ty };
      r.pathT = 2 + this.rand();
    }
    while (r.path.length > 1 && Math.hypot(r.path[0].x - r.ax, r.path[0].y - r.ay) < 5) r.path.shift();
    const p = r.path[0] ?? { x: tx, y: ty };
    const dx = p.x - r.ax, dy = p.y - r.ay, d = Math.hypot(dx, dy) || 1;
    // Face the enemy when close, otherwise the direction of travel.
    const lim = r.order === 'hold' ? this.pivotLimit(r) : Infinity;
    if (dist < 50) this.turnTo(r, tx, ty, lim); else this.turnTo(r, p.x, p.y, lim);
    // Don't run off and leave the men behind.
    let lag = 0, cnt = 0;
    for (let k = 0; k < r.units.length; k += 7) {
      const u = r.units[k];
      if (this.state[u] !== State.Active) continue;
      const [sx, sy] = this.slotPos(r, this.slot[u]);
      lag += Math.hypot(sx - this.x[u], sy - this.y[u]); cnt++;
    }
    const cohesion = cnt ? Math.max(0.55, 1 - (lag / cnt) / 14) : 1;
    const cap = r.charging || r.def.marchSpeed === undefined ? Infinity : r.def.marchSpeed;
    const own = r.speedOverride || r.type.speed * pace * FORM[r.form].speed;
    const step = Math.min(d, Math.min(own, r.speedOverride ? Infinity : cap) * cohesion * DT);
    const a = Math.atan2(dy, dx);
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {
      const nx = r.ax + Math.cos(a + off) * step, ny = r.ay + Math.sin(a + off) * step;
      if (this.terrain.walkable(nx, ny)) { r.ax = nx; r.ay = ny; return false; }
    }
    // Boxed in: drift toward where the men actually are, and re-plan.
    r.ax += (r.cx - r.ax) * 0.05; r.ay += (r.cy - r.ay) * 0.05;
    r.pathT = 0;
    return false;
  }

  /** Men at a wall or gate chop, pry and climb at it: quick on timber, hopeless on stone. */
  private hackWall(r: Regiment) {
    const works = this.terrain.works, near = works.near(r.ax, r.ay);
    if (!near || (r.order !== 'advance' && r.order !== 'charge')) { r.walled = false; return; }
    for (const i of near) {
      const [mx, my] = works.mid(i);
      if (!works.standing(i) || Math.hypot(mx - r.ax, my - r.ay) > 14) continue;
      const men = Math.min(30, r.alive);
      this.damageWork(i, men * r.type.meleeDamage * WORK_STATS[works.pieces[i].kind].hack * DT);
      return;
    }
  }

  private damageWork(i: number, amount: number) {
    const works = this.terrain.works, p = works.pieces[i];
    if (!works.standing(i)) return;
    p.hp -= amount;
    if (p.hp > 0) return;
    this.terrain.openWork(i, WorkState.Breached);
    const [x, y] = works.mid(i);
    this.puff(x, y, 5);
    this.emit(Ev.Shell, x, y);
    // Named walls are announced by name; every wall only the first time it is broken.
    const what = p.name ?? (p.kind === 'gate' ? 'gate' : p.kind === 'wall' ? 'wall' : 'palisade');
    this.announce(p.kind === 'gate' ? `The ${what} is broken open!` : p.kind === 'wall' ? `The ${what} is breached!` : `The ${what} is broken through!`);
  }

  private announce(text: string) {
    if (this.announced.has(text)) return;
    this.announced.add(text);
    this.messages.push(text);
  }

  /** Siege machines: rams and towers head for the wall in the way; engines roll up until they are in range. */
  private siegeMove(r: Regiment, best: Regiment | null, tdist: number) {
    const works = this.terrain.works, kind = r.type.siege;
    if (r.order === 'withdraw') { if (r.waypoint) this.march(r, r.waypoint.x, r.waypoint.y, 1, 0); return; }
    if (r.waypoint && !r.reachedWaypoint) { r.reachedWaypoint = this.march(r, r.waypoint.x, r.waypoint.y, 1, 0); return; }
    if (!best || (r.order !== 'advance' && r.order !== 'charge')) return;
    let w = works.any ? works.between(r.ax, r.ay, best.cx, best.cy) : -1;
    if (kind === 'boulder' || kind === 'bolt') {
      // Shoot from well inside range; walls in the way are themselves the target.
      const range = r.type.ranged!.range;
      const dist = w >= 0 ? Math.hypot(works.mid(w)[0] - r.ax, works.mid(w)[1] - r.ay) : tdist;
      if (dist > range * 0.8) this.march(r, best.cx, best.cy, 1, range * 0.7);
      else this.turnTo(r, best.cx, best.cy);
      return;
    }
    if (w < 0) { if (tdist > 30) this.march(r, best.cx, best.cy, 1, 25); return; }
    if (kind === 'ram') {
      // A ram goes for a gate if there is one close by.
      const [wx, wy] = works.mid(w);
      let bd = 90;
      works.pieces.forEach((p, i) => {
        const [mx, my] = works.mid(i), d = Math.hypot(mx - wx, my - wy);
        if (p.kind === 'gate' && works.standing(i) && d < bd) { bd = d; w = i; }
      });
    }
    const [mx, my] = works.mid(w), d = Math.hypot(mx - r.ax, my - r.ay) || 1;
    const stop = r.type.radius + 1.8;
    if (d > 18) { this.march(r, mx - ((mx - r.ax) / d) * 14, my - ((my - r.ay) / d) * 14, 1, 0); return; }
    this.turnTo(r, mx, my);
    if (d > stop) {
      const s = Math.min(d - stop, r.type.speed * DT);
      r.ax += ((mx - r.ax) / d) * s; r.ay += ((my - r.ay) / d) * s;
    }
    if (d > stop + 1 || !r.units.some((u) => this.state[u] === State.Active && Math.hypot(this.x[u] - mx, this.y[u] - my) < stop + 3)) return;
    if (kind === 'ram') {
      this.damageWork(w, 40 * DT);
      if (Math.floor(this.time / 2) !== Math.floor((this.time - DT) / 2)) this.emit(Ev.HitBlock, mx, my);
    } else if ((r.dockT += DT) > 6) {
      r.dockT = 0;
      this.terrain.openWork(w, WorkState.Bridged);
      this.announce(`${r.def.name} drops its bridge onto the wall!`);
    }
  }

  /**
   * One structure or siege machine: returns where its crew wants to drive it, and shoots when loaded. Embrasures
   * only cover their arc; stone throwers aim at a wall standing between them and the enemy before anything else.
   */
  private machine(i: number, r: Regiment, ut: UnitType, started: boolean): [number, number] {
    let dvx = 0, dvy = 0;
    if (!ut.static) {
      const [sx, sy] = this.slotPos(r, this.slot[i]);
      const dx = sx - this.x[i], dy = sy - this.y[i], d = Math.hypot(dx, dy);
      if (d > 0.3) { dvx = dx / d; dvy = dy / d; this.facing[i] += wrapAngle(Math.atan2(dy, dx) - this.facing[i]) * 0.05; }
      else this.facing[i] += wrapAngle(r.facing - this.facing[i]) * 0.05;
    }
    const rg = ut.ranged;
    if (!rg || !started || this.rcd[i] > 0 || this.ammo[i] <= 0 || r.order === 'withdraw' || r.order === 'surrender') return [dvx, dvy];
    const x = this.x[i], y = this.y[i], rk = this.rangeK, min = (ut.minRange ?? 3) * rk;
    const covers = (tx: number, ty: number) => ut.arc === undefined || Math.abs(wrapAngle(Math.atan2(ty - y, tx - x) - r.def.facing)) <= ut.arc;
    const inReach = (tx: number, ty: number) => { const d = Math.hypot(tx - x, ty - y); return d >= min && d <= rg.range && covers(tx, ty); };
    const shoot = (tx: number, ty: number) => {
      const kind = ut.siege === 'boulder' ? PK.Boulder : ut.siege === 'bolt' ? PK.Bolt : ut.weapon === 'cannon' ? PK.Shell : ut.weapon === 'rifle' ? PK.Bullet : PK.Arrow;
      this.fire(i, tx, ty, rg.damage, rg.spread, rg.range, kind);
      this.ammo[i]--;
      this.rcd[i] = (rg.cooldown / Math.max(0.05, r.vigour)) * (0.8 + this.rand() * 0.4);
      if (!ut.art) this.facing[i] = Math.atan2(ty - y, tx - x);
    };
    // The nearest enemy regiment we can bear on.
    let foe: Regiment | null = null, bd = Infinity;
    for (const o of this.regiments) {
      if (o.side === r.side || !o.alive || o.routed || o.surrendered || !o.arrived || o.type.flies) continue;
      const d = Math.hypot(o.cx - x, o.cy - y);
      if (d < bd && d <= rg.range + 30 * rk && covers(o.cx, o.cy)) { bd = d; foe = o; }
    }
    const works = this.terrain.works;
    if (ut.siege === 'boulder' && works.any && r.target) {
      const w = works.between(x, y, r.target.cx, r.target.cy);
      if (w >= 0 && works.pieces[w].side !== r.side && inReach(...works.mid(w))) { shoot(...works.mid(w)); return [dvx, dvy]; }
    }
    if (foe) {
      for (let tries = 0; tries < 6; tries++) {
        const pick = foe.units[(this.rand() * foe.units.length) | 0];
        if (!this.live(pick) || !inReach(this.x[pick], this.y[pick])) continue;
        if (ut.siege !== 'boulder' && this.friendNear(this.x[pick], this.y[pick], r.side, Math.max(0.6, 4 * rk))) continue;
        shoot(this.x[pick], this.y[pick]);
        return [dvx, dvy];
      }
    }
    this.rcd[i] = 0.5; // nothing in sight: look again shortly
    return [dvx, dvy];
  }

  private rout(r: Regiment) {
    r.routed = true;
    r.routedAt = this.time;
    for (const u of r.units) if (this.state[u] === State.Active) this.state[u] = State.Routing;
    this.planFlight(r);
    for (const o of this.regiments) {
      if (o.side !== r.side || o === r || o.routed) continue;
      if (Math.hypot(o.cx - r.cx, o.cy - r.cy) < 90) o.morale -= 0.15 * (1.2 - o.type.discipline);
    }
  }

  /**
   * Where a broken regiment runs: its scripted exit if it has one, otherwise towards its own
   * side's rear, bent away from the enemies close by, as far as the map allows.
   */
  private planFlight(r: Regiment) {
    const tr = this.terrain, W = tr.def.width, H = tr.def.height, k = this.routScale;
    r.fleePt = null; r.fleePath = []; r.fleeIdx = 0;
    const exit = r.def.orders?.find((o) => o.order === 'withdraw' && o.leave && o.waypoint)?.waypoint;
    let tx: number, ty: number;
    if (exit) { tx = exit.x; ty = exit.y; }
    else {
      const home = this.homeDir.get(r.side) ?? { x: 0, y: 0 };
      let ax = 0, ay = 0;
      for (const o of this.regiments) {
        if (o.side === r.side || !o.alive || o.routed || o.surrendered || !o.arrived) continue;
        const dx = r.cx - o.cx, dy = r.cy - o.cy, d = Math.hypot(dx, dy);
        if (d > Math.max(40, 200 * k) || d < 1) continue;
        const w = o.alive / (d + 20);
        ax += (dx / d) * w; ay += (dy / d) * w;
      }
      const al = Math.hypot(ax, ay);
      let dx = home.x * 0.6 + (al ? (ax / al) * 0.4 : 0), dy = home.y * 0.6 + (al ? (ay / al) * 0.4 : 0);
      if (Math.hypot(dx, dy) < 0.1) { dx = -Math.cos(r.facing); dy = -Math.sin(r.facing); }
      const base = Math.atan2(dy, dx);
      // Try the straight line first, then fan out; keep the bearing that gets farthest on open ground.
      let best = 0, bx = r.cx, by = r.cy;
      for (const off of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
        const c = Math.cos(base + off), sn = Math.sin(base + off);
        let lx = r.cx, ly = r.cy, far = 0;
        for (let d = 20 * k; d < 1500 * k; d += 20 * k) {
          const x = r.cx + c * d, y = r.cy + sn * d;
          if (x < 3 || y < 3 || x > W - 3 || y > H - 3) break;
          if (tr.walkable(x, y)) { lx = x; ly = y; far = d; }
        }
        if (far > best * 1.15) { best = far; bx = lx; by = ly; }
      }
      if (best < 30 * k) return;
      tx = bx; ty = by;
    }
    r.fleePt = { x: tx, y: ty };
    r.fleePath = tr.findPath(r.cx, r.cy, tx, ty) ?? [{ x: tx, y: ty }];
  }

  /**
   * Rout distances (how far a broken regiment runs, when it may rally) are in real metres on
   * life-size maps. On strategic maps drawn at 1:250 they shrink to a few kilometres.
   */
  private get routScale() {
    const ms = this.terrain.def.mapScale ?? 1;
    return ms > 1 ? Math.max(0.03, 1 / Math.sqrt(ms) / 2) : 1;
  }

  /** A named commander who survived the real battle, or whose hour has not come yet: wounded at worst, never killed or drowned. */
  protectedCommander(u: number) {
    const r = this.regiments[this.reg[u]];
    return u === r.commanderUnit && !!r.def.commander && (!r.def.commanderFalls || this.time < (r.def.commanderFallsAt ?? 0));
  }

  /** A hand-to-hand blow. */
  private damage(target: number, amount: number, fromX: number, fromY: number, weapon: Weapon) {
    const tt = this.typeList[this.type[target]];
    const works = this.terrain.works;
    if (works.any && works.blocks(this.x[target], this.y[target], fromX, fromY)) return; // no striking through walls
    if (tt.fortified) amount *= tt.fortified[1]; // plate, timber and masonry
    if (tt.turret) {
      // Blades and rifle butts do nothing to armour; now and then someone gets a grenade through a hatch.
      this.emit(Ev.HitMetal, this.x[target], this.y[target]);
      if (weapon !== 'cannon' && this.rand() < 0.015 * (1 - tt.armour)) this.wound(target, tt.hp);
      return;
    }
    let red = tt.armour;
    const dot = this.bearing(target, fromX, fromY);
    let blocked = false;
    if (dot > 0.2 && tt.shieldBlock > 0) {
      const tr = this.regiments[this.reg[target]];
      const close = this.state[target] === State.Active ? FORM[tr.form].block : 0; // locked shields
      red = Math.min(0.88, red + tt.shieldBlock + close);
      blocked = this.rand() < tt.shieldBlock;
    } else if (dot < -0.3) {
      amount *= 1.5; // struck from behind
      const r = this.regiments[this.reg[target]];
      r.morale -= 0.4 / r.initial;
    }
    if (this.state[target] === State.Routing) amount *= 1.4;
    this.emit(blocked || weapon === 'axe' ? Ev.HitBlock : Ev.HitMetal, this.x[target], this.y[target]);
    this.wound(target, amount * Math.max(0.05, 1 - red) * (blocked ? 0.35 : 1));
  }

  /**
   * An arrow, bullet, stone or javelin that arrived at a man, or a burst that caught him. `strength` is 1 for a
   * direct hit and less towards the edge of a blast. Returns quietly if it did him no harm.
   */
  private missileHit(target: number, kind: Missile, strength: number, fromX: number, fromY: number) {
    const tt = this.typeList[this.type[target]], m = MISSILES[kind];
    const x = this.x[target], y = this.y[target];
    if (tt.fortified) { this.structureHit(target, kind, 0, strength); return; }
    let chance = m.hit * strength * (this.scenario.damageFactor ?? 1);
    // Men in a trench are hard to hit, unless they have left it to attack.
    if (this.state[target] === State.Active && this.terrain.inTrench(x, y)) {
      const o = this.regiments[this.reg[target]].order;
      if (o !== 'advance' && o !== 'charge') chance *= kind === 'bullet' || kind === 'arrow' || kind === 'javelin' || kind === 'stone' ? 0.3 : 0.4;
    }
    if (this.terrain.def.ground && this.terrain.groundAt(x, y) === GROUND.forest) chance *= 0.5;
    // Men close behind a wall are mostly hidden from anything coming over it.
    const works = this.terrain.works;
    if (works.any) {
      const dx = fromX - x, dy = fromY - y, k = Math.min(1, 6 / (Math.hypot(dx, dy) || 1));
      if (works.blocks(x, y, x + dx * k, y + dy * k)) chance *= 0.25;
    }
    if (this.rand() >= chance) { this.emit(Ev.ArrowGround, x, y); return; }
    let shield = 0;
    if (tt.shieldBlock > 0 && this.bearing(target, fromX, fromY) > 0.2) {
      const close = this.state[target] === State.Active ? FORM[this.regiments[this.reg[target]].form].block : 0;
      shield = Math.min(0.95, tt.shieldBlock * m.shield + close);
    }
    if (this.rand() < shield || this.rand() < Math.min(0.9, tt.armour * m.armour)) { this.emit(Ev.ArrowShield, x, y); return; }
    this.emit(Ev.ArrowFlesh, x, y);
    // A horse takes more stopping than a man.
    const down = m.down * (tt.mount === 'none' ? 1 : 0.7);
    this.wound(target, tt.hp * (this.rand() < down ? 1 : WOUND));
  }

  /**
   * A round that struck a structure or siege machine. Small arms and arrows only now and then find a crewman through
   * an embrasure or past the timbers; a few heavy rounds or stones wreck it. `power` is the gun's damage stat.
   */
  private structureHit(target: number, kind: Missile, power: number, strength: number) {
    const tt = this.typeList[this.type[target]], x = this.x[target], y = this.y[target];
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    if (kind === 'arrow' || kind === 'javelin' || kind === 'stone' || kind === 'bullet' || kind === 'bolt') {
      const chance = tt.fortified![0] * MISSILES[kind].hit * (this.scenario.damageFactor ?? 1);
      if (this.rand() >= chance) { this.emit(Ev.ArrowShield, x, y); return; }
      this.wound(target, tt.hp * 0.34);
      return;
    }
    if (tt.art) { this.emit(Ev.HitMetal, x, y); return; } // a warship shrugs off the odd field-gun shell
    // Share of the whole structure one heavy round takes with it.
    const share = kind === 'shell' ? clamp(power / 100, 0.15, 0.5) : kind === 'tank-shell' ? clamp(power / 300, 0.1, 0.6)
      : kind === 'air-gun' ? 0.05 : 0.34;
    // Sandbags and light timber fall apart twice as fast as concrete.
    this.wound(target, tt.hp * share * strength * (tt.fortified![0] > 0.1 ? 2 : 1));
  }

  /** A round that struck a vehicle: it gets through the armour or it does nothing. */
  private vehicleHit(target: number, kind: Missile, power: number, fromX: number, fromY: number) {
    const tt = this.typeList[this.type[target]];
    const x = this.x[target], y = this.y[target];
    const p = penetrationChance(kind, power, tt.armour, this.bearing(target, fromX, fromY) > 0.5);
    if (this.rand() >= p) { this.emit(Ev.HitMetal, x, y); return; }
    this.wound(target, tt.hp * (this.rand() < 0.75 ? 1 : WOUND));
    if (this.state[target] === State.Dead) this.puff(x, y, -2.5); // it brews up
  }

  /** Cosine of the angle between the way a man or vehicle faces and where the blow comes from. */
  private bearing(target: number, fromX: number, fromY: number) {
    const ax = fromX - this.x[target], ay = fromY - this.y[target];
    return (ax * Math.cos(this.facing[target]) + ay * Math.sin(this.facing[target])) / (Math.hypot(ax, ay) || 1);
  }

  private wound(target: number, dmg: number) {
    this.hp[target] -= dmg;
    this.hitFlash[target] = 1;
    if (this.hp[target] <= 0) {
      // A named commander who survived the real battle is only ever wounded.
      if (this.protectedCommander(target)) { this.hp[target] = 1; return; }
      this.kill(target, State.Dead);
    }
  }

  kill(u: number, how: State) {
    const st = this.state[u];
    if (st !== State.Active && st !== State.Routing && st !== State.Surrendered) return;
    this.state[u] = how;
    this.hp[u] = 0;
    this.vx[u] = 0; this.vy[u] = 0;
    this.lull = 0;
    this.emit(how === State.Drowned ? Ev.Splash : Ev.Death, this.x[u], this.y[u]);
    const r = this.regiments[this.reg[u]];
    r.morale -= ((1.15 - r.type.discipline) / r.initial) * 2.6;
    if (u === r.commanderUnit && r.def.commander) {
      this.messages.push(`${r.def.commander} has fallen.`);
      for (const o of this.regiments) {
        if (o.side !== r.side || o.routed) continue;
        if (Math.hypot(o.cx - r.cx, o.cy - r.cy) < 200) o.morale -= 0.12 * (1.1 - o.type.discipline);
      }
    }
  }

  private fire(i: number, tx: number, ty: number, dmg: number, spread: number, range: number, kind: number) {
    if (this.pCount >= MAX_PROJECTILES) return;
    const k = this.pCount++;
    const d = Math.hypot(tx - this.x[i], ty - this.y[i]);
    const sp = spread * (0.3 + 0.7 * d / range);
    const a = this.rand() * Math.PI * 2, rr = Math.sqrt(this.rand()) * sp;
    this.px0[k] = this.x[i]; this.py0[k] = this.y[i];
    this.px1[k] = tx + Math.cos(a) * rr; this.py1[k] = ty + Math.sin(a) * rr;
    this.pt[k] = 0;
    this.pdur[k] = kind === PK.Bullet ? 0.05 + d / 420 : kind === PK.TankShell ? 0.15 + d / 900 : kind === PK.Rocket ? 1 + d / 200 : kind === PK.Shell ? 0.8 + d / 260 : kind === PK.Boulder ? 1.2 + d / 70 : kind === PK.Bolt ? 0.1 + d / 110 : 0.5 + d / (kind === 2 ? 22 : kind === 3 ? 35 : 45);
    const ut = this.typeList[this.type[i]];
    this.pdmg[k] = dmg; this.pside[k] = this.side[i]; this.pkind[k] = kind; this.pblast[k] = ut.ranged?.blast ?? 0;
    if (kind === PK.Boulder || kind === PK.Bolt) { this.emit(kind === PK.Boulder ? Ev.Sling : Ev.Crossbow, this.x[i], this.y[i]); return; }
    if (kind === PK.TankShell || kind === PK.Rocket) {
      const a0 = Math.atan2(ty - this.y[i], tx - this.x[i]);
      this.puff(this.x[i] + Math.cos(a0) * 2.5, this.y[i] + Math.sin(a0) * 2.5, 1.6);
      this.emit(Ev.Cannon, this.x[i], this.y[i]);
      return;
    }
    if (kind === PK.Bullet || kind === PK.Shell) {
      // Black powder: a cloud of smoke just in front of the muzzle.
      const a0 = Math.atan2(ty - this.y[i], tx - this.x[i]), m = kind === PK.Shell ? 2.5 : 0.9;
      this.puff(this.x[i] + Math.cos(a0) * m, this.y[i] + Math.sin(a0) * m, kind === PK.Shell ? 3.2 : 1.3);
      this.emit(kind === PK.Shell ? Ev.Cannon : Ev.Rifle, this.x[i], this.y[i]);
      return;
    }
    const crossbow = ut.id === 'crossbowman';
    this.emit(kind === 2 ? Ev.Javelin : kind === 3 ? Ev.Sling : crossbow ? Ev.Crossbow : Ev.Bow, this.x[i], this.y[i]);
  }

  /** Turn the turret onto a target and fire once it bears. The hull may be driving somewhere else. */
  private layGun(i: number, r: Regiment, ut: UnitType, started: boolean) {
    const rg = ut.ranged!, x = this.x[i], y = this.y[i];
    const inRange = (j: number) => {
      const d = Math.hypot(this.x[j] - x, this.y[j] - y);
      return d <= rg.range && d >= 6 * this.rangeK;
    };
    let t = this.tgt[i] >= 0 ? this.tgt[i] : this.aimAt[i];
    if (t >= 0 && !(this.live(t) && (t === this.tgt[i] || inRange(t)))) t = -1;
    if (t < 0 && r.target && started && this.ammo[i] > 0 && r.order !== 'surrender') {
      const units = r.target.units;
      for (let tries = 0; tries < 3 && t < 0; tries++) {
        const pick = units[(this.rand() * units.length) | 0];
        if (this.live(pick) && inRange(pick)) t = pick;
      }
    }
    this.aimAt[i] = t;
    const want = t >= 0 ? Math.atan2(this.y[t] - y, this.x[t] - x) : this.facing[i];
    const off = wrapAngle(want - this.turret[i]);
    this.turret[i] += Math.max(-TURRET_RATE * DT, Math.min(TURRET_RATE * DT, off));
    if (t < 0 || t === this.tgt[i] || Math.abs(off) > 0.08 || this.rcd[i] > 0 || this.ammo[i] <= 0 || !started) return;
    this.rcd[i] = (rg.cooldown / Math.max(0.05, r.vigour)) * (0.8 + this.rand() * 0.4);
    this.aimAt[i] = -1;
    if (this.friendNear(this.x[t], this.y[t], r.side, Math.max(0.6, 4 * this.rangeK))) return;
    this.fire(i, this.x[t], this.y[t], rg.damage, rg.spread, rg.range, ut.id === 'mlrs' ? PK.Rocket : ut.id === 'm109' ? PK.Shell : PK.TankShell);
    this.ammo[i]--;
    this.muzzle[i] = 1;
  }

  /** A bow shot from a ship's deck (sim/naval.ts decides what it hits). */
  arrow(i: number, tx: number, ty: number) { this.fire(i, tx, ty, 0, 6, 110, PK.Arrow); }

  /** Spray thrown up where hulls strike. */
  splash(x: number, y: number, size: number) { this.puff(x, y, size); }

  /** A puff of gun smoke (size = radius in metres). */
  private puff(x: number, y: number, size: number) {
    const k = this.puffNext;
    this.puffNext = (k + 1) % MAX_PUFFS;
    this.puffX[k] = x; this.puffY[k] = y; this.puffAge[k] = 0; this.puffSize[k] = size;
  }

  /** A shell bursts: everyone of the enemy within the blast radius is hit, less so further out. */
  private burst(x: number, y: number, side: number, kind: Missile, dmg: number, blast: number, fromX: number, fromY: number, fire = 0) {
    this.emit(Ev.Shell, x, y);
    this.puff(x, y, fire ? -fire : blast * 0.55); // a negative size is an air strike: flame, then dust
    const { rCols, rRows, cellStart, cellItems, cellKey } = this;
    const works = this.terrain.works;
    for (const i of works.any ? works.near(x, y) ?? [] : []) {
      const p = works.pieces[i], wx = p.x2 - p.x1, wy = p.y2 - p.y1;
      if (p.side === side) continue;
      const t = Math.max(0, Math.min(1, ((x - p.x1) * wx + (y - p.y1) * wy) / (wx * wx + wy * wy)));
      if (Math.hypot(x - p.x1 - wx * t, y - p.y1 - wy * t) < blast + 2) this.damageWork(i, dmg * 1.5);
    }
    // Structures count from their edge, not their middle.
    const big = this.bigRadius > 1.1 ? this.bigRadius - 0.45 : 0, sweep = blast + big;
    const x0 = Math.max(0, ((x - sweep) / GRID) | 0), x1 = Math.min(rCols - 1, ((x + sweep) / GRID) | 0);
    const y0 = Math.max(0, ((y - sweep) / GRID) | 0), y1 = Math.min(rRows - 1, ((y + sweep) / GRID) | 0);
    const hit: number[] = [];
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const key = cy * rCols + cx, c = this.bucket(cx, cy);
      for (let q = cellStart[c]; q < cellStart[c + 1]; q++) {
        const j = cellItems[q];
        if (cellKey[j] !== key) continue;
        if (this.side[j] === side || !this.live(j)) continue;
        const reach = blast + (this.radius[j] > 1.1 ? this.radius[j] - 0.45 : 0);
        if ((this.x[j] - x) ** 2 + (this.y[j] - y) ** 2 < reach * reach) hit.push(j);
      }
    }
    const df = this.scenario.damageFactor ?? 1;
    for (const j of hit) {
      if (!this.live(j)) continue;
      const d = Math.hypot(this.x[j] - x, this.y[j] - y), tt = this.typeList[this.type[j]];
      const big = this.radius[j] > 1.1 ? this.radius[j] - 0.45 : 0;
      if (tt.fortified) { if (d < this.radius[j] + blast * 0.5) this.structureHit(j, kind, dmg / df, 1 - 0.5 * Math.max(0, d - big) / blast); }
      else if (!tt.turret) this.missileHit(j, kind, 0.35 + 0.65 * (1 - d / blast), fromX, fromY);
      else if (d < Math.max(this.radius[j] + 0.6, blast * 0.5)) this.vehicleHit(j, kind, dmg / df, fromX, fromY);
      // A near miss only troubles thin-skinned vehicles: splinters through the plating, a track torn off.
      else if (tt.armour < 0.5 && this.rand() < df * 0.15) this.wound(j, tt.hp * WOUND);
    }
  }

  private updateProjectiles() {
    let w = 0;
    for (let k = 0; k < this.pCount; k++) {
      this.pt[k] += DT;
      if (this.pt[k] >= this.pdur[k]) {
        const x = this.px1[k], y = this.py1[k], side = this.pside[k];
        const air = this.pkind[k] === PK.Gun ? 2.5 : this.pkind[k] === PK.Bomb ? 6 : 0;
        const pk = this.pkind[k], flame = air || (pk === PK.TankShell ? 1.8 : pk === PK.Rocket ? 3.5 : 0);
        if (pk === PK.Boulder) { this.burst(x, y, side, 'boulder', this.pdmg[k], this.pblast[k], this.px0[k], this.py0[k]); continue; }
        if ((pk === PK.Shell || pk === PK.TankShell || pk === PK.Rocket || air) && this.pblast[k] > 0) { this.burst(x, y, side, MISSILE_OF[pk], this.pdmg[k], this.pblast[k], this.px0[k], this.py0[k], flame); continue; }
        let best = -1, bd = Infinity;
        const { rCols, rRows, cellStart, cellItems, cellKey } = this;
        const hr = this.bigRadius > 1.1 ? this.bigRadius + 0.25 : 1.2;
        const cx0 = Math.max(0, ((x - hr) / GRID) | 0), cx1 = Math.min(rCols - 1, ((x + hr) / GRID) | 0);
        const cy0 = Math.max(0, ((y - hr) / GRID) | 0), cy1 = Math.min(rRows - 1, ((y + hr) / GRID) | 0);
        for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
          const key = cy * rCols + cx, c = this.bucket(cx, cy);
          for (let q = cellStart[c]; q < cellStart[c + 1]; q++) {
            const j = cellItems[q];
            if (cellKey[j] !== key) continue;
            if (this.side[j] === side || !this.live(j)) continue;
            const tr = this.radius[j] + 0.25;
            const d = (this.x[j] - x) ** 2 + (this.y[j] - y) ** 2;
            if (d < tr * tr && d < bd) { bd = d; best = j; }
          }
        }
        if (best >= 0 && this.typeList[this.type[best]].turret) this.vehicleHit(best, MISSILE_OF[pk], this.pdmg[k], this.px0[k], this.py0[k]);
        else if (best >= 0) this.missileHit(best, MISSILE_OF[pk], 1, this.px0[k], this.py0[k]);
        else if (this.fleet) this.fleet.missile(x, y, side);
        else this.emit(Ev.ArrowGround, x, y);
        continue;
      }
      if (w !== k) {
        this.px0[w] = this.px0[k]; this.py0[w] = this.py0[k]; this.px1[w] = this.px1[k]; this.py1[w] = this.py1[k];
        this.pt[w] = this.pt[k]; this.pdur[w] = this.pdur[k]; this.pdmg[w] = this.pdmg[k];
        this.pside[w] = this.pside[k]; this.pkind[w] = this.pkind[k]; this.pblast[w] = this.pblast[k];
      }
      w++;
    }
    this.pCount = w;
  }

  private updateIce() {
    const tr = this.terrain;
    if (!tr.def.frozen) return;
    const load = tr.iceLoad;
    load.fill(0);
    if (this.heavyLoad.length !== load.length) this.heavyLoad = new Float32Array(load.length);
    else this.heavyLoad.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (!this.live(i) && this.state[i] !== State.Surrendered) continue;
      if (!tr.isWater(this.x[i], this.y[i])) continue;
      const wt = this.typeList[this.type[i]].weight;
      const c = tr.iceIndex(this.x[i], this.y[i]);
      load[c] += wt;
      if (wt >= HEAVY) this.heavyLoad[c] += wt;
    }
    const area = tr.iceCell * tr.iceCell;
    const strength = tr.def.iceStrength ?? 400;
    const thin = tr.def.thinIce;
    for (let c = 0; c < load.length; c++) {
      if (!load[c]) continue;
      let bearing = load[c];
      if (thin) {
        // Thin patches give way only under armoured riders (knight plus barded horse).
        const cx = (c % tr.iceCols + 0.5) * tr.iceCell, cy = (Math.floor(c / tr.iceCols) + 0.5) * tr.iceCell;
        bearing = thin.some((p) => this.time >= (p.from ?? 0) && (cx - p.x) ** 2 + (cy - p.y) ** 2 < p.r * p.r) ? this.heavyLoad[c] : 0;
      }
      if (tr.ice[c] && bearing / area > strength && this.rand() < 0.02) {
        tr.ice[c] = 0;
        tr.iceDirty = true;
        this.emit(Ev.IceCrack, (c % tr.iceCols + 0.5) * tr.iceCell, (Math.floor(c / tr.iceCols) + 0.5) * tr.iceCell);
      }
    }
  }

  // ---------------------------------------------------------------- main step

  step() {
    this.time += DT;
    if (this.winner !== null && this.time - this.wonAt > 120) { this.decayFlash(); this.updateProjectiles(); this.agePuffs(); return; }
    this.lull += DT;
    this.applyWeather();
    this.buildGrid();
    this.updateRegiments();
    for (const r of this.regiments) { r.engaged = 0; r.threat.fill(0); }
    this.attackersNext.fill(0);

    const tr = this.terrain;
    const W = tr.def.width, H = tr.def.height;
    for (let i = 0; i < this.n; i++) {
      const st = this.state[i];
      if (st !== State.Active && st !== State.Routing && st !== State.Surrendered) continue;
      const r = this.regiments[this.reg[i]];
      const ut = r.type;
      if (ut.ship) continue;
      if (ut.jet) { [this.x[i], this.y[i]] = this.slotPos(r, this.slot[i]); this.facing[i] = r.facing; continue; }
      this.cd[i] -= DT; this.rcd[i] -= DT;
      let dvx = 0, dvy = 0, speed = Math.max(ut.speed, r.speedOverride * 1.15);
      const started = this.time >= (r.def.delay ?? 0);
      const hull = this.facing[i];

      if (st === State.Surrendered) {
        const [sx, sy] = this.slotPos(r, this.slot[i]);
        const dx = sx - this.x[i], dy = sy - this.y[i], d = Math.hypot(dx, dy);
        if (d > 0.3) { dvx = dx / d; dvy = dy / d; speed *= 0.6; }
        if (r.waypoint && Math.hypot(r.waypoint.x - this.x[i], r.waypoint.y - this.y[i]) < 8) { this.state[i] = State.Fled; continue; }
      } else if (st === State.Routing) {
        // Run for the regiment's exit as a loose crowd, each man in his own lane and at his own pace,
        // veering away from pursuers who catch up, and facing the way he runs.
        const lane = ((i * 2654435761) >>> 0) / 4294967296;
        const pace = ((i * 40503 + 12345) % 1000) / 1000;
        const e = this.chooseEnemy(i, 7);
        if (r.fleePath.length) {
          let k = Math.min(r.fleeIdx, r.fleePath.length - 1);
          let p = r.fleePath[k];
          if (k < r.fleePath.length - 1 && Math.hypot(p.x - this.x[i], p.y - this.y[i]) < 15) p = r.fleePath[++k];
          const prev = k > 0 ? r.fleePath[k - 1] : { x: r.cx, y: r.cy };
          // Spread across the route so the crowd doesn't funnel into a single file.
          const sx = p.x - prev.x, sy = p.y - prev.y, sl = Math.hypot(sx, sy) || 1;
          const spread = Math.min(30, 1.3 * Math.sqrt(r.alive)) * (lane * 2 - 1);
          let tx = p.x - (sy / sl) * spread, ty = p.y + (sx / sl) * spread;
          if (!tr.walkable(tx, ty)) { tx = p.x; ty = p.y; }
          const ax = tx - this.x[i], ay = ty - this.y[i], l = Math.hypot(ax, ay) || 1;
          dvx = ax / l; dvy = ay / l;
          if (k === r.fleePath.length - 1 && l < 10 * this.routScale) {
            // On life-size maps the routed leave the field. On strategic maps they stop a few kilometres back and wait to rally.
            if (this.routScale === 1 || r.def.orders?.some((o) => o.order === 'withdraw' && o.leave)) { this.state[i] = State.Fled; continue; }
            dvx = 0; dvy = 0;
          }
        } else {
          let ax: number, ay: number;
          if (e >= 0) { ax = this.x[i] - this.x[e]; ay = this.y[i] - this.y[e]; }
          else if (r.target) { ax = this.x[i] - r.target.cx; ay = this.y[i] - r.target.cy; }
          else { ax = Math.cos(r.facing + Math.PI); ay = Math.sin(r.facing + Math.PI); }
          const l = Math.hypot(ax, ay) || 1;
          dvx = ax / l; dvy = ay / l;
        }
        if (e >= 0) {
          const ax = this.x[i] - this.x[e], ay = this.y[i] - this.y[e], l = Math.hypot(ax, ay) || 1;
          dvx += (ax / l) * 0.7; dvy += (ay / l) * 0.7;
          const l2 = Math.hypot(dvx, dvy) || 1;
          dvx /= l2; dvy /= l2;
        }
        speed *= 0.95 + pace * 0.2;
        // Steer along obstacles instead of pinning against them.
        if (!tr.walkable(this.x[i] + dvx * 3, this.y[i] + dvy * 3)) {
          const a = Math.atan2(dvy, dvx);
          for (const off of [0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
            const cx = Math.cos(a + off), cy = Math.sin(a + off);
            if (tr.walkable(this.x[i] + cx * 3, this.y[i] + cy * 3)) { dvx = cx; dvy = cy; break; }
          }
        }
        // Face the way he is running.
        const mvx = this.vx[i] + dvx, mvy = this.vy[i] + dvy;
        if (mvx * mvx + mvy * mvy > 0.04) this.facing[i] += wrapAngle(Math.atan2(mvy, mvx) - this.facing[i]) * 0.15;
        if (this.x[i] < 2 || this.y[i] < 2 || this.x[i] > W - 2 || this.y[i] > H - 2) { this.state[i] = State.Fled; continue; }
      } else if (ut.static || ut.siege) {
        this.tgt[i] = -1;
        [dvx, dvy] = this.machine(i, r, ut, started);
      } else {
        // How eager this soldier is to break ranks and fight.
        const inForm = r.form !== 'loose' && !r.mounted;
        // How far this man will step out of his place to fight: little in a phalanx, more in loose levies.
        const leash = r.mounted ? 99 : (ut.discipline >= 0.65 ? FORM[r.form].leash : Math.max(FORM[r.form].leash, 4)) * (r.order === 'charge' ? 1.6 : 1);
        let engageR: number;
        if (r.order === 'withdraw' || (r.mounted && r.cav !== 'approach')) engageR = ut.meleeReach + 0.6;
        else if (!started || (r.order === 'hold' && !r.triggered)) engageR = ut.meleeReach + 2;
        else if (r.order === 'defend') engageR = ut.meleeReach + 0.8;
        else if (r.order === 'shoot' || r.order === 'skirmish') engageR = ut.meleeReach + 3;
        else if (inForm) engageR = ut.meleeReach + leash + 1;
        else engageR = r.mounted ? 9 : SCAN;
        const e = ut.flies ? -1 : this.chooseEnemy(i, engageR);
        this.tgt[i] = e;
        let moved = false;
        if (e >= 0) {
          if (this.attackersNext[e] < 255) this.attackersNext[e]++;
          const ex = this.x[e] - this.x[i], ey = this.y[e] - this.y[i];
          const d = Math.hypot(ex, ey) || 1;
          const reach = ut.meleeReach + this.radius[e];
          this.facing[i] = Math.atan2(ey, ex);
          r.engaged++;
          {
            // Which side of the formation is this enemy on? (front 0, right 1, rear 2, left 3)
            const c = Math.cos(r.facing), sn = Math.sin(r.facing);
            const qx = this.x[e] - r.ax, qy = this.y[e] - r.ay;
            const fwd = qx * c + qy * sn, lat = qx * -sn + qy * c - r.shift;
            const halfW = (this.formWidth(r) * r.spacing) / 2 + 1.5;
            const halfD = (Math.ceil(r.layoutN / Math.max(1, this.formWidth(r))) * r.spacing) / 2 + 1.5;
            r.threat[r.form === 'orb' ? 0 : fwd < -halfD ? 2 : lat > halfW ? 1 : lat < -halfW ? 3 : 0] += 1;
          }
          if (ut.ranged && ut.ranged.range < 50 && this.ammo[i] > 0 && d > reach + 2 && this.rcd[i] <= 0) {
            this.fire(i, this.x[e], this.y[e], ut.ranged.damage, ut.ranged.spread, ut.ranged.range, 2);
            this.ammo[i]--; this.rcd[i] = ut.ranged.cooldown;
          }
          if (d <= reach) {
            if (this.cd[i] <= 0) {
              const sp = Math.hypot(this.vx[i], this.vy[i]);
              const charging = sp > ut.speed * 0.6 ? ut.chargeBonus : 1;
              this.damage(e, ut.meleeDamage * r.vigour * (0.7 + this.rand() * 0.6) * charging, this.x[i], this.y[i], ut.weapon);
              this.cd[i] = ut.meleeCooldown * (0.8 + this.rand() * 0.4);
              if (charging > 1) { this.vx[i] *= 0.3; this.vy[i] *= 0.3; }
            }
            // Keep pressing: the shove of the ranks behind. Defenders hold their ground.
            if (r.order !== 'defend') { dvx = (ex / d) * 0.2; dvy = (ey / d) * 0.2; }
          } else if (r.order === 'defend') {
            // Stay in line rather than stepping out to meet him.
            const [sx, sy] = this.slotPos(r, this.slot[i]);
            const dx = sx - this.x[i], dy = sy - this.y[i], dd = Math.hypot(dx, dy);
            if (dd > 0.3) { dvx = (dx / dd) * Math.min(1, dd); dvy = (dy / dd) * Math.min(1, dd); }
          } else {
            const [sx, sy] = this.slotPos(r, this.slot[i]);
            const ox = sx - this.x[i], oy = sy - this.y[i], off = Math.hypot(ox, oy);
            if (inForm && off > leash) { dvx = (ox / off) * 0.7; dvy = (oy / off) * 0.7; } // keep your place in the ranks
            else { dvx = ex / d; dvy = ey / d; }
            if (r.charging) speed *= 1.1;
          }
          if (r.order === 'withdraw') {
            // Fighting retreat: back away towards the slot, shield still to the enemy.
            const [sx, sy] = this.slotPos(r, this.slot[i]);
            const dx = sx - this.x[i], dy = sy - this.y[i], dd = Math.hypot(dx, dy) || 1;
            dvx = (dx / dd) * 0.6; dvy = (dy / dd) * 0.6;
          }
          moved = true;
        }
        if (!moved) {
          // Missile troops shoot at the target regiment, avoiding their own men.
          const firearm = ut.weapon === 'rifle' || ut.weapon === 'cannon';
          const shooting = r.order === 'shoot' || r.order === 'skirmish' || r.order === 'hold' || r.order === 'advance' || (firearm && r.order === 'defend');
          const rk = this.rangeK;
          if (ut.ranged && !ut.turret && ut.ranged.range >= 50 * rk && shooting && this.ammo[i] > 0 && this.rcd[i] <= 0 && r.target && started && r.order !== 'withdraw') {
            const tg = r.target;
            const d = Math.hypot(tg.cx - this.x[i], tg.cy - this.y[i]);
            if (d < ut.ranged.range + 30 * rk) {
              for (let tries = 0; tries < 3; tries++) {
                const pick = tg.units[(this.rand() * tg.units.length) | 0];
                if (!this.live(pick)) continue;
                const pd = Math.hypot(this.x[pick] - this.x[i], this.y[pick] - this.y[i]);
                if (pd > ut.ranged.range || pd < 6 * rk) continue;
                if (this.friendNear(this.x[pick], this.y[pick], r.side, Math.max(0.6, 4 * rk))) continue;
                const kind = ut.weapon === 'sling' ? PK.Stone : ut.weapon === 'rifle' ? PK.Bullet : ut.weapon === 'cannon' ? PK.Shell : PK.Arrow;
                this.fire(i, this.x[pick], this.y[pick], ut.ranged.damage, ut.ranged.spread, ut.ranged.range, kind);
                this.ammo[i]--;
                this.facing[i] = Math.atan2(this.y[pick] - this.y[i], this.x[pick] - this.x[i]);
                break;
              }
              this.rcd[i] = (ut.ranged.cooldown / Math.max(0.05, r.vigour)) * (0.8 + this.rand() * 0.4);
            }
          }
          const [sx, sy] = this.slotPos(r, this.slot[i]);
          const dx = sx - this.x[i], dy = sy - this.y[i];
          const d = Math.hypot(dx, dy);
          if (d > 0.15) {
            const urgency = Math.min(1, d / 1.5);
            dvx = (dx / d) * urgency; dvy = (dy / d) * urgency;
            if (d > 3) speed *= 1.2;
          }
          const da = wrapAngle(r.facing + (r.slotFace ? r.slotFace[this.slot[i]] : 0) - this.facing[i]);
          this.facing[i] += da * 0.12;
        }
      }

      if (ut.turret) {
        if (st === State.Active) this.layGun(i, r, ut, started);
        // The hull turns towards the way it is going, at a limited rate, and backs up rather than spin right round.
        const moving = Math.hypot(dvx, dvy) > 0.2;
        const go = Math.atan2(dvy, dvx);
        let want = moving ? go : r.facing;
        if (moving && Math.abs(wrapAngle(go - hull)) > 2.4) want = go + Math.PI;
        this.facing[i] = hull + Math.max(-HULL_RATE * DT, Math.min(HULL_RATE * DT, wrapAngle(want - hull)));
        // Tracks don't slide sideways: slow until the hull has come round.
        if (moving) speed *= Math.max(0.2, Math.abs(Math.cos(wrapAngle(go - this.facing[i]))));
      }

      if ((dvx || dvy) && !ut.flies) {
        const [gx, gy] = tr.gradient(this.x[i], this.y[i]);
        const l = Math.hypot(dvx, dvy);
        const along = (gx * dvx + gy * dvy) / l;
        speed *= Math.max(0.35, Math.min(1.2, 1 - along * 1.6));
        if (tr.def.ground) speed *= tr.pace(this.x[i], this.y[i], ut.mount !== 'none' || ut.mass > 3);
        speed *= this.weatherPace;
        if (tr.def.ground && tr.groundAt(this.x[i], this.y[i]) === GROUND.bridge) { /* dry feet */ } else if (tr.onIce(this.x[i], this.y[i])) speed *= r.mounted ? 0.8 : 0.9;
        else if (tr.isWater(this.x[i], this.y[i])) speed *= 0.45;
        if (tr.inWire(this.x[i], this.y[i])) speed *= 0.4;
      }
      // Cut off from his place by a wall: go round by the nearest way through.
      if ((dvx || dvy) && tr.works.any && tr.works.blocks(this.x[i], this.y[i], this.x[i] + dvx * 3.5, this.y[i] + dvy * 3.5)) {
        const gap = tr.works.gap(this.x[i], this.y[i], 80);
        if (gap) {
          const gx = gap[0] - this.x[i], gy = gap[1] - this.y[i], gl = Math.hypot(gx, gy) || 1;
          dvx = gx / gl; dvy = gy / gl;
        }
      }
      const accel = ut.siege ? 1 : 6 / ut.mass;
      const k = Math.min(1, accel * DT * (r.mounted ? 1.5 : 1));
      this.vx[i] += (dvx * speed - this.vx[i]) * k;
      this.vy[i] += (dvy * speed - this.vy[i]) * k;
    }
    this.attackers.set(this.attackersNext);

    // Integrate, separate, and keep everyone out of walls, cliffs and deep water.
    const walls = tr.def.walls ?? [];
    const { rCols, rRows, cellStart, cellItems, cellKey } = this;
    const X = this.x, Y = this.y, VX = this.vx, VY = this.vy, S = this.state, SIDE = this.side, REG = this.reg;
    const RAD = this.radius, MASS = this.mass;
    // Regiments whose men pass through friends (withdrawing), looked up once per step instead of per neighbour.
    const pass = this.regPass;
    for (let k = 0; k < this.regiments.length; k++) pass[k] = this.regiments[k].order === 'withdraw' ? 1 : 0;
    // Gather what the collision test needs into bucket order. Neighbours are read from these copies (positions as at the
    // start of the pass), so the result doesn't depend on the order soldiers are processed in.
    const { gX, gY, gKey, gTag, gRad, gMass } = this;
    const total = cellStart[cellStart.length - 1];
    for (let k = 0; k < total; k++) {
      const j = cellItems[k];
      gX[k] = X[j]; gY[k] = Y[j]; gKey[k] = cellKey[j]; gRad[k] = RAD[j]; gMass[k] = MASS[j];
      gTag[k] = SIDE[j] | (S[j] === State.Routing ? 16 : 0) | (pass[REG[j]] === 1 ? 32 : 0);
    }
    const frozen = !!tr.def.frozen;
    for (let i = 0; i < this.n; i++) {
      const st = S[i];
      if (st !== State.Active && st !== State.Routing && st !== State.Surrendered) continue;
      const ri = RAD[i], mi = MASS[i], si = SIDE[i];
      const passing = pass[REG[i]] === 1 || st === State.Surrendered;
      const fleeing = st === State.Routing;
      const xi = X[i], yi = Y[i];
      let nx = xi + VX[i] * DT, ny = yi + VY[i] * DT;
      if (this.typeList[this.type[i]].flies) { X[i] = Math.min(W, Math.max(0, nx)); Y[i] = Math.min(H, Math.max(0, ny)); continue; }
      if (this.typeList[this.type[i]].static || this.typeList[this.type[i]].ship) continue;
      const q = ri + this.bigRadius;
      const x0 = Math.max(0, ((nx - q) / GRID) | 0), x1 = Math.min(rCols - 1, ((nx + q) / GRID) | 0);
      const y0 = Math.max(0, ((ny - q) / GRID) | 0), y1 = Math.min(rRows - 1, ((ny + q) / GRID) | 0);
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const key = cy * rCols + cx, c = this.bucket(cx, cy), end = cellStart[c + 1];
        for (let kk = cellStart[c]; kk < end; kk++) {
          if (gKey[kk] !== key || cellItems[kk] === i) continue;
          const tag = gTag[kk];
          // Friends let a withdrawing unit pass through their ranks.
          // Fleeing men push through their own formed ranks (and the ranks let them), but jostle each other.
          if ((tag & 15) === si && (passing || (tag & 32) !== 0 || ((tag & 16) !== 0) !== fleeing)) continue;
          const dx = nx - gX[kk], dy = ny - gY[kk];
          const d2 = dx * dx + dy * dy, min = ri + gRad[kk];
          if (d2 >= min * min || d2 === 0) continue;
          const mj = gMass[kk], d = Math.sqrt(d2), push = (min - d) * (mj / (mi + mj)) * 0.8;
          nx += (dx / d) * push; ny += (dy / d) * push;
        }
      }
      for (let wk = 0; wk < walls.length; wk++) {
        const w = walls[wk];
        const x1w = w[0], y1w = w[1], wx = w[2] - x1w, wy = w[3] - y1w;
        const tt = Math.max(0, Math.min(1, ((nx - x1w) * wx + (ny - y1w) * wy) / (wx * wx + wy * wy)));
        const cx = x1w + wx * tt, cy = y1w + wy * tt;
        const dx = nx - cx, dy = ny - cy, d = Math.hypot(dx, dy), min = ri + 0.7;
        if (d < min) {
          // Push back to the side the unit came from.
          const sx = xi - cx, sy = yi - cy, sl = Math.hypot(sx, sy) || 1;
          nx = cx + (sx / sl) * min; ny = cy + (sy / sl) * min;
        }
      }
      for (const wi of tr.works.any ? tr.works.near(nx, ny) ?? [] : []) {
        if (!tr.works.standing(wi)) continue;
        const p = tr.works.pieces[wi], wx = p.x2 - p.x1, wy = p.y2 - p.y1;
        const tt = Math.max(0, Math.min(1, ((nx - p.x1) * wx + (ny - p.y1) * wy) / (wx * wx + wy * wy)));
        const cx = p.x1 + wx * tt, cy = p.y1 + wy * tt;
        const d = Math.hypot(nx - cx, ny - cy), min = ri + WORK_STATS[p.kind].width / 2;
        if (d < min) {
          const sx = xi - cx, sy = yi - cy, sl = Math.hypot(sx, sy) || 1;
          nx = cx + (sx / sl) * min; ny = cy + (sy / sl) * min;
        }
      }
      // A man who barely moved is still where he stood last step (always walkable), unless the ice can break under him.
      const tiny = !frozen && Math.abs(nx - xi) + Math.abs(ny - yi) < 0.002;
      if (!tiny && !tr.walkable(nx, ny)) {
        if (tr.walkable(nx, yi)) ny = yi;
        else if (tr.walkable(xi, ny)) nx = xi;
        else { nx = xi; ny = yi; }
        VX[i] *= 0.5; VY[i] *= 0.5;
      }
      X[i] = Math.min(W, Math.max(0, nx));
      Y[i] = Math.min(H, Math.max(0, ny));
      if (frozen && tr.depth(X[i], Y[i]) > 1.1 && !tr.onIce(X[i], Y[i]) && !this.protectedCommander(i)) this.kill(i, State.Drowned);
    }

    this.fleet?.step();
    this.updateProjectiles();
    this.agePuffs();
    this.updateIce();
    this.updateGas();
    this.decayFlash();
    this.checkVictory();
  }

  /** Poison gas hurts every unprotected man standing in it, some far more than others. */
  private updateGas() {
    const g = this.scenario.gas;
    if (!g || this.time < g.at) return;
    for (let i = 0; i < this.n; i++) {
      if (!this.live(i)) continue;
      const t = this.typeList[this.type[i]];
      if (t.gasMask || t.flies) continue;
      const d = gasDensity(g, this.x[i], this.y[i], this.time);
      if (!d) continue;
      const susceptibility = 0.2 + 1.6 * (((i * 2654435761) >>> 0) / 4294967296);
      this.hp[i] -= g.damage * d * susceptibility * DT;
      if (this.hp[i] > 0) continue;
      if (this.protectedCommander(i)) this.hp[i] = 1; else this.kill(i, State.Dead);
    }
  }

  private agePuffs() {
    const a = this.puffAge;
    for (let k = 0; k < MAX_PUFFS; k++) if (a[k] >= 0) { a[k] += DT; if (a[k] > PUFF_LIFE) a[k] = -1; }
  }

  private decayFlash() {
    for (let i = 0; i < this.n; i++) {
      // The wounded stay faintly red.
      const floor = this.hp[i] > 0 && this.hp[i] < this.typeList[this.type[i]].hp * 0.5 ? 0.45 : 0;
      if (this.hitFlash[i] > floor) this.hitFlash[i] = Math.max(floor, this.hitFlash[i] - DT * 4);
      if (this.muzzle[i] > 0) this.muzzle[i] = Math.max(0, this.muzzle[i] - DT * 6);
    }
  }

  /** Is this regiment still holding the field for its side? */
  private stands(r: Regiment): boolean {
    if (r.surrendered || r.routed) return false;
    // Aircraft can't hold ground, unless their side has nothing else.
    if (r.type.flies && !this.airOnly.has(r.side)) return false;
    // A side that came by sea is beaten when its ships are: men left on an islet don't hold it.
    if (!r.type.ship && this.fleet?.sides.has(r.side)) return false;
    if (r.type.siege && !r.type.ranged) return false; // a ram alone cannot hold the field
    // A regiment that has left the field no longer counts.
    return !r.arrived || (r.alive > 0 && r.units.some((u) => this.live(u)));
  }

  /** Sides that brought nothing but aircraft. */
  private airOnly = new Set<number>();

  /** The share of a side's men who are still holding the field. */
  private standing(side: number): number {
    let now = 0, all = 0;
    for (const r of this.regiments) {
      if (r.side !== side || (!r.type.ship && this.fleet?.sides.has(side))) continue;
      const per = r.def.menPerUnit ?? 1;
      all += r.initial * per;
      if (this.stands(r)) now += r.alive * per;
    }
    return all ? now / all : 0;
  }

  private checkVictory() {
    if (this.winner !== null) return;
    if (this.scenario.goals?.length) { this.checkGoals(); if (this.winner !== null) return; }
    const fighting = new Set<number>();
    for (const r of this.regiments) if (!fighting.has(r.side) && this.stands(r)) fighting.add(r.side);
    const tl = this.scenario.timeLimit;
    if (tl && this.time >= tl.seconds && fighting.size > 1) {
      // History names a winner, but he has to have earned it: still in shape, and where he had to beat the other side, it is beaten.
      const other = [...fighting].find((s) => s !== tl.winner)!;
      const earned = fighting.has(tl.winner) && this.standing(tl.winner) >= 0.25 && this.standing(other) <= (tl.enemyBelow ?? 1);
      this.winner = earned ? tl.winner : other;
      this.winText = earned ? tl.text : 'Time is up, and this time it did not go as in history.';
      this.wonAt = -1e9;
      return;
    }
    if (fighting.size <= 1) {
      this.winner = fighting.size === 1 ? [...fighting][0] : -1;
      if (tl && this.winner === tl.winner) this.winText = tl.text;
      this.wonAt = this.time;
      return;
    }
    if (!tl && this.time >= this.quietCheck) this.watchForStalemate();
  }

  /** Seconds each goal has been held so far. */
  goalHeld: number[] = [];
  private goalCheck = 0;

  /** A side wins by holding a place: enough men there, and three for every enemy near it. */
  private checkGoals() {
    if (this.time < this.goalCheck) return;
    this.goalCheck = this.time + 0.5;
    this.scenario.goals!.forEach((g, k) => {
      let mine = 0, theirs = 0;
      for (const r of this.regiments) {
        if (!r.arrived || r.routed || r.surrendered || r.type.flies || Math.hypot(r.cx - g.x, r.cy - g.y) > g.r + 400) continue;
        for (const u of r.units) if (this.state[u] === State.Active && Math.hypot(this.x[u] - g.x, this.y[u] - g.y) < g.r) { if (r.side === g.side) mine++; else theirs++; }
      }
      const held = this.goalHeld[k] ?? 0;
      this.goalHeld[k] = mine >= 5 && mine >= theirs * 3 ? held + 0.5 : Math.max(0, held - 1);
      if (this.goalHeld[k] >= g.seconds && this.winner === null) {
        this.winner = g.side;
        this.winText = `Goal reached: ${g.name}`;
        this.wonAt = this.time;
      }
    });
  }

  /** Weather that slows men down and shortens how far they see and shoot. Ranges are changed in the type list itself. */
  private weatherPace = 1;
  private weatherKey = '';
  private clearRange: number[] = [];
  private applyWeather() {
    const now = (this.scenario.weather ?? []).filter((v) => !v.look && this.time >= v.from && this.time < v.to).map((v) => v.kind);
    const key = now.join();
    if (key === this.weatherKey) return;
    this.weatherKey = key;
    if (!this.clearRange.length) this.clearRange = this.typeList.map((t) => t.ranged?.range ?? 0);
    const has = (k: (typeof now)[number]) => now.includes(k);
    this.weatherPace = (has('snow') ? 0.75 : 1) * (has('rain') ? 0.9 : 1) * (has('sandstorm') ? 0.8 : 1) * (has('night') ? 0.85 : 1);
    const sight = (has('fog') ? 0.4 : 1) * (has('sandstorm') ? 0.4 : 1) * (has('night') ? 0.5 : 1) * (has('snow') ? 0.75 : 1) * (has('rain') ? 0.75 : 1);
    this.typeList.forEach((t, i) => {
      // Tanks and aircraft have better sights.
      if (t.ranged) t.ranged.range = this.clearRange[i] * (t.turret || t.flies ? Math.sqrt(sight) : sight);
    });
  }

  // Stalemate: when nobody has been hurt and nobody has got anywhere for a while, the battle ends undecided.
  private quietCheck = 0;
  private quietSince = 0;
  private quietHp = -1;
  private quietAt: number[] = [];

  private watchForStalemate() {
    this.quietCheck = this.time + 5;
    let hp = 0;
    for (let i = 0; i < this.n; i++) if (this.hp[i] > 0) hp += this.hp[i];
    for (const p of this.terrain.works.pieces) hp += p.hp;
    const pending = this.regiments.some((r) => !r.arrived || (r.def.delay ?? 0) > this.time || r.def.orders?.some((o) => o.at > this.time));
    const moved = this.regiments.some((r, i) => !r.type.flies && r.alive > 0 && !(Math.hypot(r.cx - this.quietAt[i * 2], r.cy - this.quietAt[i * 2 + 1]) < 8));
    if (hp !== this.quietHp || moved || pending) {
      this.quietHp = hp;
      this.quietSince = this.time;
      this.quietAt = this.regiments.flatMap((r) => [r.cx, r.cy]);
    } else if (this.time - this.quietSince >= 60) {
      this.winner = STALEMATE;
      this.winText = 'For a whole minute nobody has been hurt or got any closer. Neither side can reach the other.';
      this.wonAt = this.time;
    }
  }

  // ---------------------------------------------------------------- keyframes (sim/history.ts)

  /** A copy of everything that changes during a battle. */
  save(): Keyframe {
    const none = () => -1;
    const regRef = (v: object) => this.regiments.indexOf(v as Regiment);
    const len = (k: string) => (k === 'px0' || k === 'py0' || k === 'px1' || k === 'py1' || k === 'pt' || k === 'pdur' || k === 'pdmg' || k === 'pside' || k === 'pkind' || k === 'pblast' ? this.pCount : undefined);
    const world = saveFields(this, NOT_SAVED, none, len);
    const regs = this.regiments.map((r) => saveFields(r, REG_NOT_SAVED, regRef));
    const fleet = this.fleet?.save() ?? null;
    const t = this.terrain;
    const data: WorldState = {
      world: world.bag, regs: regs.map((r) => r.bag), fleet: fleet?.bag ?? null,
      ice: t.ice.slice(), works: t.works.state.slice(), hp: t.works.pieces.map((p) => p.hp), announced: [...this.announced],
    };
    return { time: this.time, data, bytes: world.bytes + (fleet?.bytes ?? 0) + regs.reduce((n, r) => n + r.bytes + 400, 0) + data.ice.length };
  }

  load(k: Keyframe) {
    const s = k.data as WorldState;
    loadFields(this, s.world, () => null);
    this.regiments.forEach((r, i) => loadFields(r, s.regs[i], (n) => this.regiments[n]));
    if (s.fleet) this.fleet?.load(s.fleet);
    this.announced = new Set(s.announced);
    this.messages.length = 0;
    this.evCount = 0;
    this.terrain.restore(s.ice, s.works, s.hp);
  }

  /** Per-faction counts for the HUD. */
  factionStats() { return factionStats(this); }
}
