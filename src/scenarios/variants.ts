/** "What if": changes to a premade battle that the player can switch on in its briefing. */
import type { Scenario } from '../sim/types';

export interface Variant {
  id: string;
  /** Finishes "What if..." */
  label: string;
  apply(sc: Scenario): Scenario;
}

/** The captions, without those that would no longer be true. */
const without = (sc: Scenario, ...words: RegExp[]) => sc.events?.filter((e) => !words.some((w) => w.test(e.text)));
const drop = (sc: Scenario, gone: (r: Scenario['regiments'][number]) => boolean): Scenario['regiments'] => {
  const names = new Set(sc.regiments.filter(gone).map((r) => r.name));
  return sc.regiments.filter((r) => !names.has(r.name)).map((r) => ({
    ...r, follow: r.follow && names.has(r.follow) ? undefined : r.follow, orders: r.orders?.map((o) => (o.target && names.has(o.target) ? { ...o, target: undefined } : o)),
  }));
};
const sideOf = (sc: Scenario, faction: string) => sc.factions.find((f) => f.id === faction)?.side;
const noWall: Variant = { id: 'no-wall', label: 'the Phocian wall had not been there?', apply: (sc) => ({ ...sc, terrain: { ...sc.terrain, works: undefined } }) };

export const VARIANTS: Record<string, Variant[]> = {
  'thermopylae-1': [noWall],
  'thermopylae-3': [
    { id: 'path-held', label: 'the Phocians had held the mountain path?', apply: (sc) => ({
      ...sc,
      // Nobody comes from behind, so nobody has to fall back to the hillock or surrender.
      regiments: drop(sc, (r) => r.name === 'Immortals').map((r) => (sideOf(sc, r.faction) === 0
        ? { ...r, orders: undefined } : r.name === 'Persian levies' ? { ...r, orders: undefined } : { ...r, orders: r.orders?.map((o) => ({ ...o, waypoint: undefined })) })),
      events: without(sc, /Immortals/, /Caught between/, /Thebans break/, /hillock/, /final assault/),
      divisions: sc.divisions?.filter((d) => d.id !== 'immortals'),
    }) },
    noWall,
  ],
  jerusalem: [
    { id: 'no-towers', label: 'the crusaders had found no wood for siege towers?', apply: (sc) => ({ ...sc, regiments: drop(sc, (r) => r.unitType === 'siege-tower'), events: without(sc, /tower|breach/i) }) },
  ],
  shipka: [
    { id: 'no-relief', label: 'Radetzky\'s reinforcements had not come in time?', apply: (sc) => ({
      ...sc, regiments: drop(sc, (r) => r.division === 'ru-rifles' || r.division === 'ru-14'), events: without(sc, /Radetzky|Dragomirov|2[456] August/),
    }) },
  ],
  slivnitsa: [
    { id: 'late', label: 'the Bulgarian reinforcements had come a day later?', apply: (sc) => {
      const day = 220; // about one day of this battle's three
      return {
        ...sc,
        regiments: sc.regiments.map((r) => (r.arrive && sideOf(sc, r.faction) === 0 ? { ...r, arrive: r.arrive + day, orders: r.orders?.map((o) => ({ ...o, at: o.at + day })) } : r)),
        events: without(sc, /Benderev/, /Tantilov/, /Preslav/, /Eastern Corps/, /Popov/),
      };
    } },
  ],
  osowiec: [
    { id: 'no-gas', label: 'the Germans had attacked without gas?', apply: (sc) => ({
      ...sc, gas: undefined, regiments: sc.regiments.map((r) => (r.unitType === 'russian-gassed' ? { ...r, unitType: 'russian-infantry' } : r)),
      events: without(sc, /gas/i, /cloud/i, /cough/i, /dead men/i),
    }) },
  ],
};

/** The battle with the chosen changes. */
export function withVariants(sc: Scenario, id: string, chosen: string[] | undefined): Scenario {
  const on = (VARIANTS[id] ?? []).filter((v) => chosen?.includes(v.id));
  if (!on.length) return sc;
  let out = sc;
  for (const v of on) out = v.apply(out);
  return { ...out, whatIf: on.map((v) => v.label), carryTo: undefined, timeLimit: out.timeLimit && { ...out.timeLimit, text: 'Time is up.' } };
}
