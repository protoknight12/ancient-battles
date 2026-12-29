/**
 * Going back in time. The simulation only runs forwards, so while a battle runs its whole state is copied every few
 * seconds (a keyframe). A jump goes back to the last keyframe before the wanted moment and runs on from there; the same
 * steps always give the same battle. Used by the worker and by LocalSim; no browser code.
 */
import type { World } from './world';

/** Bytes of keyframes kept: past this every second one is dropped and they are taken half as often. */
const BUDGET = 220_000_000;

export interface Keyframe { time: number; bytes: number; data: unknown }

export class History {
  private frames: Keyframe[] = [];
  private every = 12;

  constructor(private w: World) { this.note(); }

  /** Time of the newest keyframe. */
  get reach() { return this.frames[this.frames.length - 1].time; }

  /** Call after each step: takes a keyframe when one is due. `w` may be a second copy of the same battle that runs ahead. */
  note(w = this.w) {
    const last = this.frames[this.frames.length - 1];
    if (last && w.time < last.time + this.every) return;
    this.frames.push(w.save());
    if (this.frames.reduce((n, f) => n + f.bytes, 0) > BUDGET) {
      this.frames = this.frames.filter((_, i) => i % 2 === 0);
      this.every *= 2;
    }
  }

  /** Puts the world at the best keyframe for reaching `time` (or leaves it, when running on is shorter). */
  rewind(time: number, w = this.w) {
    const now = w.time;
    let best: Keyframe | null = null;
    for (const f of this.frames) if (f.time <= time + 1e-6) best = f;
    if (best && (now > time || best.time > now)) w.load(best);
  }
}

type Typed = Float32Array | Uint8Array | Int32Array | Int16Array | Uint16Array;
type Bag = Record<string, unknown>;

/** Copies the plain state of an object: numbers, strings, flags, typed arrays and small lists. `ref` names shared objects. */
export function saveFields(o: object, skip: ReadonlySet<string>, ref: (v: object) => number, len?: (key: string) => number | undefined): { bag: Bag; bytes: number } {
  const bag: Bag = {};
  let bytes = 0;
  for (const [k, v] of Object.entries(o)) {
    if (skip.has(k) || typeof v === 'function') continue;
    if (ArrayBuffer.isView(v)) { const c = (v as Typed).slice(0, len?.(k)); bag[k] = c; bytes += c.byteLength; }
    else if (Array.isArray(v)) bag[k] = v.slice();
    else if (v && typeof v === 'object') bag[k] = ref(v) >= 0 ? { ref: ref(v) } : v;
    else bag[k] = v;
  }
  return { bag, bytes };
}

/** Puts saved fields back. Typed arrays of the same size are filled in place, because others hold on to them. */
export function loadFields(o: object, bag: Bag, deref: (i: number) => unknown) {
  const t = o as Bag;
  for (const [k, v] of Object.entries(bag)) {
    if (ArrayBuffer.isView(v)) {
      const cur = t[k] as Typed | undefined;
      if (cur && ArrayBuffer.isView(cur) && cur.length >= (v as Typed).length) (cur as Float32Array).set(v as Float32Array);
      else t[k] = (v as Typed).slice();
    } else if (Array.isArray(v)) t[k] = v.slice();
    else if (v && typeof v === 'object' && 'ref' in v) t[k] = deref((v as { ref: number }).ref);
    else t[k] = v;
  }
}
