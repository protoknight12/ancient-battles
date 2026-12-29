/**
 * Player-made battles (the battle creator): the saved document, its conversion to a Scenario, and the text code used
 * for saving and sharing (gzip + base64url). No browser-only UI here, so the worker and headless tests can use it.
 * Codes come from links and files, so `check` validates everything before it reaches the simulation or the page.
 */
import { BUILDINGS, WEATHERS, type BuildingDef, type Formation, type GasCloud, type GoalDef, type NavalDef, type Order, type RegimentDef, type Scenario, type ScenarioEvent, type WeatherDef } from '../sim/types';
import { UNIT_TYPES } from '../sim/unitTypes';
import { EMBLEMS, LAYOUTS, MAX_EMBLEMS, TINT, type FlagDesign } from './flagDesign';

export const FLAGS = ['sparta', 'persia', 'thebes', 'thespiae', 'corinth', 'arcadia', 'locris', 'teutonic', 'dorpat', 'denmark',
  'novgorod', 'suzdal', 'bulgaria', 'serbia', 'russia', 'russia-1877', 'samara', 'ottoman', 'german-empire', 'usa', 'uk',
  'france', 'egypt', 'saudi', 'iraq',
  'aegina', 'athens', 'carthage', 'fatimid', 'lorraine', 'macedon', 'normandy-flanders', 'rome', 'tancred', 'toulouse', 'wehrmacht'];
export const SIZES = [
  { name: 'Small (0.8 × 0.6 km)', width: 800, height: 600 },
  { name: 'Medium (1.6 × 1.2 km)', width: 1600, height: 1200 },
  { name: 'Large (3.2 × 2.4 km)', width: 3200, height: 2400 },
];
/** Metres between height samples. */
export const CELL = 12.5;
export const ORDERS_OFFERED: Order[] = ['advance', 'charge', 'hold', 'defend', 'skirmish', 'shoot', 'withdraw'];
const ALL_ORDERS: Order[] = [...ORDERS_OFFERED, 'surrender'];
export const FORMATIONS: Formation[] = ['line', 'phalanx', 'shieldwall', 'crescent', 'wedge', 'loose', 'column'];
export const SPEEDS = [1, 2, 4];
const MAX_WORKS = 600;
export const WORK_KINDS = ['wall', 'palisade', 'gate', 'sandbags', 'trench', 'wire'] as const;
const MAX_CIRCLES = 20000, MAX_REGIMENTS = 200, MAX_FACTIONS = 8, MAX_PROV = 64;

export interface BattleDoc {
  id: string;
  title: string;
  description: string;
  /** Index into SIZES. */
  size: number;
  /** Heights in decimetres, rows*cols; sea level is 0. */
  h: Int16Array;
  /** Men one circle stands for. */
  per: number;
  /** March speed multiplier. */
  speed: number;
  youtube: string;
  factions: { name: string; color: string; flag: string; side: 0 | 1; design?: FlagDesign }[];
  regiments: {
    name: string; faction: number; unitType: string;
    /** Men (or guns, for crewed weapons). */
    men: number;
    x: number; y: number;
    /** Degrees, 0 = east, 90 = south. */
    facing: number;
    width: number; order: Order; formation: Formation; commander: string; delay: number;
    /** Where it marches first, and later orders in time order. `target` is the index of a regiment. */
    to?: { x: number; y: number };
    orders?: { at: number; order: Order; x?: number; y?: number; target?: number; leave?: boolean; speed?: number; panic?: boolean; vigour?: number }[];
    /** Only in battles copied from a real one. */
    extra?: { per?: number; arrive?: number; spacing?: number; flank?: boolean; reserve?: boolean; marchSpeed?: number;
      follow?: number; fx?: number; fy?: number; falls?: boolean; fallsAt?: number };
  }[];
  regions: { name: string; water: boolean }[];
  provinces: { name: string; region: number; x: number; y: number }[];
  /** Fortifications drawn as lines. Missing in battles saved before they existed. */
  works?: { kind: (typeof WORK_KINDS)[number]; x1: number; y1: number; x2: number; y2: number; side?: number; hp?: number; name?: string }[];
  /** The map of a battle copied from a real one, instead of one of the SIZES. */
  map?: { width: number; height: number; cols: number; rows: number };
  /** How a copied battle is scaled (see Scenario). */
  scale?: { range: number; damage: number; sprite: number; slope: number; map: number; ice?: number };
  frozen?: boolean;
  /** What covers the ground, one value per height sample (GROUND in sim/types.ts). */
  ground?: Uint8Array;
  houses?: BuildingDef[];
  events?: ScenarioEvent[];
  limit?: { seconds: number; winner: number; enemyBelow?: number; text?: string };
  goals?: GoalDef[];
  weather?: WeatherDef[];
  gas?: GasCloud;
  naval?: NavalDef;
}

const sized = (size: number) => ({
  ...SIZES[size], cols: Math.round(SIZES[size].width / CELL) + 1, rows: Math.round(SIZES[size].height / CELL) + 1,
});
/** Size and resolution of a battle's map. */
export const grid = (d: Pick<BattleDoc, 'size' | 'map'>) => d.map ?? sized(d.size);
export const isGun = (unitType: string) => UNIT_TYPES[unitType].weapon === 'cannon' || !!UNIT_TYPES[unitType].crewServed;
export const circles = (d: BattleDoc, r: BattleDoc['regiments'][number]) =>
  Math.max(1, Math.round(isGun(r.unitType) ? r.men : r.men / (r.extra?.per ?? d.per)));
export const newId = () => 'custom-' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);

export function newDoc(size = 1): BattleDoc {
  const g = sized(size);
  return {
    id: newId(), title: 'My battle', description: '', size, h: new Int16Array(g.cols * g.rows).fill(50), per: 2, speed: 1, youtube: '',
    factions: [
      { name: 'Red army', color: '#b0222a', flag: 'sparta', side: 0 },
      { name: 'Blue army', color: '#2f6fa8', flag: 'persia', side: 1 },
    ],
    regiments: [], regions: [], provinces: [], works: [],
  };
}

export function toScenario(d: BattleDoc): Scenario {
  const g = grid(d), k = d.scale;
  const lines = (kind: string) => (d.works ?? []).filter((w) => w.kind === kind).map((w) => [w.x1, w.y1, w.x2, w.y2]);
  // Orders name regiments, so every regiment needs a name of its own.
  const names = d.regiments.map((r) => r.name || UNIT_TYPES[r.unitType].name);
  names.forEach((n, i) => { if (!d.map || names.indexOf(n) !== i) names[i] = `${n} #${i + 1}`; });
  const text = d.limit?.text || 'Time is up.';
  return {
    id: d.id, title: d.title || 'Untitled battle', date: 'Custom battle', description: d.description,
    terrain: { width: g.width, height: g.height, cols: g.cols, rows: g.rows, seaLevel: 0, elevation: Float32Array.from(d.h, (v) => v / 10),
      frozen: d.frozen || undefined, iceStrength: k?.ice ?? 100000, maxSlope: k?.slope, mapScale: k?.map, ground: d.ground, buildings: d.houses,
      works: (d.works ?? []).flatMap((w) => (w.kind === 'wall' || w.kind === 'palisade' || w.kind === 'gate' ? [{ ...w, kind: w.kind }] : [])),
      sandbags: lines('sandbags'), trenches: lines('trench'), wire: lines('wire') },
    factions: d.factions.map((f, i) => ({ id: 'f' + i, ...f })),
    regiments: d.regiments.map((r, i): RegimentDef => {
      const e = r.extra ?? {}, lead = e.follow !== undefined ? d.regiments[e.follow] : undefined;
      return {
        name: names[i], faction: 'f' + r.faction, unitType: r.unitType,
        count: circles(d, r), menPerUnit: e.per ?? (isGun(r.unitType) ? 1 : d.per), x: r.x, y: r.y, facing: (r.facing * Math.PI) / 180,
        width: r.width, order: r.order, formation: r.formation, delay: r.delay || undefined, commander: r.commander || undefined,
        waypoint: r.to, arrive: e.arrive, spacing: e.spacing, flank: e.flank, reserve: e.reserve, marchSpeed: e.marchSpeed,
        commanderFalls: e.falls, commanderFallsAt: e.fallsAt,
        follow: lead && names[e.follow!], followOffset: lead && { x: e.fx ?? 0, y: e.fy ?? 0 },
        orders: r.orders?.map((o) => ({ at: o.at, order: o.order, waypoint: o.x !== undefined && o.y !== undefined ? { x: o.x, y: o.y } : undefined,
          target: o.target !== undefined ? names[o.target] : undefined, leave: o.leave, speed: o.speed, panic: o.panic, vigour: o.vigour })),
      };
    }),
    speedFactor: d.speed, rangeFactor: k?.range, damageFactor: k?.damage, spriteScale: k?.sprite,
    events: d.events?.length ? [...d.events].sort((a, b) => a.at - b.at) : undefined,
    timeLimit: d.limit && { ...d.limit, text },
    goals: d.goals, weather: d.weather, gas: d.gas, naval: d.naval,
    sideNames: [0, 1].map((s) => d.factions.find((f) => f.side === s)?.name ?? `Side ${s + 1}`) as [string, string],
    provinces: d.provinces.length ? {
      regions: d.regions.map((r, i) => ({ id: 'r' + i, name: r.name, water: r.water })),
      provinces: d.provinces.map((p) => ({ name: p.name, region: 'r' + p.region, x: p.x, y: p.y })),
    } : undefined,
    ambience: 'wind',
  };
}

/** Most height samples along a side of a copied map. */
const COPY_GRID = 300;

/** A real battle as a document the creator can change. */
export function fromScenario(sc: Scenario): BattleDoc {
  const t = sc.terrain, per = Math.min(...sc.regiments.map((r) => r.menPerUnit ?? 1));
  const step = Math.max(1, (Math.max(t.cols, t.rows) - 1) / (COPY_GRID - 1));
  const cols = Math.round((t.cols - 1) / step) + 1, rows = Math.round((t.rows - 1) / step) + 1;
  const h = new Int16Array(cols * rows), ground = t.ground && new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = Math.round((r / (rows - 1)) * (t.rows - 1)) * t.cols + Math.round((c / (cols - 1)) * (t.cols - 1));
    h[r * cols + c] = Math.round((t.elevation[k] - t.seaLevel) * 10);
    if (ground) ground[r * cols + c] = t.ground![k];
  }
  // At most 8 factions: the others join the first of their side.
  const kept = sc.factions.filter((f, i) => i < 8);
  const factionOf = (id: string) => {
    const f = sc.factions.find((v) => v.id === id)!, i = kept.indexOf(f);
    return i >= 0 ? i : Math.max(0, kept.findIndex((v) => v.side === f.side));
  };
  const at = new Map(sc.regiments.map((r, i) => [r.name, i]));
  const round = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });
  const line = (kind: (typeof WORK_KINDS)[number]) => ([x1, y1, x2, y2]: number[]) => ({ kind, x1, y1, x2, y2 });
  const regions = sc.provinces?.regions ?? [];
  return {
    id: newId(), title: `${sc.title} (copy)`.slice(0, 80), description: sc.description.slice(0, 2000), size: 1,
    map: { width: t.width, height: t.height, cols, rows }, h, ground, per, speed: sc.speedFactor ?? 1, youtube: '',
    scale: { range: sc.rangeFactor ?? 1, damage: sc.damageFactor ?? 1, sprite: sc.spriteScale ?? 1, slope: t.maxSlope ?? 0.6, map: t.mapScale ?? 1, ice: t.iceStrength },
    frozen: t.frozen || undefined, houses: t.buildings,
    factions: kept.map((f) => ({ name: (f.side === 0 || f.side === 1) && kept.filter((v) => v.side === f.side)[0] === f && sc.sideNames ? sc.sideNames[f.side].slice(0, 40) : f.name.slice(0, 40),
      color: f.color, flag: FLAGS.includes(f.flag) ? f.flag : 'sparta', side: f.side as 0 | 1 })),
    regiments: sc.regiments.map((r) => ({
      name: r.name.slice(0, 40), faction: factionOf(r.faction), unitType: r.unitType, men: isGun(r.unitType) ? r.count : r.count * (r.menPerUnit ?? 1),
      ...round(r), facing: Math.round((r.facing * 180) / Math.PI), width: r.width, order: r.order, formation: r.formation ?? 'line',
      commander: (r.commander ?? '').slice(0, 40), delay: r.delay ?? 0, to: r.waypoint && round(r.waypoint),
      orders: r.orders?.map((o) => ({ at: o.at, order: o.order, ...(o.waypoint && round(o.waypoint)), target: o.target !== undefined ? at.get(o.target) : undefined, leave: o.leave, speed: o.speed, panic: o.panic })),
      extra: { per: r.menPerUnit ?? 1, arrive: r.arrive, spacing: r.spacing, flank: r.flank, reserve: r.reserve, marchSpeed: r.marchSpeed,
        follow: r.follow !== undefined ? at.get(r.follow) : undefined, fx: r.followOffset?.x, fy: r.followOffset?.y, falls: r.commanderFalls, fallsAt: r.commanderFallsAt },
    })),
    regions: regions.map((r) => ({ name: r.name, water: !!r.water })),
    provinces: (sc.provinces?.provinces ?? []).map((p) => ({ name: p.name, region: regions.findIndex((r) => r.id === p.region), ...round(p) })),
    works: [...(t.works ?? []).map((w) => ({ kind: w.kind, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, side: w.side, hp: w.hp, name: w.name })),
      ...(t.walls ?? []).map(line('wall')), ...(t.sandbags ?? []).map(line('sandbags')), ...(t.trenches ?? []).map(line('trench')), ...(t.wire ?? []).map(line('wire'))],
    events: sc.events, goals: sc.goals, weather: sc.weather, gas: sc.gas, naval: sc.naval,
    limit: sc.timeLimit && { seconds: sc.timeLimit.seconds, winner: sc.timeLimit.winner, enemyBelow: sc.timeLimit.enemyBelow, text: sc.timeLimit.text },
  };
}

/** Why this battle can't be played yet, or null. */
export function playProblem(d: BattleDoc): string | null {
  const sides = new Set(d.regiments.map((r) => d.factions[r.faction].side));
  if (sides.size < 2) return 'Place at least one regiment on each side first.';
  if (d.regiments.reduce((n, r) => n + circles(d, r), 0) > MAX_CIRCLES) return 'Too many soldiers: raise "Men per circle" or remove some.';
  return null;
}

// ------------------------------------------------------------------ validation

function fail(what: string): never { throw new Error('Bad battle file: ' + what); }
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : fail('object'));
const str = (v: unknown, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : fail('text'));
const num = (v: unknown, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fail('number');
const int = (v: unknown, min: number, max: number) => Math.round(num(v, min, max));
const list = <T>(v: unknown, max: number, f: (o: Record<string, unknown>) => T): T[] =>
  Array.isArray(v) && v.length <= max ? v.map((x) => f(obj(x))) : fail('list');
const oneOf = <T>(v: unknown, all: readonly T[]): T => (all.includes(v as T) ? (v as T) : fail('choice ' + String(v).slice(0, 30)));

const colour = (v: unknown) => (/^#[0-9a-f]{6}$/i.test(str(v)) ? str(v) : fail('colour'));
const paint = (v: unknown) => (v === TINT ? TINT : colour(v));
function design(raw: unknown): FlagDesign {
  const o = obj(raw);
  if (!Array.isArray(o.colors) || o.colors.length !== 3) fail('flag colours');
  return {
    layout: oneOf(o.layout, LAYOUTS),
    colors: (o.colors as unknown[]).map(paint),
    emblems: list(o.emblems, MAX_EMBLEMS, (e) => ({
      shape: oneOf(e.shape, EMBLEMS), text: str(e.text, 4), color: paint(e.color),
      x: num(e.x, 0, 150), y: num(e.y, 0, 100), size: num(e.size, 4, 140), rot: num(e.rot, -180, 180),
    })),
  };
}

const opt = <T>(v: unknown, f: (v: unknown) => T): T | undefined => (v === undefined || v === null ? undefined : f(v));
const flag = (v: unknown) => v === true || undefined;
/** Leaves out what is undefined, so that saved codes stay short. */
const lean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** The parts of a battle that only newer documents have. */
function checkExtras(o: Record<string, unknown>, g: ReturnType<typeof grid>, ground?: Uint8Array): Partial<BattleDoc> {
  const T = 36000, x = (v: unknown) => num(v, -g.width, g.width * 2), y = (v: unknown) => num(v, -g.height, g.height * 2);
  const side = (v: unknown) => oneOf(v, [0, 1]);
  const point = (v: unknown) => ({ x: x(obj(v).x), y: y(obj(v).y) });
  return lean({
    frozen: flag(o.frozen),
    ground,
    scale: opt(o.scale, (v) => { const k = obj(v); return lean({ range: num(k.range, 0.001, 10), damage: num(k.damage, 0.001, 10), sprite: num(k.sprite, 0.05, 10), slope: num(k.slope, 0.05, 10), map: num(k.map, 1, 2000), ice: opt(k.ice, (n) => num(n, 1, 1e6)) }); }),
    houses: opt(o.houses, (v) => list(v, 1500, (b) => ({ kind: oneOf(b.kind, BUILDINGS), x: num(b.x, 0, g.width), y: num(b.y, 0, g.height), w: num(b.w, 2, 200), h: num(b.h, 2, 200), rot: num(b.rot ?? 0, -7, 7) }))),
    events: opt(o.events, (v) => list(v, 100, (e) => lean({ at: num(e.at, 0, T), text: str(e.text, 400), kind: opt(e.kind, (k) => oneOf(k, ['source', 'legend'] as const)), sound: opt(e.sound, (k) => oneOf(k, ['horn', 'cry', 'trumpet'] as const)) }))),
    limit: opt(o.limit, (v) => { const l = obj(v); return lean({ seconds: num(l.seconds, 10, T), winner: side(l.winner), enemyBelow: opt(l.enemyBelow, (n) => num(n, 0, 1)), text: opt(l.text, (t) => str(t, 300)) }); }),
    goals: opt(o.goals, (v) => list(v, 8, (q) => ({ name: str(q.name, 60), side: side(q.side), x: num(q.x, 0, g.width), y: num(q.y, 0, g.height), r: num(q.r, 10, 2000), seconds: num(q.seconds, 1, T) }))),
    weather: opt(o.weather, (v) => list(v, 40, (w) => lean({ kind: oneOf(w.kind, WEATHERS), from: num(w.from, 0, 1e9), to: num(w.to, 0, 1e9), look: flag(w.look) }))),
    gas: opt(o.gas, (v) => { const q = obj(v); return { at: num(q.at, 0, T), x1: x(q.x1), y1: y(q.y1), x2: x(q.x2), y2: y(q.y2), wx: num(q.wx, -100, 100), wy: num(q.wy, -100, 100), depth: num(q.depth, 1, 20000), reach: num(q.reach, 1, 50000), damage: num(q.damage, 0, 100) }; }),
    naval: opt(o.naval, (v) => { const q = obj(v); return lean({
      swell: opt(q.swell, (s) => { const w = obj(s); return lean({ at: num(w.at, 0, T), for: num(w.for, 0, T), wx: num(w.wx, -5, 5), wy: num(w.wy, -5, 5), text: opt(w.text, (t) => str(t, 400)) }); }),
      flee: opt(q.flee, (f) => (Array.isArray(f) && f.length <= 2 ? f.map((p) => list(p, 20, point)) : fail('flee'))),
      shore: opt(q.shore, (f) => list(f, 2, (p) => ({ ...point(p), speed: num(p.speed, 0, 5) }))),
    }); }),
  });
}

/** Returns a clean copy of an untrusted battle (heights passed separately), or throws. */
export function check(raw: unknown, h: Int16Array, ground?: Uint8Array): BattleDoc {
  const o = obj(raw);
  const size = oneOf(o.size, [0, 1, 2]);
  const map = opt(o.map, (v) => { const m = obj(v); return { width: num(m.width, 100, 20000), height: num(m.height, 100, 20000), cols: int(m.cols, 2, COPY_GRID), rows: int(m.rows, 2, COPY_GRID) }; });
  const g = grid({ size, map });
  if (h.length !== g.cols * g.rows) fail('terrain size');
  const id = str(o.id, 40);
  if (!/^custom-[a-z0-9]+$/.test(id)) fail('id');
  const factions = list(o.factions, MAX_FACTIONS, (f) => ({
    name: str(f.name, 40),
    color: colour(f.color),
    flag: oneOf(f.flag, FLAGS),
    side: oneOf(f.side, [0, 1] as const),
    ...(f.design !== undefined && { design: design(f.design) }),
  }));
  if (!factions.length) fail('no factions');
  const regions = list(o.regions, MAX_PROV, (r) => ({ name: str(r.name, 40), water: r.water === true }));
  const last = Array.isArray(o.regiments) ? o.regiments.length - 1 : 0;
  const d: BattleDoc = {
    ...checkExtras(o, g, ground), ...(map && { map }),
    id, size, h, factions, regions,
    title: str(o.title), description: str(o.description, 2000), youtube: str(o.youtube, 200),
    per: int(o.per, 1, 100), speed: num(o.speed, 0.1, 60),
    regiments: list(o.regiments, MAX_REGIMENTS, (r) => lean({
      name: str(r.name, 40), faction: int(r.faction, 0, factions.length - 1),
      unitType: typeof r.unitType === 'string' && Object.hasOwn(UNIT_TYPES, r.unitType) ? r.unitType : fail('unit type'),
      men: int(r.men, 1, 200000), x: num(r.x, 0, g.width), y: num(r.y, 0, g.height), facing: num(r.facing, -360, 360),
      width: int(r.width, 1, 500), order: oneOf(r.order, ALL_ORDERS), formation: oneOf(r.formation, FORMATIONS),
      commander: str(r.commander, 40), delay: num(r.delay, 0, 3600),
      to: opt(r.to, (v) => ({ x: num(obj(v).x, -g.width, g.width * 2), y: num(obj(v).y, -g.height, g.height * 2) })),
      orders: opt(r.orders, (v) => list(v, 40, (q) => lean({ at: num(q.at, 0, 36000), order: oneOf(q.order, ALL_ORDERS), x: opt(q.x, (n) => num(n, -g.width, g.width * 2)), y: opt(q.y, (n) => num(n, -g.height, g.height * 2)),
        target: opt(q.target, (n) => int(n, 0, last)), leave: flag(q.leave), speed: opt(q.speed, (n) => num(n, 0, 500)), panic: flag(q.panic), vigour: opt(q.vigour, (n) => num(n, 0, 1)) }))),
      extra: opt(r.extra, (v) => { const e = obj(v), n = (k: string, lo: number, hi: number) => opt(e[k], (q) => num(q, lo, hi)); return lean({
        per: n('per', 1, 10000), arrive: n('arrive', 0, 36000), spacing: n('spacing', 0.1, 200), flank: flag(e.flank), reserve: flag(e.reserve), marchSpeed: n('marchSpeed', 0.01, 500),
        follow: opt(e.follow, (q) => int(q, 0, last)), fx: n('fx', -5000, 5000), fy: n('fy', -5000, 5000), falls: flag(e.falls), fallsAt: n('fallsAt', 0, 36000) }); }),
    })),
    provinces: list(o.provinces, MAX_PROV, (p) => ({
      name: str(p.name, 40), region: int(p.region, 0, regions.length - 1), x: num(p.x, 0, g.width), y: num(p.y, 0, g.height),
    })),
  };
  d.works = list(o.works ?? [], MAX_WORKS, (w) => lean({
    kind: oneOf(w.kind, WORK_KINDS),
    x1: num(w.x1, 0, g.width), y1: num(w.y1, 0, g.height), x2: num(w.x2, 0, g.width), y2: num(w.y2, 0, g.height),
    side: opt(w.side, (v) => oneOf(v, [0, 1])), hp: opt(w.hp, (v) => num(v, 1, 1e7)), name: opt(w.name, (v) => str(v, 60)),
  }));
  if (d.works.reduce((n, w) => n + Math.hypot(w.x2 - w.x1, w.y2 - w.y1), 0) > 60000) fail('too many walls');
  if (d.regiments.reduce((n, r) => n + circles(d, r), 0) > MAX_CIRCLES * 2) fail('too many soldiers');
  return d;
}

// ------------------------------------------------------------------ codes

const MAX_BYTES = 1_000_000;

async function pipe(data: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const reader = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(t).getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((n += value.length) > MAX_BYTES) { void reader.cancel(); fail('too large'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts as Uint8Array<ArrayBuffer>[]).arrayBuffer());
}

/** Layout: u32 JSON length, the JSON (its `ground: true` says that ground bytes come last), then the heights as differences from the sample before (compresses well). */
export async function encode(d: BattleDoc): Promise<string> {
  const { h, ground, ...rest } = d;
  const json = new TextEncoder().encode(JSON.stringify({ ...rest, ground: ground ? true : undefined }));
  const delta = new Int16Array(h.length);
  for (let i = 0; i < h.length; i++) delta[i] = h[i] - (i ? h[i - 1] : 0);
  const bytes = new Uint8Array(4 + json.length + delta.byteLength + (ground?.length ?? 0));
  new DataView(bytes.buffer).setUint32(0, json.length, true);
  bytes.set(json, 4);
  bytes.set(new Uint8Array(delta.buffer), 4 + json.length);
  if (ground) bytes.set(ground, 4 + json.length + delta.byteLength);
  const z = await pipe(bytes, new CompressionStream('gzip'));
  let s = '';
  for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode(...z.subarray(i, i + 0x8000));
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function decode(code: string): Promise<BattleDoc> {
  if (code.length > MAX_BYTES) fail('too large');
  const bin = atob(code.trim().replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = await pipe(Uint8Array.from(bin, (c) => c.charCodeAt(0)), new DecompressionStream('gzip'));
  if (bytes.length < 4) fail('empty');
  const len = new DataView(bytes.buffer).getUint32(0, true);
  const raw = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len)));
  // Two bytes of height per sample, and one of ground cover when there is any.
  const covered = raw?.ground === true, body = bytes.slice(4 + len), n = covered ? Math.floor(body.length / 3) : body.length >> 1;
  const h = new Int16Array(body.slice(0, n * 2).buffer);
  const ground = covered ? body.slice(n * 2, n * 3).map((v) => (v > 4 ? 0 : v)) : undefined;
  for (let i = 1; i < h.length; i++) h[i] += h[i - 1];
  return check(raw, h, ground);
}
