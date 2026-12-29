import type { CommanderDef, DivisionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap } from './terrainData';

/*
 * Operation Desert Sabre: the ground offensive of the Gulf War, 04:00 24 February - 08:00 28 February 1991 ("the 100 hours").
 * Terrain: Copernicus GLO-90 DEM drawn at 1:250 (see desertsabre() in tools/build_terrain.py). x runs east, y south.
 * One hour is 4 seconds. One circle is 100 men with their vehicles; aircraft and helicopter circles are flights.
 * Sources: US Army, "The Whirlwind War" and "Certain Victory"; Gulf War Air Power Survey; Wikipedia (Gulf War,
 * Liberation of Kuwait campaign, 73 Easting, Medina Ridge, Highway of Death) and works cited there.
 * Strengths are rounded, Iraqi ones especially (nobody knows how many were still in their positions). Positions are approximate.
 */

const HOUR = 4;
/** Battle time from a date in February 1991 and a local hour. */
const T = (day: number, hour: number) => ((day - 24) * 24 + hour - 4) * HOUR;

/** Map coordinates from latitude and longitude (the box in public/data/desertsabre.json). */
const ll = (lat: number, lon: number) => ({ x: Math.round((lon - 44.6) * 387), y: Math.round((30.999 - lat) * 442.4) });
type XY = { x: number; y: number };
const off = (p: XY, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy });

const PER = 100;
const N = -Math.PI / 2, S = Math.PI / 2, E = 0;

/** A leg of an advance: leave at `at`, be at `to` by `by` (defend = drive there, firing at whatever is in range). */
type Leg = [at: number, to: XY, by: number];
const legs = (from: XY, list: Leg[], shift: XY): OrderChange[] => {
  let p = from;
  return list.map(([at, to, by]) => {
    const q = off(to, shift.x, shift.y);
    const speed = Math.max(0.5, (Math.hypot(q.x - p.x, q.y - p.y) / (by - at)) * 1.2);
    p = q;
    return { at, order: 'defend', waypoint: q, speed };
  });
};

type Part = [suffix: string, unitType: string, men: number, dx: number, dy: number];

/** A coalition division: its parts keep their offsets (dx east, dy south) along the same route. */
function corps(name: string, faction: string, division: string, start: XY, facing: number, parts: Part[], route: Leg[]): RegimentDef[] {
  return parts.map(([suffix, unitType, men, dx, dy]) => {
    const count = Math.max(8, Math.round(men / PER));
    const at = off(start, dx, dy);
    return {
      name: `${name} ${suffix}`, faction, unitType, count, x: at.x, y: at.y, facing,
      width: Math.ceil(Math.sqrt(count * 3)), spacing: 2.4, order: 'defend', menPerUnit: PER, division,
      orders: legs(at, route, { x: dx, y: dy }),
    };
  });
}

function iraqi(name: string, unitType: string, men: number, at: XY, facing: number, division: string,
  orders: OrderChange[] = [], extra: Partial<RegimentDef> = {}): RegimentDef {
  const count = Math.max(8, Math.round(men / PER));
  return {
    name, faction: 'iraq', unitType, count, x: at.x, y: at.y, facing, width: Math.ceil(Math.sqrt(count * 4)), spacing: 2.4,
    order: 'defend', menPerUnit: PER, division, orders, ...extra,
  };
}
const surrender = (at: number, from: XY, dy = 14): OrderChange => ({ at, order: 'surrender', waypoint: off(from, 0, dy) });
const flee = (at: number, to: XY, speed: number): OrderChange => ({ at, order: 'withdraw', waypoint: to, leave: true, speed });

/** An air or helicopter flight: each sortie flies to a point and attacks the nearest enemy from there. */
function flight(name: string, faction: string, unitType: string, aircraft: number, base: XY, sorties: [number, XY][]): RegimentDef {
  return {
    name, faction, unitType, count: Math.max(4, Math.round(aircraft / 3)), x: base.x, y: base.y, facing: N, width: 3, spacing: 7,
    formation: 'loose', order: 'defend', menPerUnit: 1, division: 'us-air',
    orders: sorties.map(([at, to]) => ({ at, order: 'shoot', waypoint: to, speed: 14 })),
  };
}

// ---------------------------------------------------------------- places
const salman = ll(30.47, 44.75), cobra = ll(29.75, 45.35), jalibah = ll(30.45, 46.55), hwy8west = ll(30.75, 46.2),
  hwy8 = ll(30.6, 46.9), rumaila = ll(30.3, 47.3), busayyah = ll(30.12, 46.1), easting73 = ll(29.8, 46.85),
  medinaRidge = ll(30.05, 46.85), norfolk = ll(29.85, 46.75), safwan = ll(30.12, 47.6), basra = ll(30.45, 47.75),
  jahra = ll(29.33, 47.62), mutla = ll(29.5, 47.62), kuwaitCity = ll(29.33, 47.95), burgan = ll(29.05, 47.9),
  jaber = ll(28.93, 47.8), jahraSouth = ll(29.18, 47.6);

const DIVISIONS: DivisionDef[] = [
  { id: 'us-18', name: 'XVIII Airborne Corps (west)', faction: 'usa', commander: 'Lt. Gen. Gary Luck', note: '101st Airborne, 24th Infantry, 82nd Airborne and 3rd Cavalry: the wide left hook to the Euphrates.' },
  { id: 'us-7', name: 'VII Corps (the main blow)', faction: 'usa', commander: 'Lt. Gen. Frederick Franks', note: '1st and 3rd Armored, 1st Infantry and 2nd Cavalry, to destroy the Republican Guard.' },
  { id: 'us-marcent', name: 'US Marines', faction: 'usa', commander: 'Lt. Gen. Walter Boomer', note: '1st and 2nd Marine Divisions and the Army Tiger Brigade, straight for Kuwait City.' },
  { id: 'us-air', name: 'Air support', faction: 'usa', commander: 'Lt. Gen. Charles Horner', note: 'Coalition air forces and Army attack helicopters.' },
  { id: 'uk-1', name: '1st (British) Armoured Division', faction: 'uk', commander: 'Maj. Gen. Rupert Smith', note: '4th and 7th Armoured Brigades, under VII Corps.' },
  { id: 'fr-6', name: '6th Light Armoured Division (Daguet)', faction: 'france', commander: 'Brig. Gen. Bernard Janvier', note: 'Guarded the far western flank and took As Salman.' },
  { id: 'jfc-n', name: 'Joint Forces Command North', faction: 'egypt', commander: 'Lt. Gen. Prince Khalid bin Sultan', note: 'Egyptian, Syrian and Saudi forces.' },
  { id: 'jfc-e', name: 'Joint Forces Command East', faction: 'saudi', commander: 'Lt. Gen. Prince Khalid bin Sultan', note: 'Saudi and Gulf states forces, up the coast.' },
  { id: 'iq-west', name: 'VII Corps and western screen', faction: 'iraq', commanderTitle: 'Commander not recorded here', commander: 'Unrecorded', note: 'Infantry in trenches west of the Wadi al-Batin, with armour in reserve.' },
  { id: 'iq-kuwait', name: 'III and IV Corps (Kuwait)', faction: 'iraq', commander: 'Lt. Gen. Salah Aboud Mahmoud', note: 'The defence of Kuwait behind minefields and trenches.' },
  { id: 'iq-guard', name: 'Republican Guard', faction: 'iraq', commander: 'Lt. Gen. Iyad Futayyih al-Rawi', note: 'Tawakalna, Medina and Hammurabi divisions, held back in southern Iraq.' },
];

const COMMANDERS: CommanderDef[] = [
  { name: 'Gen. H. Norman Schwarzkopf', title: 'Commander in chief, US Central Command', life: '1934-2012', bio: 'Commanded the coalition and planned the "left hook" west of Kuwait.', fate: 'Survived; accepted the ceasefire talks at Safwan on 3 March.' },
  { name: 'Saddam Hussein', title: 'President of Iraq', life: '1937-2006', bio: 'Ordered the invasion of Kuwait in August 1990 and ran the war from Baghdad.', fate: 'Survived and stayed in power until 2003.' },
  { name: 'Lt. Gen. Gary Luck', title: 'XVIII Airborne Corps', fate: 'Survived.' },
  { name: 'Lt. Gen. Frederick Franks', title: 'VII Corps', bio: 'Had lost a leg in Vietnam. Led the armoured thrust against the Republican Guard.', fate: 'Survived.' },
  { name: 'Lt. Gen. Walter Boomer', title: 'Marine Forces Central Command', fate: 'Survived.' },
  { name: 'Lt. Gen. Charles Horner', title: 'Coalition air commander', fate: 'Survived.' },
  { name: 'Maj. Gen. Rupert Smith', title: '1st (British) Armoured Division', fate: 'Survived.' },
  { name: 'Brig. Gen. Bernard Janvier', title: '6th Light Armoured Division', fate: 'Survived.' },
  { name: 'Lt. Gen. Prince Khalid bin Sultan', title: 'Joint Forces and Theater of Operations', fate: 'Survived.' },
  { name: 'Lt. Gen. Salah Aboud Mahmoud', title: 'III Corps', bio: 'Had ordered the raid on Khafji in January.', fate: 'Survived.' },
  { name: 'Lt. Gen. Iyad Futayyih al-Rawi', title: 'Republican Guard', fate: 'Survived.' },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'iraq', name: 'Iraq' }, { id: 'kuwait', name: 'Kuwait' }, { id: 'saudi', name: 'Saudi Arabia' },
    { id: 'gulf', name: 'Persian Gulf', water: true },
  ],
  provinces: [
    { name: 'As Salman', region: 'iraq', ...salman }, { name: 'Objective Cobra', region: 'iraq', ...cobra },
    { name: 'Al Busayyah', region: 'iraq', ...busayyah }, { name: 'Euphrates Valley', region: 'iraq', ...hwy8west },
    { name: 'Jalibah', region: 'iraq', ...jalibah }, { name: 'Objective Norfolk', region: 'iraq', ...norfolk },
    { name: 'Medina Ridge', region: 'iraq', ...ll(30.2, 46.75) }, { name: 'Rumaila', region: 'iraq', ...rumaila },
    { name: 'Basra', region: 'iraq', ...basra }, { name: 'Safwan', region: 'iraq', ...safwan },
    { name: 'Southern Desert', region: 'iraq', ...ll(29.55, 45.9) },
    { name: 'Wadi al-Batin', region: 'kuwait', ...ll(29.35, 46.95) }, { name: 'Jahra', region: 'kuwait', ...jahra },
    { name: 'Kuwait City', region: 'kuwait', ...kuwaitCity }, { name: 'Burgan', region: 'kuwait', ...burgan },
    { name: 'Al Jaber', region: 'kuwait', ...jaber }, { name: 'Sabriya', region: 'kuwait', ...ll(29.75, 47.6) },
    { name: 'Rafha Road', region: 'saudi', ...ll(29.0, 44.9) }, { name: 'Hafar al-Batin', region: 'saudi', ...ll(28.5, 45.95) },
    { name: 'Ruqi', region: 'saudi', ...ll(28.85, 46.6) }, { name: 'Khafji', region: 'saudi', ...ll(28.45, 48.35) },
    { name: 'Northern Gulf', region: 'gulf', ...ll(29.25, 48.6) },
  ],
  wiggle: 8,
};

export async function desertSabre(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('desertsabre');

  const regiments: RegimentDef[] = [
    // ------------------------------------------------ XVIII Airborne Corps, far west
    ...corps('French Daguet', 'france', 'fr-6', ll(29.3, 44.75), N, [['armour', 'amx30', 7500, 0, 0], ['infantry', 'coalition-infantry', 5000, 0, 12]],
      [[T(24, 4), ll(29.9, 44.75), T(24, 14)], [T(24, 14), salman, T(25, 12)]]),
    // The 101st flies to Forward Operating Base Cobra, then on to the Euphrates.
    ...corps('101st Airborne', 'usa', 'us-18', ll(29.1, 45.3), N, [['infantry', 'us-infantry', 12000, 0, 0], ['guns', 'm109', 2000, 0, 14]],
      [[T(24, 7), cobra, T(24, 14)], [T(25, 8), hwy8west, T(25, 20)], [T(27, 8), off(jalibah, -40, -20), T(27, 20)]]),
    ...corps('24th Infantry', 'usa', 'us-18', ll(29.15, 45.75), N, [['tanks', 'm1a1', 10000, 0, 0], ['Bradleys', 'bradley', 10000, 16, 6], ['guns', 'm109', 4000, 0, 16]],
      [[T(24, 15), ll(29.9, 45.8), T(25, 2)], [T(25, 4), ll(30.45, 46.0), T(25, 22)], [T(26, 6), hwy8west, T(26, 16)],
        [T(26, 18), jalibah, T(27, 8)], [T(27, 10), rumaila, T(28, 4)]]),

    // ------------------------------------------------ VII Corps
    ...corps('1st Armored', 'usa', 'us-7', ll(29.05, 46.1), N, [['tanks', 'm1a1', 9000, 0, 0], ['Bradleys', 'bradley', 6000, 14, 8], ['rocket launchers', 'mlrs', 1500, 0, 18]],
      [[T(24, 15), ll(29.65, 46.05), T(25, 6)], [T(25, 8), busayyah, T(26, 6)], [T(26, 8), ll(30.1, 46.5), T(26, 20)], [T(27, 8), medinaRidge, T(27, 16)]]),
    ...corps('3rd Armored', 'usa', 'us-7', ll(28.95, 46.35), N, [['tanks', 'm1a1', 9000, 0, 0], ['Bradleys', 'bradley', 6000, 14, 8], ['guns', 'm109', 2000, 0, 18]],
      [[T(24, 15), ll(29.55, 46.3), T(25, 8)], [T(25, 8), ll(29.95, 46.45), T(26, 10)], [T(26, 12), off(easting73, -6, 14), T(26, 22)], [T(27, 6), ll(29.95, 47.1), T(28, 2)]]),
    ...corps('2nd Cavalry', 'usa', 'us-7', ll(29.25, 46.4), N, [['tanks', 'm1a1', 3000, 0, 0], ['Bradleys', 'bradley', 2000, 10, 4]],
      [[T(24, 14), ll(29.6, 46.45), T(25, 12)], [T(25, 14), ll(29.85, 46.65), T(26, 14)], [T(26, 15), easting73, T(26, 18)]]),
    ...corps('1st Infantry (Big Red One)', 'usa', 'us-7', ll(28.85, 46.55), N, [['tanks', 'm1a1', 8000, 0, 0], ['Bradleys', 'bradley', 6000, 12, 6], ['guns', 'm109', 3000, 0, 16]],
      [[T(24, 15), ll(29.3, 46.65), T(25, 4)], [T(25, 12), ll(29.6, 46.65), T(26, 12)], [T(26, 14), norfolk, T(27, 2)], [T(27, 6), safwan, T(28, 6)]]),
    ...corps('1st British Armoured', 'uk', 'uk-1', ll(28.7, 46.45), N, [['Challengers', 'challenger', 12000, 0, 0], ['Warriors', 'warrior', 12000, 14, 8], ['guns', 'm109', 4000, 0, 18]],
      [[T(24, 16), ll(29.3, 46.75), T(25, 12)], [T(25, 15), ll(29.55, 47.0), T(26, 6)], [T(26, 8), ll(29.65, 47.3), T(27, 2)], [T(27, 4), ll(29.7, 47.65), T(28, 4)]]),

    // ------------------------------------------------ the Arab corps and the Marines, into Kuwait
    ...corps('Egyptian and Syrian', 'egypt', 'jfc-n', ll(28.75, 47.0), N, [['tanks', 'm60', 20000, 0, 0], ['infantry', 'coalition-infantry', 25000, 6, 14]],
      [[T(24, 16), ll(29.05, 47.05), T(25, 12)], [T(25, 14), ll(29.3, 47.3), T(26, 20)], [T(27, 6), ll(29.35, 47.7), T(27, 22)]]),
    ...corps('2nd Marine', 'usa', 'us-marcent', ll(28.55, 47.45), N, [['infantry', 'us-infantry', 16000, 0, 0], ['Tiger Brigade', 'm1a1', 4000, -14, -4]],
      [[T(24, 5), ll(28.95, 47.5), T(24, 16)], [T(25, 6), jahraSouth, T(26, 6)], [T(26, 8), ll(29.33, 47.55), T(26, 18)]]),
    ...corps('1st Marine', 'usa', 'us-marcent', ll(28.55, 47.75), N, [['infantry', 'us-infantry', 16000, 0, 0], ['tanks', 'm60', 3000, 0, 14]],
      [[T(24, 5), jaber, T(24, 18)], [T(25, 10), ll(29.1, 47.85), T(26, 4)], [T(26, 6), ll(29.22, 47.9), T(26, 20)]]),
    ...corps('Saudi and Gulf', 'saudi', 'jfc-e', ll(28.45, 48.2), N, [['armour', 'amx30', 7000, 0, 0], ['infantry', 'coalition-infantry', 13000, 0, 14]],
      [[T(24, 8), ll(28.9, 48.05), T(25, 12)], [T(25, 14), ll(29.1, 47.98), T(26, 20)], [T(27, 8), kuwaitCity, T(27, 18)]]),

    // ------------------------------------------------ air power
    flight('A-10 wing', 'usa', 'a10', 24, ll(28.4, 46.4), [[T(24, 6), ll(29.3, 46.5)], [T(25, 6), busayyah], [T(26, 8), easting73], [T(27, 8), medinaRidge], [T(27, 18), rumaila]]),
    flight('Strike jets', 'usa', 'f16', 24, ll(28.4, 47.5), [[T(24, 5), jaber], [T(25, 8), burgan], [T(25, 23), mutla], [T(26, 12), off(mutla, 0, -20)], [T(27, 6), safwan]]),
    flight('Apache battalions', 'usa', 'apache', 18, ll(28.9, 45.4), [[T(24, 8), cobra], [T(25, 14), hwy8west], [T(26, 10), jalibah], [T(27, 12), rumaila]]),

    // ------------------------------------------------ Iraq: the western screen
    iraqi('45th Infantry Division', 'iraqi-infantry', 6000, salman, S, 'iq-west', [surrender(T(24, 16), salman)]),
    iraqi('26th Infantry Division', 'iraqi-infantry', 7000, ll(29.3, 46.05), S, 'iq-west', [surrender(T(24, 5), ll(29.3, 46.05))]),
    iraqi('48th Infantry Division', 'iraqi-infantry', 7000, ll(29.2, 46.4), S, 'iq-west', [surrender(T(24, 5), ll(29.2, 46.4))]),
    iraqi('25th Infantry Division', 'iraqi-infantry', 7000, ll(29.15, 46.7), S, 'iq-west', [surrender(T(24, 5), ll(29.15, 46.7))]),
    iraqi('Al Busayyah garrison', 'iraqi-infantry', 4000, off(busayyah, 0, -4), S, 'iq-west', [surrender(T(25, 2), busayyah)]),
    iraqi('Iraqi VII Corps artillery', 'iraqi-gun', 4000, ll(29.45, 46.5), S, 'iq-west'),
    iraqi('12th Armoured Division', 't55', 9000, ll(29.75, 46.55), S, 'iq-west'),
    iraqi('52nd Armoured Division', 't55', 9000, ll(29.45, 46.85), S, 'iq-west', [surrender(T(24, 12), ll(29.45, 46.85))]),

    // ------------------------------------------------ Iraq: Kuwait
    iraqi('Border infantry (III Corps)', 'iraqi-infantry', 20000, ll(28.95, 47.55), S, 'iq-kuwait', [surrender(T(24, 8), ll(28.95, 47.55))]),
    iraqi('Coastal infantry', 'iraqi-infantry', 14000, ll(28.9, 48.0), S, 'iq-kuwait', [surrender(T(24, 15), ll(28.9, 48.0))]),
    iraqi('Western Kuwait infantry', 'iraqi-infantry', 14000, ll(28.98, 47.05), S, 'iq-kuwait', [surrender(T(24, 18), ll(28.98, 47.05))]),
    // The counterattack out of the burning Burgan oilfield on 25 February.
    iraqi('5th Mechanised Division', 'bmp', 6000, burgan, S, 'iq-kuwait', [{ at: T(25, 8), order: 'advance', target: '1st Marine infantry' }]),
    iraqi('III Corps artillery', 'iraqi-gun', 1500, ll(29.1, 47.7), S, 'iq-kuwait'),
    iraqi('3rd Armoured Division', 't72', 8000, ll(29.2, 47.45), S, 'iq-kuwait', [flee(T(25, 18), basra, 3)]),
    iraqi('Kuwait City garrison', 'iraqi-infantry', 25000, ll(29.3, 47.82), S, 'iq-kuwait', [flee(T(25, 0), basra, 5)]),
    iraqi('IV Corps reserve', 'iraqi-infantry', 20000, ll(29.55, 47.3), S, 'iq-kuwait', [surrender(T(25, 16), ll(29.55, 47.3))]),

    // ------------------------------------------------ Iraq: the Republican Guard and the rear
    iraqi('Tawakalna Division', 't72', 11000, off(easting73, 4, -4), Math.PI, 'iq-guard'),
    iraqi('Tawakalna infantry', 'bmp', 5000, off(norfolk, 6, -14), Math.PI, 'iq-guard'),
    iraqi('Medina Division', 't72', 12000, off(medinaRidge, 8, -8), Math.PI, 'iq-guard', [flee(T(27, 15), basra, 4)]),
    iraqi('Hammurabi Division', 't72', 12000, ll(30.15, 47.3), S, 'iq-guard', [flee(T(25, 20), basra, 3)]),
    // Stayed north of the ceasefire line: most of Hammurabi and other Guard units got away to Basra and crushed the uprisings.
    iraqi('Basra garrison', 'iraqi-infantry', 20000, basra, S, 'iq-guard'),
    iraqi('Euphrates line infantry', 'iraqi-infantry', 8000, off(jalibah, 0, -6), Math.PI, 'iq-guard', [surrender(T(26, 0), jalibah)]),
  ];

  // The defence line along the Saudi border.
  const trench = (lat0: number, lon0: number, lat1: number, lon1: number) => {
    const a = ll(lat0, lon0), b = ll(lat1, lon1);
    return [a.x, a.y, b.x, b.y];
  };

  return {
    id: 'desert-sabre',
    title: 'Operation Desert Sabre: the 100-hour ground war',
    date: '24-28 February 1991',
    description:
      'After five weeks of bombing, the coalition attacks on the ground. The Marines and Arab forces drive into Kuwait to fix the Iraqi army, ' +
      'while far to the west two American corps, with British and French divisions, swing through the empty desert of Iraq and turn east onto the Republican Guard.',
    notes: [
      'One circle stands for {men} with their vehicles. Aircraft and helicopter circles are flights, not single machines. One hour passes every 4 seconds.',
      'The map is drawn at 1:250 and the vehicles larger than true size. Weapon ranges are scaled to the map, keeping their order: Abrams and Challenger guns far outrange the T-72 and T-55.',
      'Poison gas was not used in this campaign, though coalition troops advanced in protective suits for fear of it.',
      'Iraqi losses shown here (killed, wounded and knocked-out crews together) are a game estimate and probably high.',
      'Iraqi strengths are very uncertain: many units were far under strength after the air campaign and desertion. Tens of thousands surrendered.',
      'The coalition lost 292 dead in the whole war, about half of them by enemy action, and several hundred wounded. One circle is 100 men, so the losses here can only be rough. Iraqi dead are estimated anywhere from several thousand to tens of thousands.',
      'The retreat from Kuwait City was caught on the Jahra road north of Mutla Ridge, the "Highway of Death".',
      'President Bush announced a ceasefire from 08:00 on 28 February. Much of the Republican Guard escaped to Basra.',
    ],
    terrain: {
      width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
      seaLevel: meta.seaLevel, maxSlope: 0.45, mapScale: meta.mapScale ?? 250,
      trenches: [
        trench(29.18, 45.9, 29.1, 46.55), trench(29.03, 46.6, 28.88, 47.3), trench(29.0, 47.35, 29.02, 47.75), trench(28.95, 47.85, 28.93, 48.15),
      ],
    },
    factions: [
      { id: 'usa', name: 'United States', color: '#3f6fb5', flag: 'usa', side: 0 },
      { id: 'uk', name: 'United Kingdom', color: '#b8333a', flag: 'uk', side: 0 },
      { id: 'france', name: 'France', color: '#3aa0c8', flag: 'france', side: 0 },
      { id: 'egypt', name: 'Egypt and Syria', color: '#c9a227', flag: 'egypt', side: 0 },
      { id: 'saudi', name: 'Saudi Arabia and Gulf states', color: '#2f7a3d', flag: 'saudi', side: 0 },
      { id: 'iraq', name: 'Iraq', color: '#3a3a32', flag: 'iraq', side: 1 },
    ],
    regiments,
    rangeFactor: 0.01,
    damageFactor: 0.5,
    spriteScale: 0.65,
    events: [
      { at: T(24, 4), text: '24 February 1991, 04:00. The ground war begins: the Marines and Arab forces breach the minefields into Kuwait.', sound: 'horn' },
      { at: T(24, 7), text: 'In the west the French advance on As Salman and the 101st Airborne flies 100 km into Iraq to set up Forward Operating Base Cobra.' },
      { at: T(24, 15), text: 'Ahead of schedule, VII Corps and the 24th Infantry attack through the desert west of Kuwait.', sound: 'trumpet' },
      { at: T(25, 8), text: '25 February. Iraqi armour counterattacks the Marines out of the smoke of the burning Burgan oilfield, and is destroyed.', sound: 'cry' },
      { at: T(26, 0), text: '26 February. Saddam Hussein orders the army out of Kuwait. The columns on the road to Basra are attacked from the air.' },
      { at: T(26, 16), text: '26 February, afternoon. In a sandstorm the 2nd Cavalry runs into the Tawakalna Division: the Battle of 73 Easting.', sound: 'cry' },
      { at: T(27, 12), text: '27 February. The 1st Armored Division destroys a brigade of the Medina Division at Medina Ridge.', sound: 'cry' },
      { at: T(27, 16), text: 'Coalition troops enter Kuwait City.', sound: 'trumpet' },
      { at: T(28, 8), text: '28 February, 08:00. Ceasefire.', sound: 'horn' },
    ],
    sideNames: ['Coalition', 'Iraq'],
    ambience: 'wind',
    timeLimit: { seconds: T(28, 8), winner: 0, enemyBelow: 0.5, text: 'The ceasefire of 28 February: Kuwait is liberated after 100 hours of ground war.' },
    camera: { x: meta.width * 0.55, y: meta.height * 0.55, zoom: 0.85 },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'Coalition (US Central Command)', commander: 'Gen. H. Norman Schwarzkopf' },
      { side: 1, name: 'Iraqi army in the Kuwait theatre', commander: 'Saddam Hussein' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS,
  };
}
