import { tr } from '../i18n';
import type { FactionDef, Scenario, UnitType } from './types';
import type { Terrain } from './terrain';
import type { Regiment } from './world';

/**
 * What the renderer, audio and UI read from a battle. Both the World itself (when the simulation runs on the main
 * thread) and RemoteWorld (a copy refreshed from the simulation worker every frame) provide it.
 */
export interface WorldView {
  readonly scenario: Scenario;
  readonly terrain: Terrain;
  readonly factions: FactionDef[];
  readonly typeList: UnitType[];
  readonly regiments: Regiment[];
  readonly n: number;
  readonly time: number;
  readonly winner: number | null;
  readonly winText: string;
  /** Seconds each of the scenario's goals has been held. */
  readonly goalHeld: number[];
  readonly x: Float32Array; readonly y: Float32Array;
  readonly vx: Float32Array; readonly vy: Float32Array;
  readonly facing: Float32Array;
  readonly hitFlash: Float32Array;
  readonly turret: Float32Array; readonly muzzle: Float32Array;
  /** Ships: per unit oars, seconds sinking and captor; and the men in the water (sim/naval.ts). */
  readonly ship: Float32Array; readonly swim: Float32Array;
  readonly state: Uint8Array;
  readonly type: Uint8Array;
  readonly faction: Uint8Array;
  readonly tgt: Int32Array;
  readonly pCount: number;
  readonly px0: Float32Array; readonly py0: Float32Array; readonly px1: Float32Array; readonly py1: Float32Array;
  readonly pt: Float32Array; readonly pdur: Float32Array; readonly pkind: Uint8Array;
  readonly puffX: Float32Array; readonly puffY: Float32Array; readonly puffAge: Float32Array; readonly puffSize: Float32Array;
  /** Sound events since the audio last read them; the audio sets this back to 0. */
  evCount: number;
  readonly evType: Uint8Array; readonly evX: Float32Array; readonly evY: Float32Array;
  /** Captions raised by the simulation; the UI shifts them off. */
  readonly messages: string[];
  factionStats(): FactionStats[];
}

/** What became of a body of men (or of ships). `men` is the sum of the rest. */
export interface Tally {
  men: number;
  /** Still with the army: fighting, not yet arrived, or running. */
  menAlive: number;
  /** Killed or wounded. The simulation does not tell the two apart: these men are out of the fight. */
  dead: number;
  /** Went through the ice, or a ship sunk. */
  drowned: number;
  /** Left the field alive: withdrawn, or fled beyond the edge. */
  left: number;
  taken: number;
}
export interface FactionStats extends Tally { faction: FactionDef }

export const newTally = (): Tally => ({ men: 0, menAlive: 0, dead: 0, drowned: 0, left: 0, taken: 0 });

/** Adds a regiment's men to a tally, by what has become of them. */
export function tally(r: Regiment, state: Uint8Array, t: Tally = newTally()): Tally {
  const per = r.def.menPerUnit ?? 1;
  t.men += r.initial * per;
  for (const u of r.units) {
    const s = state[u];
    if (s === 0 /* Dead */) t.dead += per;
    else if (s === 3 /* Drowned */) t.drowned += per;
    else if (s === 4 /* Fled */) t.left += per;
    else if (s === 5 /* Surrendered */) t.taken += per;
    else t.menAlive += per;
  }
  return t;
}

/** "1,310 killed or wounded, 90 left the field", or '' while nobody has been lost. */
export function lossesText(t: Tally, naval: boolean): string {
  const n = (v: number, what: string) => (v ? [tr(`{0} ${what}`, v.toLocaleString())] : []);
  return (naval
    ? [...n(t.dead + t.drowned, 'sunk'), ...n(t.taken, 'taken'), ...n(t.left, 'got away')]
    : [...n(t.dead, 'killed or wounded'), ...n(t.drowned, 'drowned'), ...n(t.left, 'left the field'), ...n(t.taken, 'captured')]).join(', ');
}

/** Per-faction counts for the HUD (shared by World and RemoteWorld). */
export function factionStats(w: Pick<WorldView, 'factions' | 'regiments' | 'state'>): FactionStats[] {
  return w.factions.map((f, fi) => {
    const t = newTally();
    for (const r of w.regiments) {
      if (r.faction !== fi) continue;
      // A side that came by sea is counted in ships, not in the men it put on an islet.
      if (!r.type.ship && w.regiments.some((o) => o.type.ship && o.side === r.side)) continue;
      tally(r, w.state, t);
    }
    return { faction: f, ...t };
  });
}
