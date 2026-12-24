/**
 * Player-made battles (the battle creator): the saved document, its conversion to a Scenario, and the text code used
 * for saving and sharing (gzip + base64url). No browser-only UI here, so the worker and headless tests can use it.
 * Codes come from links and files, so `check` validates everything before it reaches the simulation or the page.
 */
import type { Formation, Order, Scenario } from '../sim/types';
import { UNIT_TYPES } from '../sim/unitTypes';
import { EMBLEMS, LAYOUTS, MAX_EMBLEMS, TINT, type FlagDesign } from './flagDesign';

export const FLAGS = ['sparta', 'persia', 'thebes', 'thespiae', 'corinth', 'arcadia', 'locris', 'teutonic', 'dorpat', 'denmark',
  'novgorod', 'suzdal', 'bulgaria', 'serbia', 'russia', 'russia-1877', 'samara', 'ottoman', 'german-empire', 'usa', 'uk',
  'france', 'egypt', 'saudi', 'iraq'];
export const SIZES = [
  { name: 'Small (0.8 × 0.6 km)', width: 800, height: 600 },
  { name: 'Medium (1.6 × 1.2 km)', width: 1600, height: 1200 },
  { name: 'Large (3.2 × 2.4 km)', width: 3200, height: 2400 },
];
/** Metres between height samples. */
export const CELL = 12.5;
export const ORDERS_OFFERED: Order[] = ['advance', 'charge', 'hold', 'defend', 'skirmish', 'shoot'];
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
  }[];
  regions: { name: string; water: boolean }[];
  provinces: { name: string; region: number; x: number; y: number }[];
  /** Fortifications drawn as lines. Missing in battles saved before they existed. */
  works?: { kind: (typeof WORK_KINDS)[number]; x1: number; y1: number; x2: number; y2: number }[];
}

export const grid = (size: number) => ({
  ...SIZES[size], cols: Math.round(SIZES[size].width / CELL) + 1, rows: Math.round(SIZES[size].height / CELL) + 1,
});
export const isGun = (unitType: string) => UNIT_TYPES[unitType].weapon === 'cannon' || !!UNIT_TYPES[unitType].crewServed;
export const circles = (d: BattleDoc, r: BattleDoc['regiments'][number]) =>
  Math.max(1, Math.round(isGun(r.unitType) ? r.men : r.men / d.per));
export const newId = () => 'custom-' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);

export function newDoc(size = 1): BattleDoc {
  const g = grid(size);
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
  const g = grid(d.size);
  const lines = (kind: string) => (d.works ?? []).filter((w) => w.kind === kind).map((w) => [w.x1, w.y1, w.x2, w.y2]);
  return {
    id: d.id, title: d.title || 'Untitled battle', date: 'Custom battle', description: d.description,
    terrain: { width: g.width, height: g.height, cols: g.cols, rows: g.rows, seaLevel: 0, elevation: Float32Array.from(d.h, (v) => v / 10),
      works: (d.works ?? []).flatMap((w) => (w.kind === 'wall' || w.kind === 'palisade' || w.kind === 'gate' ? [{ ...w, kind: w.kind }] : [])),
      sandbags: lines('sandbags'), trenches: lines('trench'), wire: lines('wire') },
    factions: d.factions.map((f, i) => ({ id: 'f' + i, ...f })),
    regiments: d.regiments.map((r, i) => ({
      name: `${r.name || UNIT_TYPES[r.unitType].name} #${i + 1}`, faction: 'f' + r.faction, unitType: r.unitType,
      count: circles(d, r), menPerUnit: isGun(r.unitType) ? 1 : d.per, x: r.x, y: r.y, facing: (r.facing * Math.PI) / 180,
      width: r.width, order: r.order, formation: r.formation, delay: r.delay || undefined, commander: r.commander || undefined,
    })),
    speedFactor: d.speed,
    sideNames: [0, 1].map((s) => d.factions.find((f) => f.side === s)?.name ?? `Side ${s + 1}`) as [string, string],
    provinces: d.provinces.length ? {
      regions: d.regions.map((r, i) => ({ id: 'r' + i, name: r.name, water: r.water })),
      provinces: d.provinces.map((p) => ({ name: p.name, region: 'r' + p.region, x: p.x, y: p.y })),
    } : undefined,
    ambience: 'wind',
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

/** Returns a clean copy of an untrusted battle (heights passed separately), or throws. */
export function check(raw: unknown, h: Int16Array): BattleDoc {
  const o = obj(raw);
  const size = oneOf(o.size, [0, 1, 2]);
  const g = grid(size);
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
  const d: BattleDoc = {
    id, size, h, factions, regions,
    title: str(o.title), description: str(o.description, 2000), youtube: str(o.youtube, 200),
    per: int(o.per, 1, 100), speed: oneOf(o.speed, SPEEDS),
    regiments: list(o.regiments, MAX_REGIMENTS, (r) => ({
      name: str(r.name, 40), faction: int(r.faction, 0, factions.length - 1),
      unitType: typeof r.unitType === 'string' && Object.hasOwn(UNIT_TYPES, r.unitType) ? r.unitType : fail('unit type'),
      men: int(r.men, 1, 20000), x: num(r.x, 0, g.width), y: num(r.y, 0, g.height), facing: num(r.facing, -360, 360),
      width: int(r.width, 1, 500), order: oneOf(r.order, ORDERS_OFFERED), formation: oneOf(r.formation, FORMATIONS),
      commander: str(r.commander, 40), delay: num(r.delay, 0, 3600),
    })),
    provinces: list(o.provinces, MAX_PROV, (p) => ({
      name: str(p.name, 40), region: int(p.region, 0, regions.length - 1), x: num(p.x, 0, g.width), y: num(p.y, 0, g.height),
    })),
  };
  d.works = list(o.works ?? [], MAX_WORKS, (w) => ({
    kind: oneOf(w.kind, WORK_KINDS),
    x1: num(w.x1, 0, g.width), y1: num(w.y1, 0, g.height), x2: num(w.x2, 0, g.width), y2: num(w.y2, 0, g.height),
  }));
  if (d.works.reduce((n, w) => n + Math.hypot(w.x2 - w.x1, w.y2 - w.y1), 0) > 30000) fail('too many walls');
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

/** Layout: u32 JSON length, the JSON, then the heights as differences from the sample before (compresses well). */
export async function encode(d: BattleDoc): Promise<string> {
  const { h, ...rest } = d;
  const json = new TextEncoder().encode(JSON.stringify(rest));
  const delta = new Int16Array(h.length);
  for (let i = 0; i < h.length; i++) delta[i] = h[i] - (i ? h[i - 1] : 0);
  const bytes = new Uint8Array(4 + json.length + delta.byteLength);
  new DataView(bytes.buffer).setUint32(0, json.length, true);
  bytes.set(json, 4);
  bytes.set(new Uint8Array(delta.buffer), 4 + json.length);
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
  const h = new Int16Array(bytes.slice(4 + len).buffer);
  for (let i = 1; i < h.length; i++) h[i] += h[i - 1];
  return check(raw, h);
}
