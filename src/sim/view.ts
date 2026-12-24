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
  factionStats(): { faction: FactionDef; men: number; menAlive: number }[];
}

/** Per-faction counts for the HUD (shared by World and RemoteWorld). */
export function factionStats(w: Pick<WorldView, 'factions' | 'regiments' | 'state'>) {
  return w.factions.map((f, fi) => {
    let men = 0, menAlive = 0;
    for (const r of w.regiments) {
      if (r.faction !== fi) continue;
      // A side that came by sea is counted in ships, not in the men it put on an islet.
      if (!r.type.ship && w.regiments.some((o) => o.type.ship && o.side === r.side)) continue;
      const per = r.def.menPerUnit ?? 1;
      men += r.initial * per;
      for (const u of r.units) if (w.state[u] === 1 /* Active */ || w.state[u] === 6 /* Waiting */) menAlive += per;
    }
    return { faction: f, men, menAlive };
  });
}
