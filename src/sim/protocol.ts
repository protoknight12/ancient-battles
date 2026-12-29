/** Messages between the main thread (RemoteWorld) and the simulation worker (simWorker.ts). */
import type { FactionDef, UnitType } from './types';
import type { Regiment } from './world';
import type { BattleDoc } from '../scenarios/custom';
import type { Survivors } from '../scenarios/carry';

/** Regiment fields that change during a battle, sent every frame as numbers (strings as indexes into the tables below). */
export const REG_FIELDS = ['alive', 'cx', 'cy', 'ax', 'ay', 'facing', 'width', 'spacing', 'shift', 'engaged', 'morale',
  'routed', 'surrendered', 'arrived', 'form', 'order', 'layoutN', 'charging'] as const;
export const FORMS = ['line', 'phalanx', 'shieldwall', 'column', 'orb', 'crescent', 'wedge', 'loose'] as const;
export const ORDERS = ['hold', 'defend', 'advance', 'charge', 'skirmish', 'withdraw', 'surrender', 'shoot'] as const;

export type ToWorker =
  | { type: 'init'; id: string; seed: number; per: number; custom?: BattleDoc; survivors?: Survivors; what?: string[] }
  /** Run this many steps, then send a snapshot. `recycle` returns the previous snapshot's buffers for reuse. */
  | { type: 'run'; steps: number; recycle?: ArrayBuffer[] }
  /** Go to this moment (back or forward), then send a 'seeked' snapshot. A later seek replaces one still running. */
  | { type: 'seek'; time: number; id: number };

export interface Snapshot {
  time: number; winner: number | null; winText: string; stepMs: number;
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array; facing: Float32Array; hitFlash: Float32Array;
  state: Uint8Array; tgt: Int32Array;
  turret: Float32Array; muzzle: Float32Array;
  ship: Float32Array; swim: Float32Array;
  pCount: number; px0: Float32Array; py0: Float32Array; px1: Float32Array; py1: Float32Array; pt: Float32Array; pdur: Float32Array; pkind: Uint8Array;
  puffX: Float32Array; puffY: Float32Array; puffAge: Float32Array; puffSize: Float32Array;
  evCount: number; evType: Uint8Array; evX: Float32Array; evY: Float32Array;
  messages: string[];
  goals: number[];
  reg: Float64Array;
  /** The ice grid, only when it changed. */
  ice: Uint8Array | null;
  /** State of each piece of wall, only when one changed. */
  works: Uint8Array | null;
}

export type FromWorker =
  | { type: 'ready'; n: number; typeList: UnitType[]; factions: FactionDef[]; regiments: Regiment[]; type_: Uint8Array; faction: Uint8Array; snap: Snapshot }
  | { type: 'snap'; snap: Snapshot }
  /** Progress of a seek that takes a while, and its end. */
  | { type: 'seeking'; time: number }
  | { type: 'seeked'; snap: Snapshot; id: number }
  | { type: 'error'; message: string };
