/**
 * Runs the battle in a Web Worker (simWorker.ts) and keeps a read-only copy of it on the main thread for the renderer,
 * audio and UI. Each frame the main thread asks for the steps it is owed and draws the latest snapshot, so a slow
 * step never blocks drawing or the camera. LocalSim runs the World on the main thread instead (?noworker).
 */
import type { FactionDef, Scenario, UnitType } from './types';
import type { BattleDoc } from '../scenarios/custom';
import type { Survivors } from '../scenarios/carry';
import { Terrain } from './terrain';
import { World, MAX_PUFFS, type Regiment } from './world';
import { History } from './history';
import { factionStats, type WorldView } from './view';
import { FORMS, ORDERS, REG_FIELDS, type FromWorker, type Snapshot, type ToWorker } from './protocol';

/** The interface main.ts drives the battle through, whichever thread it runs on. */
export interface Sim {
  readonly view: WorldView;
  /** Ask for `steps` more steps (they may arrive on a later frame). */
  advance(steps: number): void;
  /** Steps asked for but not yet shown. */
  readonly pending: number;
  /** Average milliseconds per step recently. */
  readonly stepMs: number;
  /** Go to this moment of the battle, back or forward. `progress` gets the time reached so far. Resolves false if a later jump took over. */
  seek(time: number, progress: (t: number) => void): Promise<boolean>;
  dispose(): void;
}

export class LocalSim implements Sim {
  readonly view: World;
  stepMs = 0;
  readonly pending = 0;
  private history: History;
  private seekId = 0;
  constructor(scenario: Scenario, seed = 1) { this.view = new World(scenario, seed); this.history = new History(this.view); }
  advance(steps: number) {
    if (!steps) return;
    const t0 = performance.now();
    for (let k = 0; k < steps; k++) { this.view.step(); this.history.note(); }
    this.stepMs = this.stepMs * 0.8 + ((performance.now() - t0) / steps) * 0.2;
  }
  async seek(time: number, progress: (t: number) => void) {
    const id = ++this.seekId, w = this.view;
    this.history.rewind(time);
    while (w.time < time - 1e-6) {
      const t0 = performance.now();
      while (w.time < time - 1e-6 && performance.now() - t0 < 60) { w.step(); this.history.note(); }
      w.evCount = 0; w.messages.length = 0;
      progress(w.time);
      await new Promise((r) => setTimeout(r));
      if (id !== this.seekId) return false;
    }
    return true;
  }
  dispose() { this.seekId++; }
}

class RemoteWorld implements WorldView {
  time = 0; winner: number | null = null; winText = ''; goalHeld: number[] = [];
  x: Float32Array = new Float32Array(0); y: Float32Array = new Float32Array(0); vx: Float32Array = new Float32Array(0); vy: Float32Array = new Float32Array(0);
  facing: Float32Array = new Float32Array(0); hitFlash: Float32Array = new Float32Array(0); state: Uint8Array = new Uint8Array(0); tgt: Int32Array = new Int32Array(0);
  turret: Float32Array = new Float32Array(0); muzzle: Float32Array = new Float32Array(0);
  ship: Float32Array = new Float32Array(1); swim: Float32Array = new Float32Array(0);
  pCount = 0;
  px0: Float32Array = new Float32Array(0); py0: Float32Array = new Float32Array(0); px1: Float32Array = new Float32Array(0); py1: Float32Array = new Float32Array(0);
  pt: Float32Array = new Float32Array(0); pdur: Float32Array = new Float32Array(0); pkind: Uint8Array = new Uint8Array(0);
  puffX: Float32Array = new Float32Array(MAX_PUFFS); puffY: Float32Array = new Float32Array(MAX_PUFFS); puffAge: Float32Array = new Float32Array(MAX_PUFFS).fill(-1); puffSize: Float32Array = new Float32Array(MAX_PUFFS);
  evCount = 0; evType: Uint8Array = new Uint8Array(0); evX: Float32Array = new Float32Array(0); evY: Float32Array = new Float32Array(0);
  readonly messages: string[] = [];
  constructor(
    readonly scenario: Scenario, readonly terrain: Terrain, readonly n: number, readonly typeList: UnitType[],
    readonly factions: FactionDef[], readonly regiments: Regiment[], readonly type: Uint8Array, readonly faction: Uint8Array,
  ) {}

  factionStats() { return factionStats(this); }

  /** Take a snapshot in; returns the buffers it replaces, for the worker to reuse. */
  apply(s: Snapshot): ArrayBuffer[] {
    const old: ArrayBuffer[] = [];
    const self = this as unknown as Record<string, unknown>;
    for (const k of ['x', 'y', 'vx', 'vy', 'facing', 'hitFlash', 'state', 'tgt', 'turret', 'muzzle', 'ship', 'swim', 'px0', 'py0', 'px1', 'py1', 'pt', 'pdur', 'pkind', 'puffX', 'puffY', 'puffAge', 'puffSize'] as const) {
      const prev = self[k] as ArrayBufferView;
      if (prev.byteLength) old.push(prev.buffer as ArrayBuffer);
      self[k] = s[k];
    }
    this.time = s.time; this.winner = s.winner; this.winText = s.winText; this.goalHeld = s.goals; this.pCount = s.pCount;
    // Sound events add up until the audio has played them.
    if (this.evCount === 0) { this.evType = s.evType; this.evX = s.evX; this.evY = s.evY; this.evCount = s.evCount; }
    else if (s.evCount) {
      const n = this.evCount + s.evCount;
      const t = new Uint8Array(n), ex = new Float32Array(n), ey = new Float32Array(n);
      t.set(this.evType.subarray(0, this.evCount)); t.set(s.evType.subarray(0, s.evCount), this.evCount);
      ex.set(this.evX.subarray(0, this.evCount)); ex.set(s.evX.subarray(0, s.evCount), this.evCount);
      ey.set(this.evY.subarray(0, this.evCount)); ey.set(s.evY.subarray(0, s.evCount), this.evCount);
      this.evType = t; this.evX = ex; this.evY = ey; this.evCount = n;
    }
    this.messages.push(...s.messages);
    const F = REG_FIELDS.length;
    this.regiments.forEach((r, i) => {
      const rr = r as unknown as Record<string, unknown>;
      REG_FIELDS.forEach((f, k) => {
        const v = s.reg[i * F + k];
        rr[f] = f === 'form' ? FORMS[v] : f === 'order' ? ORDERS[v] : typeof rr[f] === 'boolean' ? v === 1 : v;
      });
    });
    if (s.ice) { this.terrain.ice.set(s.ice); this.terrain.iceDirty = true; }
    if (s.works) this.terrain.works.state.set(s.works);
    return old;
  }
}

export class WorkerSim implements Sim {
  private worker: Worker;
  private inFlight = 0;
  private owed = 0;
  private recycle: ArrayBuffer[] = [];
  stepMs = 0;
  view!: RemoteWorld;

  private constructor() {
    this.worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' });
  }

  /** Starts the worker on a battle and resolves once its first snapshot has arrived. */
  static async start(scenario: Scenario, id: string, per: number, custom?: BattleDoc, survivors?: Survivors, what?: string[], seed = 1): Promise<WorkerSim> {
    const sim = new WorkerSim();
    // Build our own copy of the terrain (for drawing) while the worker builds the battle.
    const terrain = new Terrain(scenario.terrain);
    await new Promise<void>((resolve, reject) => {
      sim.worker.onerror = (e) => reject(new Error(e.message || 'The simulation worker failed to start'));
      sim.worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data;
        if (m.type === 'error') { console.error(m.message); reject(new Error(m.message)); return; }
        if (m.type === 'ready') {
          // The worker speaks English: names and texts come from our own, translated copy of the battle.
          m.regiments.forEach((r, i) => { r.def = scenario.regiments[i]; });
          m.factions = scenario.factions;
          sim.view = new RemoteWorld(scenario, terrain, m.n, m.typeList, m.factions, m.regiments, m.type_, m.faction);
          sim.view.apply(m.snap);
          resolve();
        } else if (m.type === 'snap') sim.onSnap(m.snap);
        else if (m.type === 'seeking') sim.jump?.progress(m.time);
        else if (m.type === 'seeked' && m.id === sim.jump?.id) {
          sim.recycle.push(...sim.view.apply(m.snap));
          sim.view.messages.length = 0; sim.view.evCount = 0;
          const j = sim.jump; sim.jump = null;
          j.done(true);
        }
      };
      sim.post({ type: 'init', id, seed, per, custom, survivors, what });
    });
    sim.worker.onerror = (e) => console.error('Simulation worker:', e.message);
    return sim;
  }

  get pending() { return this.inFlight + this.owed; }

  private post(m: ToWorker, transfer: ArrayBuffer[] = []) { this.worker.postMessage(m, transfer); }

  private onSnap(s: Snapshot) {
    this.recycle.push(...this.view.apply(s));
    if (s.stepMs) this.stepMs = this.stepMs * 0.8 + s.stepMs * 0.2;
    this.inFlight = 0;
    this.flush();
  }

  private flush() {
    if (this.inFlight || !this.owed) return;
    // One request at a time: steps owed meanwhile go in the next one.
    this.inFlight = this.owed; this.owed = 0;
    const recycle = this.recycle; this.recycle = [];
    this.post({ type: 'run', steps: this.inFlight, recycle }, recycle);
  }

  advance(steps: number) {
    this.owed += steps;
    this.flush();
  }

  private jump: { id: number; progress: (t: number) => void; done: (ok: boolean) => void } | null = null;
  private jumps = 0;

  seek(time: number, progress: (t: number) => void) {
    this.jump?.done(false);
    this.owed = 0;
    const id = ++this.jumps;
    this.post({ type: 'seek', time, id });
    return new Promise<boolean>((done) => { this.jump = { id, progress, done }; });
  }

  dispose() { this.jump?.done(false); this.worker.terminate(); }
}
