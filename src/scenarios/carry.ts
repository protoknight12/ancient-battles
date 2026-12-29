import type { Scenario } from '../sim/types';
import type { WorldView } from '../sim/view';
import { tr } from '../i18n';
import { tally } from '../sim/view';

/** Men still fit to fight, by regiment name. */
export type Survivors = Record<string, number>;

/** Counts who is left of the regiments that fight on in the next battle (Scenario.carryTo). */
export function survivors(w: WorldView): Survivors {
  const out: Survivors = {};
  for (const r of w.regiments) if (w.scenario.carryTo?.regiments.includes(r.def.key ?? r.def.name)) {
    const t = tally(r, w.state);
    out[r.def.key ?? r.def.name] = t.menAlive + t.left;
  }
  return out;
}

export const listMen = (s: Survivors) => {
  const l = Object.entries(s).map(([name, men]) => `${men.toLocaleString()} ${tr(name)}`);
  return l.length > 1 ? tr('{0} and {1}', l.slice(0, -1).join(', '), l[l.length - 1]) : l[0] ?? '';
};

/**
 * Starts a battle with the men who came through the one before it. Apply after withMenPerCircle, so that the number is
 * rounded to the circles in use. A regiment never grows and never vanishes.
 */
export function withSurvivors(sc: Scenario, s: Survivors | undefined): Scenario {
  if (!s) return sc;
  const regiments = sc.regiments.map((def) => {
    const men = s[def.name];
    if (!(men >= 0)) return def;
    return { ...def, count: Math.min(def.count, Math.max(1, Math.round(men / (def.menPerUnit ?? 1)))) };
  });
  return { ...sc, regiments };
}
