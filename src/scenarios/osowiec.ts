import type { CommanderDef, DivisionDef, FactionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario, WorkDef } from '../sim/types';
import { loadHeightmap, type HeightmapMeta } from './terrainData';

/*
 * The defence of Osowiec fortress, 6 August 1915 (24 July in the Julian calendar Russia used): the "Attack of the
 * Dead Men". Terrain: Copernicus 30 m DEM, 8 m cells, about 8 x 5.5 km; the Biebrza (Bobr) is carved into it by
 * tools/build_terrain.py. x runs east, y south. The Germans come from the west; the Russian field position
 * (the Sosnenskaya position, Bialogrondy to Sosnia) lies about 2 km in front of the forts.
 * About seven hours (4:00 to 11:00) are compressed into eight minutes. Positions are approximate.
 */

const PER = 5;
const E = 0; // Germans face east
const W = Math.PI; // Russians face west
const g = (x: number, y: number) => ({ x, y });

/** An infantry unit in open order, two to four ranks deep. */
function co(name: string, faction: string, unitType: string, men: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  const count = Math.max(6, Math.round(men / PER));
  return { name, faction, unitType, count, x, y, facing, width: Math.ceil(count / 3), spacing: 4, order: 'defend', menPerUnit: PER, ...extra };
}

/** Guns or machine guns, one circle each. */
function guns(name: string, faction: string, unitType: string, n: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  const mg = unitType.endsWith('-mg') || unitType.endsWith('maxim');
  return { name, faction, unitType, count: n, x, y, facing, width: n, spacing: mg ? 40 : 16, order: 'defend', menPerUnit: mg ? 5 : 8, ...extra };
}

/** A line of obstacles (trench or wire) along points, built in sections with gaps. */
function sections(points: number[][], dx: number, part: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    for (let t = 0; t < 1; t += 0.25) {
      const a = t + 0.02, b = t + 0.02 + part;
      out.push([x1 + dx + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + dx + (x2 - x1) * b, y1 + (y2 - y1) * b]);
    }
  }
  return out;
}

/** An earth-and-concrete fort: a ring of walls open at the rear (east). */
function fort(x: number, y: number, r: number): WorkDef[] {
  const out: WorkDef[] = [];
  for (let i = 1; i < 9; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.05, b = ((i + 1) / 10) * Math.PI * 2 - 0.05;
    out.push({ kind: 'wall', x1: x + Math.cos(a) * r, y1: y + Math.sin(a) * r, x2: x + Math.cos(b) * r, y2: y + Math.sin(b) * r });
  }
  return out;
}

// The Sosnenskaya position and the second line behind it, north to south.
const FRONT = [[3050, 1200], [2900, 2000], [2850, 2500], [2750, 3300], [2650, 4200]];
const SECOND = [[3900, 1600], [3750, 2500], [3650, 3400], [3550, 4100]];

const TRENCHES = [...sections(FRONT, 0, 0.2), ...sections(SECOND, 0, 0.18)];
// Russian wire in front of both lines, and the Germans' own wire in front of their start line.
const WIRE = [...sections(FRONT, -60, 0.17), ...sections(SECOND, -60, 0.17), ...sections([[1650, 1000], [1600, 2500], [1650, 4400]], 0, 0.15)];

const FACTIONS: FactionDef[] = [
  { id: 'russia', name: 'Russian Empire', color: '#5f7a3a', flag: 'russia', side: 0 },
  { id: 'germany', name: 'German Empire', color: '#7b8490', flag: 'german-empire', side: 1 },
];

const COMMANDERS: CommanderDef[] = [
  { name: 'General Nikolai Brzhozovsky', title: 'Commandant of Osowiec fortress', life: 'born 1857',
    bio: 'He commanded the fortress through its six-month defence. On 6 August he turned the fortress guns on the lost trenches and ordered every man available into a bayonet counterattack.',
    fate: 'Led the orderly evacuation of the fortress later in August 1915, when the front collapsed elsewhere.' },
  { name: 'Sub-Lieutenant Vladimir Kotlinsky', title: '13th Company, 226th Zemlyansky Regiment', life: '1894-1915',
    bio: 'A topographer by training. He led what was left of the 13th Company against the 18th Landwehr Regiment along the railway.',
    fate: 'Mortally wounded in the counterattack; he died that evening.' },
  { name: 'Sub-Lieutenant Vladislav Strzeminski', title: '2nd Osowiec Fortress Sapper Company', life: '1893-1952',
    bio: 'He took over the counterattack when Kotlinsky fell and retook two sections of the Sosnia position, although gassed.',
    fate: 'Later lost a leg and an arm in the war and became one of the leading painters of the Polish avant-garde.' },
  { name: 'General Rudolf von Freudenberg', title: 'Commander of the 11th Landwehr Division',
    bio: 'His division made the attack on the Sosnenskaya position behind the gas cloud.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'ru-hq', name: 'Fortress command and artillery', faction: 'russia', commander: 'General Nikolai Brzhozovsky' },
  { id: 'ru-front', name: 'Sosnenskaya position', faction: 'russia', commander: '', commanderTitle: 'Name not recorded',
    note: 'Companies of the 226th Zemlyansky and 444th Dmitrovsky regiments and militia, without real gas protection.' },
  { id: 'ru-counter', name: '226th Zemlyansky counterattack', faction: 'russia', commander: 'Sub-Lieutenant Vladimir Kotlinsky' },
  { id: 'ru-reserve', name: 'Reserves from the fortress', faction: 'russia', note: 'Companies of the 225th Livensky and 444th Dmitrovsky regiments.' },
  { id: 'de-11', name: '11th Landwehr Division', faction: 'germany', commander: 'General Rudolf von Freudenberg',
    note: 'Regimental commanders are not recorded in the sources used.' },
  { id: 'de-art', name: 'Artillery and gas', faction: 'germany', note: '30 gas-cylinder batteries, field guns and heavy howitzers.' },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'front', name: 'Sosnenskaya Position' },
    { id: 'fortress', name: 'Osowiec Fortress' },
    { id: 'west', name: 'German Lines' },
  ],
  provinces: [
    { name: 'Bialogrondy', region: 'front', x: 2900, y: 1000 },
    { name: "Leonov's Manor", region: 'front', x: 2700, y: 2500 },
    { name: 'Sosnia', region: 'front', x: 2500, y: 4200 },
    { name: 'Zarechny Fort', region: 'fortress', x: 4600, y: 2600 },
    { name: 'Rudsky Bridge', region: 'fortress', x: 5000, y: 3100 },
    { name: 'Central Fort', region: 'fortress', x: 6100, y: 3600 },
    { name: 'Northern Marshes', region: 'fortress', x: 6500, y: 700 },
    { name: 'Grajewo Railway', region: 'west', x: 900, y: 1300 },
    { name: 'Western Woods', region: 'west', x: 900, y: 3800 },
  ],
};

const END = 480;
const PANIC = 278; // the counterattack closes and the German infantry break

/** The German infantry advance behind the cloud, then flee in panic when the "dead men" come at them. */
function assault(at: number, first: { x: number; y: number }, panicAt: number): OrderChange[] {
  return [
    { at, order: 'advance', waypoint: first },
    { at: panicAt, order: 'withdraw', leave: true, waypoint: g(150, first.y), panic: true },
  ];
}

export function buildOsowiec(meta: HeightmapMeta, elevation: Float32Array): Scenario {
  const regiments: RegimentDef[] = [
    // ------------------------------------------------ Russia: in the field position at 4:00
    co('Militia company', 'russia', 'russian-militia', 400, 3060, 1500, W, { division: 'ru-front' }),
    co('9th Company, 226th', 'russia', 'russian-infantry', 150, 2930, 2150, W, { division: 'ru-front' }),
    co('10th Company, 226th', 'russia', 'russian-infantry', 150, 2890, 2550, W, { division: 'ru-front' }),
    co('11th Company, 226th', 'russia', 'russian-infantry', 150, 2700, 3900, W, { division: 'ru-front' }),
    co('12th Company, 226th', 'russia', 'russian-infantry', 150, 2800, 3100, W, { division: 'ru-front' }),
    co('5th Company, 444th', 'russia', 'russian-infantry', 200, 2660, 4300, W, { division: 'ru-front' }),
    co('7th Company, 444th', 'russia', 'russian-infantry', 200, 3650, 3900, W, { division: 'ru-front' }),
    guns('Forward machine guns', 'russia', 'russian-maxim', 8, 2870, 2750, W, { division: 'ru-front' }),

    // ------------------------------------------------ Russia: the counterattack
    co('13th Company, 226th', 'russia', 'russian-gassed', 120, 4300, 2750, W, { division: 'ru-counter',
      commander: 'Sub-Lieutenant Vladimir Kotlinsky', commanderFalls: true, commanderFallsAt: 335,
      orders: [{ at: 150, order: 'charge', target: '18th Landwehr, I Battalion' }, { at: 350, order: 'advance', waypoint: g(2900, 2400) }] }),
    co('8th Company, 226th', 'russia', 'russian-gassed', 120, 4200, 3400, W, { division: 'ru-counter',
      orders: [{ at: 165, order: 'charge', target: '76th Landwehr, I Battalion' }, { at: 350, order: 'advance', waypoint: g(2750, 3400) }] }),
    co('14th Company, 226th', 'russia', 'russian-gassed', 200, 4850, 3080, W, { division: 'ru-counter',
      orders: [{ at: 150, order: 'charge', target: '18th Landwehr, II Battalion' }, { at: 355, order: 'advance', waypoint: g(2850, 2900) }] }),
    co('2nd Fortress Sapper Company', 'russia', 'russian-gassed', 180, 4400, 2300, W, { division: 'ru-counter',
      commander: 'Sub-Lieutenant Vladislav Strzeminski',
      orders: [{ at: 158, order: 'charge', target: '18th Landwehr, III Battalion' }, { at: 350, order: 'advance', waypoint: g(3000, 1900) }] }),
    co('225th Livensky companies', 'russia', 'russian-infantry', 600, 4700, 2000, W, { division: 'ru-reserve',
      orders: [{ at: 185, order: 'advance', target: '5th Landwehr Regiment' }] }),
    co('444th Dmitrovsky, 2nd Battalion', 'russia', 'russian-infantry', 700, 5300, 3300, W, { division: 'ru-reserve',
      orders: [{ at: 175, order: 'advance', target: '76th Landwehr, II Battalion' }] }),
    co('444th Dmitrovsky, 3rd Battalion', 'russia', 'russian-infantry', 700, 5500, 3900, W, { division: 'ru-reserve',
      orders: [{ at: 190, order: 'advance', target: '76th Landwehr, II Battalion' }] }),
    guns('Zarechny Fort machine guns', 'russia', 'russian-maxim', 6, 4550, 2650, W, { division: 'ru-reserve' }),
    guns('Zarechny Fort battery', 'russia', 'russian-gun', 8, 4650, 2560, W, { division: 'ru-hq', order: 'shoot', delay: 120 }),
    guns('Central Fort battery', 'russia', 'russian-gun', 12, 6100, 3600, W, { division: 'ru-hq', order: 'shoot', delay: 150 }),

    // ------------------------------------------------ Germany: 11th Landwehr Division, masked, behind the gas
    co('18th Landwehr, I Battalion', 'germany', 'german-infantry', 1000, 1850, 2400, E, { division: 'de-11',
      orders: assault(45, g(3150, 2500), PANIC) }),
    co('18th Landwehr, II Battalion', 'germany', 'german-infantry', 1000, 1800, 2900, E, { division: 'de-11',
      orders: assault(50, g(3100, 2900), PANIC + 5) }),
    co('18th Landwehr, III Battalion', 'germany', 'german-infantry', 1000, 1800, 1950, E, { division: 'de-11',
      orders: assault(55, g(3150, 2000), PANIC + 8) }),
    co('76th Landwehr, I Battalion', 'germany', 'german-infantry', 1000, 1750, 3600, E, { division: 'de-11',
      orders: assault(50, g(3000, 3500), PANIC + 6) }),
    co('76th Landwehr, II Battalion', 'germany', 'german-infantry', 1000, 1750, 4200, E, { division: 'de-11',
      orders: assault(55, g(3000, 4100), PANIC + 40) }),
    co('5th Landwehr Regiment', 'germany', 'german-infantry', 1000, 1900, 1300, E, { division: 'de-11',
      orders: assault(60, g(3200, 1500), PANIC + 45) }),
    co('75th Landwehr (reserve)', 'germany', 'german-infantry', 1000, 1100, 2700, E, { division: 'de-11',
      orders: [{ at: 120, order: 'defend', waypoint: g(2100, 2700) }, { at: PANIC + 50, order: 'withdraw', leave: true, waypoint: g(150, 2700) }] }),
    guns('Machine gun companies', 'germany', 'german-mg', 18, 1950, 2750, E, { division: 'de-11',
      orders: [{ at: 90, order: 'defend', waypoint: g(2550, 2750) }, { at: PANIC + 20, order: 'withdraw', leave: true, waypoint: g(150, 2750) }] }),
    guns('Field guns', 'germany', 'german-howitzer', 14, 800, 2200, E, { division: 'de-art', order: 'shoot' }),
    guns('Heavy howitzers', 'germany', 'german-howitzer', 16, 500, 3200, E, { division: 'de-art', order: 'shoot' }),
  ];

  return {
    id: 'osowiec',
    title: 'Osowiec: the Attack of the Dead Men',
    date: '6 August 1915',
    description:
      'For half a year the fortress of Osowiec has held against the German army. At four in the morning the Germans open their gas cylinders and a wall of chlorine ' +
      'rolls over the field position in front of the forts. The defenders have no real masks. The 11th Landwehr Division follows the cloud to occupy the empty trenches. ' +
      'Then the survivors, coughing blood, rags over their faces, come out to meet it with the bayonet.',
    notes: [
      'One circle stands for {men} (one gun for each artillery or machine gun circle). Seven hours are compressed into eight minutes and marches are sped up six times.',
      'German strength is usually given as about 7,000 infantry in 14 battalions with 30 gas batteries; some Russian studies say far fewer men were actually engaged (a few patrols of the 75th and 76th Landwehr) and German records list about 200 casualties.',
      'The "60 dead men against 7,000" of popular retellings is legend. The 13th Company (sometimes given as 60 to 100 men) led the best known charge, but the 8th and 14th Companies, fortress sappers and several thousand reserves also counterattacked, with the fortress artillery.',
      'The blood, the lung tissue and the name "Attack of the Dead Men" come from later writing (the phrase goes back to S. Khmelkov, 1939). That the Germans trampled each other on their own wire is told in popular accounts and is not confirmed.',
      'Company positions, the exact shape of the lines and forts and the course of the river are approximate. The division is often misnamed: the 18th Landwehr Regiment belonged to the 11th Landwehr Division.',
      'The fortress did not fall that day. The Russians evacuated it later in August as the whole front withdrew.',
    ],
    terrain: {
      width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
      seaLevel: meta.seaLevel, maxSlope: 0.7, trenches: TRENCHES, wire: WIRE,
      works: [...fort(6100, 3600, 230), ...fort(4600, 2650, 170)],
    },
    factions: FACTIONS,
    regiments,
    // Chlorine and bromine on a light westerly wind.
    gas: { at: 8, x1: 1650, y1: 700, x2: 1650, y2: 4800, wx: 24, wy: 0, depth: 900, reach: 3900, damage: 3 },
    speedFactor: 6,
    damageFactor: 0.45,
    events: [
      { at: 0, text: '6 August 1915, 4:00 in the morning. German guns open on Osowiec, and the wind is from the west.', sound: 'horn' },
      { at: 8, text: 'The gas cylinders are opened. A yellow-green wall of chlorine rolls towards the Russian lines.' },
      { at: 60, text: 'The cloud swallows the Sosnenskaya position. The defenders have only wet rags.', sound: 'cry' },
      { at: 75, text: 'The 11th Landwehr Division advances behind the gas, expecting empty trenches.', sound: 'horn' },
      { at: 120, text: 'Fortress commandant Brzhozovsky orders the guns onto the lost trenches and every man available to counterattack.' },
      { at: 150, text: 'What is left of the 13th Company of the 226th Zemlyansky Regiment rises to meet the Germans, coughing blood. Sub-Lieutenant Kotlinsky leads.', sound: 'cry', kind: 'source' },
      { at: PANIC, text: 'The German attack breaks. The popular story says that the infantry fled in terror at the sight of the "dead men", back over their own wire.', sound: 'cry', kind: 'legend' },
      { at: 335, text: 'Kotlinsky is mortally wounded. Sub-Lieutenant Strzeminski takes command.' },
      { at: 430, text: 'The Sosnenskaya position is retaken.', sound: 'trumpet' },
    ],
    sideNames: ['Russians', 'Germans'],
    ambience: 'wind',
    timeLimit: { seconds: END, winner: 0, text: '11:00. The assault has failed. Osowiec is still Russian.' },
    camera: { x: 3200, y: 2700, zoom: 0.24 },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'Garrison of Osowiec', commander: 'General Nikolai Brzhozovsky' },
      { side: 1, name: '11th Landwehr Division', commander: 'General Rudolf von Freudenberg' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS,
  };
}

export async function osowiec(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('osowiec');
  return buildOsowiec(meta, elevation);
}
