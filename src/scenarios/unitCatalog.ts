/** How the battle creator sorts the unit types: by era and by what they are. */
import { UNIT_TYPES } from '../sim/unitTypes';
import type { UnitType } from '../sim/types';

export const ERAS = ['Ancient', 'Middle Ages', '19th century', 'World Wars', 'Modern', 'Forts and siege'] as const;
export type Era = (typeof ERAS)[number];

const LISTS: Record<Exclude<Era, 'Ancient'>, string> = {
  'Middle Ages': 'teutonic-knight sergeant estonian druzhina militia knight mounted-sergeant rus-archer crossbowman swordsman crusader-knight crusader-foot fatimid-infantry fatimid-archer fatimid-cavalry',
  '19th century': 'bulgarian-infantry serbian-infantry bulgarian-volunteer krupp-gun la-hitte-gun hussar imperial-infantry opalchenets ottoman-infantry imperial-gun ottoman-gun cossack circassian',
  'World Wars': 'russian-infantry russian-militia russian-gassed german-infantry russian-maxim german-mg russian-gun german-howitzer gi-1944 german-1944 sherman destroyer',
  Modern: 'us-infantry coalition-infantry iraqi-infantry m1a1 challenger amx30 m60 t72 t55 bradley warrior bmp m109 mlrs iraqi-gun a10 f16 apache',
  'Forts and siege': 'bunker bunker-mg casemate mg-nest tower trebuchet catapult ballista battering-ram siege-tower',
};
const ERA_OF = new Map<string, Era>(Object.entries(LISTS).flatMap(([era, ids]) => ids.split(' ').map((id) => [id, era as Era] as [string, Era])));

export const eraOf = (id: string): Era => ERA_OF.get(id) ?? 'Ancient';

export function kindOf(u: UnitType): string {
  if (u.ship) return 'Ship';
  if (u.flies) return 'Aircraft';
  if (u.siege) return 'Siege machine';
  if (u.id === 'destroyer') return 'Ship';
  if (u.static) return 'Fortification';
  if (u.turret) return 'Vehicle';
  if (u.weapon === 'cannon' || u.crewServed) return 'Gun';
  if (u.mount !== 'none') return 'Cavalry';
  return u.weapon === 'bow' || u.weapon === 'sling' || u.weapon === 'crossbow' ? 'Archers and slingers' : 'Infantry';
}

/** What a number of these is a number of. */
export function countLabel(u: UnitType): string {
  return { Ship: 'Ships', Aircraft: 'Aircraft', 'Siege machine': 'Machines', Fortification: 'How many', Vehicle: 'Vehicles', Gun: 'Guns' }[kindOf(u)] ?? 'Men';
}

/** Strengths out of 5, for the picker. */
export function stats(u: UnitType): [string, number][] {
  const five = (v: number) => Math.max(0, Math.min(5, Math.round(v)));
  return [
    ['Attack', five(u.ship ? u.ship.ramPower * 4 : Math.max(u.meleeDamage / 4, (u.ranged?.damage ?? 0) / (u.ranged && u.ranged.damage > 60 ? 45 : 6)))],
    ['Defence', five((u.armour + u.shieldBlock) * 5 + (u.hp > 200 ? 1 : 0))],
    ['Speed', five(u.flies ? 5 : u.speed * 0.9)],
    ['Courage', five(u.discipline * 5)],
  ];
}

export const CATALOG = Object.values(UNIT_TYPES).map((u) => ({ id: u.id, name: u.name, era: eraOf(u.id), kind: kindOf(u), unit: u }))
  .sort((a, b) => ERAS.indexOf(a.era) - ERAS.indexOf(b.era) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
