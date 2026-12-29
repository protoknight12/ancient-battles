/// <reference lib="webworker" />
/**
 * The battle simulation on its own thread (a Web Worker), so a big battle never stalls drawing, the camera or the UI.
 * The main thread asks for a number of steps each frame and gets back a snapshot of everything it draws.
 */
import { SCENARIOS } from '../scenarios';
import { World } from './world';
import { History } from './history';
import { withMenPerCircle } from '../scenarios/scale';
import { withSurvivors } from '../scenarios/carry';
import { withVariants } from '../scenarios/variants';
import { toScenario } from '../scenarios/custom';
import { FORMS, ORDERS, REG_FIELDS, type FromWorker, type Snapshot, type ToWorker } from './protocol';

let world: World | null = null;
let history: History | null = null;
/** The jump being carried out, if any. */
let seek: { time: number; id: number } | null = null;
let spare: ArrayBuffer[] = [];
let lastIce: Uint8Array | null = null;
let lastWorks = 0;

/**
 * A second copy of the battle that runs ahead whenever the thread is free, only to leave keyframes: so a jump forwards is
 * quick too. The same seed gives the same battle.
 */
let scout: World | null = null;
/** How much of the time the shown battle needs (0-1), and when it was last run. */
let load = 0, lastRun = 0;

function runScout() {
  if (!scout || !history) return;
  const now = performance.now();
  if (seek || (load > 0.6 && now - lastRun < 500)) { setTimeout(runScout, 250); return; }
  if (history.reach > scout.time) history.rewind(Infinity, scout);
  while (scout.winner === null && scout.time < 1500 && performance.now() - now < 10) { scout.step(); history.note(scout); }
  scout.evCount = 0; scout.messages.length = 0;
  if (scout.winner !== null || scout.time >= 1500) scout = null;
  else setTimeout(runScout, 2);
}

/** A copy of `src` (its first `len` values) in a recycled buffer when one of the right size is free. */
function copy<T extends Float32Array | Uint8Array | Int32Array | Float64Array>(src: T, len = src.length): T {
  const C = src.constructor as { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number };
  const bytes = Math.max(len, 1) * C.BYTES_PER_ELEMENT;
  const k = spare.findIndex((b) => b.byteLength === bytes);
  const buf = k >= 0 ? spare.splice(k, 1)[0] : new ArrayBuffer(bytes);
  const out = new C(buf, 0, Math.max(len, 1));
  out.set(src.subarray(0, len) as never);
  return out;
}

function snapshot(w: World, stepMs: number): { snap: Snapshot; transfer: ArrayBuffer[] } {
  const reg = new Float64Array(w.regiments.length * REG_FIELDS.length);
  w.regiments.forEach((r, i) => {
    const o = i * REG_FIELDS.length;
    REG_FIELDS.forEach((f, k) => {
      const v = (r as unknown as Record<string, unknown>)[f];
      reg[o + k] = f === 'form' ? FORMS.indexOf(r.form) : f === 'order' ? ORDERS.indexOf(r.order) : typeof v === 'boolean' ? (v ? 1 : 0) : (v as number);
    });
  });
  const tr = w.terrain;
  let ice: Uint8Array | null = null;
  if (tr.def.frozen && (!lastIce || tr.ice.some((v, i) => v !== lastIce![i]))) { lastIce = tr.ice.slice(); ice = tr.ice.slice(); }
  let works: Uint8Array | null = null;
  if (tr.works.version !== lastWorks) { lastWorks = tr.works.version; works = tr.works.state.slice(); }
  const p = w.pCount;
  const snap: Snapshot = {
    time: w.time, winner: w.winner, winText: w.winText, stepMs,
    x: copy(w.x), y: copy(w.y), vx: copy(w.vx), vy: copy(w.vy), facing: copy(w.facing), hitFlash: copy(w.hitFlash),
    state: copy(w.state), tgt: copy(w.tgt), turret: copy(w.turret), muzzle: copy(w.muzzle), ship: copy(w.ship), swim: copy(w.swim),
    pCount: p, px0: copy(w.px0, p), py0: copy(w.py0, p), px1: copy(w.px1, p), py1: copy(w.py1, p), pt: copy(w.pt, p), pdur: copy(w.pdur, p), pkind: copy(w.pkind, p),
    puffX: copy(w.puffX), puffY: copy(w.puffY), puffAge: copy(w.puffAge), puffSize: copy(w.puffSize),
    evCount: w.evCount, evType: copy(w.evType, w.evCount), evX: copy(w.evX, w.evCount), evY: copy(w.evY, w.evCount),
    messages: w.messages.splice(0), goals: w.goalHeld.slice(), reg, ice, works,
  };
  w.evCount = 0;
  const transfer: ArrayBuffer[] = [];
  for (const v of Object.values(snap)) if (ArrayBuffer.isView(v)) transfer.push(v.buffer as ArrayBuffer);
  return { snap, transfer };
}

const post = (m: FromWorker, transfer: ArrayBuffer[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

/** Runs towards the wanted moment in short bursts, so that a newer jump can take over. */
function runSeek() {
  if (!seek || !world) return;
  const t0 = performance.now();
  while (world.time < seek.time - 1e-6 && performance.now() - t0 < 120) { world.step(); history!.note(); }
  world.evCount = 0; world.messages.length = 0;
  if (world.time < seek.time - 1e-6) { post({ type: 'seeking', time: world.time }); setTimeout(runSeek, 0); return; }
  const { snap, transfer } = snapshot(world, 0);
  post({ type: 'seeked', snap, id: seek.id }, transfer);
  seek = null;
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      const entry = SCENARIOS.find((s) => s.id === m.id) ?? SCENARIOS[0];
      const build = async () => new World(withSurvivors(withMenPerCircle(m.custom ? toScenario(m.custom) : withVariants(await entry.make(), entry.id, m.what), m.per), m.survivors), m.seed);
      const w = world = await build();
      history = new History(w);
      lastWorks = 0;
      const { snap, transfer } = snapshot(w, 0);
      post({ type: 'ready', n: w.n, typeList: w.typeList, factions: w.factions, regiments: w.regiments, type_: w.type.slice(), faction: w.faction.slice(), snap }, transfer);
      scout = await build();
      setTimeout(runScout, 1500);
    } else if (m.type === 'run' && world) {
      if (m.recycle) spare = m.recycle.concat(spare).slice(0, 90);
      const t0 = performance.now(), since = t0 - lastRun;
      lastRun = t0;
      for (let k = 0; k < m.steps; k++) { world.step(); history!.note(); }
      if (since < 500) load += ((performance.now() - t0) / since - load) * 0.1;
      const { snap, transfer } = snapshot(world, m.steps ? (performance.now() - t0) / m.steps : 0);
      post({ type: 'snap', snap }, transfer);
    } else if (m.type === 'seek' && world) {
      const busy = !!seek;
      seek = { time: m.time, id: m.id };
      history!.rewind(m.time);
      if (!busy) runSeek();
    }
  } catch (err) {
    post({ type: 'error', message: String((err as Error)?.stack ?? err) });
  }
};
