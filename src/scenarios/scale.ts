import type { Scenario } from '../sim/types';
import { UNIT_TYPES } from '../sim/unitTypes';

/**
 * Re-draws a battle with fewer men per circle: each regiment gets more circles (same men in total), laid out over a
 * proportionally larger area. `per` is the number of men one circle stands for; a battle can't be coarser than it was
 * authored. A `{men}` in the battle's notes becomes the chosen number. Guns (one circle = one gun) are left as they are. `per` = 1 is one circle for each man.
 */
export function withMenPerCircle(sc: Scenario, per: number): Scenario {
  if (!(per >= 1)) return sc;
  const notes = sc.notes?.map((n) => n.replace('{men}', per === 1 ? 'one man' : `${per} men`));
  const regiments = sc.regiments.map((def) => {
    const old = def.menPerUnit ?? 1;
    const ut = UNIT_TYPES[def.unitType];
    if (!ut || ut.weapon === 'cannon' || ut.crewServed || per >= old) return def;
    const k = old / per;
    const count = Math.round(def.count * k);
    // More men cover more ground: files grow with the square root, spacing tightens a little for the open orders of
    // 1885 (drawn 5 m apart), but never below the width of two men.
    const spacing = def.spacing === undefined ? undefined : Math.max(ut.radius * 2.3, def.spacing / Math.sqrt(k));
    const files = def.spacing === undefined ? Math.sqrt(k) : Math.sqrt(k) * def.spacing / (spacing as number) / Math.sqrt(k);
    // A phalanx keeps its frontage and gets deeper: wider, it would grow into the regiments beside it.
    const width = def.formation === 'phalanx' ? def.width : Math.max(1, Math.round(def.width * files));
    // Followers stand off their leader by more as both blocks grow.
    const grow = def.spacing === undefined ? Math.sqrt(k) : 1;
    const followOffset = def.followOffset && { x: def.followOffset.x * grow, y: def.followOffset.y * grow };
    return { ...def, count, menPerUnit: per, spacing, width, followOffset };
  });
  return { ...sc, regiments, notes };
}

/** The men one circle stands for as the battle is authored. Guns and machines (one circle each, with a crew) don't count. */
export function authoredMen(sc: Scenario): number {
  return Math.max(1, ...sc.regiments.filter((r) => {
    const ut = UNIT_TYPES[r.unitType];
    return ut && ut.weapon !== 'cannon' && !ut.crewServed;
  }).map((r) => r.menPerUnit ?? 1));
}

/**
 * Men-per-circle choices for each battle. `ok` levels were run to the end and the historical winner holds with casualties
 * in the expected range; `rough` levels also end with the right winner but the losses are off (fine detail makes
 * every bullet find a target, so the defenders suffer more); `def` is the level used until the player picks another.
 * A battle not listed here only offers the level it was authored at.
 */
export const DETAIL: Record<string, { def: number; ok: number[]; rough?: number[] }> = {
  'thermopylae-1': { def: 2, ok: [2, 1], rough: [5] },
  'thermopylae-3': { def: 2, ok: [4, 2, 1] },
  ice: { def: 1, ok: [2, 1] },
  'ice-legend': { def: 1, ok: [2, 1] },
  slivnitsa: { def: 5, ok: [5], rough: [10, 2, 1] },
  campaign1885: { def: 25, ok: [25] },
  osowiec: { def: 2, ok: [5, 2, 1] },
  shipka: { def: 10, ok: [10] },
};
