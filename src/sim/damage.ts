/**
 * What a hit does. A missile either finds nothing, is stopped (shield, armour) or gets through, and what gets
 * through puts a man out of action: at once, or with the next one. Vehicles are not worn down at all: a round
 * either penetrates the armour or it does nothing. Hand-to-hand blows against men still wear down hit points.
 */

/** What struck. Melee blows carry the attacker's Weapon instead. */
export type Missile = 'arrow' | 'javelin' | 'stone' | 'bullet' | 'shell' | 'tank-shell' | 'rocket' | 'air-gun' | 'bomb' | 'boulder' | 'bolt';

/**
 * Per missile: `hit` = chance that a round arriving at a man really strikes him (the rest pass between the ranks or
 * glance off; also the main balance knob), `down` = chance that one which gets through disables him outright,
 * `shield` and `armour` = how well those stop it, as multiples of the unit's shieldBlock and armour.
 */
export const MISSILES: Record<Missile, { hit: number; down: number; shield: number; armour: number }> = {
  arrow: { hit: 0.25, down: 0.65, shield: 2, armour: 1.5 },
  javelin: { hit: 0.5, down: 0.75, shield: 1.6, armour: 1.1 },
  stone: { hit: 0.3, down: 0.45, shield: 1.8, armour: 1.5 },
  bullet: { hit: 0.1, down: 0.85, shield: 0, armour: 1 },
  shell: { hit: 0.18, down: 0.75, shield: 0, armour: 0.5 },
  'tank-shell': { hit: 0.3, down: 0.75, shield: 0, armour: 0.5 },
  rocket: { hit: 0.3, down: 0.75, shield: 0, armour: 0.5 },
  'air-gun': { hit: 0.35, down: 0.85, shield: 0, armour: 0.3 },
  bomb: { hit: 0.45, down: 0.85, shield: 0, armour: 0.3 },
  boulder: { hit: 0.7, down: 0.9, shield: 0, armour: 0.3 },
  bolt: { hit: 0.6, down: 0.9, shield: 0.5, armour: 0.5 },
};

/** A wound that does not disable takes this share of a man's (or vehicle's) hit points: the second one finishes him. */
export const WOUND = 0.6;

/** Aircraft weapons beat any armour here (they strike the thin top of a vehicle). */
const AIR_PENETRATION: Partial<Record<Missile, number>> = { 'air-gun': 220, bomb: 320 };

/**
 * Chance that a round which hits a vehicle gets through. `power` is the firing gun's damage stat (before the
 * scenario's damageFactor), `armour` the target's 0..1. An M1A1 gun beats a T-72 almost every time, a T-72 rarely
 * beats an M1A1 from the front, a T-55 practically never. Small arms never do.
 */
export function penetrationChance(kind: Missile, power: number, armour: number, frontal: boolean): number {
  if (kind === 'arrow' || kind === 'javelin' || kind === 'stone' || kind === 'bullet' || kind === 'bolt') return 0;
  const air = AIR_PENETRATION[kind];
  const ratio = (air ?? power) / (250 * armour * armour + 1) * (air === undefined && !frontal ? 1.5 : 1);
  return Math.max(0, Math.min(0.9, (ratio - 0.4) / 1.1));
}
