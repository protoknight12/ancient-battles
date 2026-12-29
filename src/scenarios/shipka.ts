import type { CommanderDef, DivisionDef, FactionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap } from './terrainData';

/*
 * Defence of the Shipka Pass, 21-26 August 1877 (Gregorian; 9-14 August in the Julian calendar Russia used then),
 * the second of the four battles of Shipka in the Russo-Turkish War.
 * Terrain: Copernicus 30 m DEM, 8 m cells, about 9.8 x 12.2 km (42.69-42.80 N, 25.265-25.385 E). x runs east, y south.
 * The Gabrovo road comes in from the north (top edge), climbs to the saddle of the pass at about (4400, 4800) and
 * drops south past Mount St Nicholas (1,326 m, today Stoletov Peak, at (4656, 5764)) to the village of Shipka at the
 * foot of the mountains, at about (4230, 9200), where the Ottoman army camped.
 *
 * The six days are compressed into about eleven and a half minutes (115 s a day, marches sped up ten times).
 * One circle stands for 10 men, one gun circle for one gun. Positions of the batteries and of each battalion are
 * approximate: the sources agree on the shape of the fight, not on every hill.
 */

const PER = 10;
const GUN = 20; // gunners and drivers per gun, for the HUD
const FS = Math.PI / 2; // facing south, towards the Ottomans
const FN = -Math.PI / 2; // facing north, towards the pass

// Day boundaries in battle seconds: 21 Aug starts at 0, one day is 115 s.
const DAY = 115, D2 = DAY, D3 = DAY * 2, D4 = DAY * 3, D5 = DAY * 4, D6 = DAY * 5, END = DAY * 6 + 20;

/** A battalion-sized block, two ranks, open order. */
function bn(name: string, faction: string, unitType: string, men: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  const count = Math.max(8, Math.round(men / PER));
  return {
    name, faction, unitType, count, x, y, facing, width: Math.ceil(count / 3), spacing: 4.5,
    order: 'defend', menPerUnit: PER, formation: 'line', ...extra,
  };
}

/** A battery of field guns, one circle per gun. */
function battery(name: string, faction: string, unitType: string, guns: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  return { name, faction, unitType, count: guns, x, y, facing, width: guns, spacing: 14, order: 'defend', menPerUnit: GUN, ...extra };
}

const g = (x: number, y: number) => ({ x, y });

/** An Ottoman attack wave: advance on a target, close with the bayonet, then fall back (or dig in) at the hold point. */
function wave(target: string, start: number, charge: number, end: number, hold: { x: number; y: number }): OrderChange[] {
  return [{ at: start, order: 'advance', target }, { at: charge, order: 'charge', target }, { at: end, order: 'defend', waypoint: hold }];
}

const FACTIONS: FactionDef[] = [
  { id: 'russia', name: 'Russian Empire', color: '#3b6fb0', flag: 'russia-1877', side: 0 },
  { id: 'opalchentsi', name: 'Bulgarian Volunteers (Opalchentsi)', color: '#2f7a3d', flag: 'samara', side: 0 },
  { id: 'ottoman', name: 'Ottoman Empire', color: '#b3262c', flag: 'ottoman', side: 1 },
];

/** Russian and Bulgarian trenches and batteries on the crest, and the Ottoman approach trenches below St Nicholas. */
const TRENCHES: number[][] = [
  // Mount St Nicholas: the Steel, Big and Little batteries and the infantry trenches round them.
  [4480, 5700, 4640, 5675], [4640, 5675, 4800, 5690], [4520, 5840, 4660, 5860], [4660, 5860, 4800, 5840],
  [4800, 5690, 4900, 5660], [4900, 5660, 5000, 5620],
  // The Central and Round batteries on the saddle's southern shoulder.
  [4250, 5340, 4400, 5290], [4400, 5290, 4500, 5260], [4220, 5200, 4340, 5170],
  // The Ottomans dug in about 100 m from the St Nicholas trenches after the first assault, and again on the western heights.
  [4540, 5960, 4660, 5990], [4680, 5990, 4800, 5960], [3240, 5480, 3340, 5430], [3340, 5430, 3460, 5390],
];

export const COMMANDERS_1877: CommanderDef[] = [
  { name: 'Lt Gen Fyodor Radetzky', title: 'Commander of the Southern Detachment', life: '1820-1890',
    bio: 'Fyodor Fyodorovich Radetzky, a veteran general of the Crimean War, held the Balkan passes with the 14th Division and the Bulgarian volunteers. He brought up the 4th Rifle Brigade on 23 August and personally led its counterattack on the Central Hill.',
    fate: 'Survived; later commander of the Russian forces at the Shipka-Sheynovo victory in January 1878.' },
  { name: 'Maj Gen Nikolai Stoletov', title: 'Commander of the Bulgarian Volunteer Corps', life: '1834-1912',
    bio: 'A Russian general with Central Asian campaigns behind him, Stoletov commanded the Bulgarian volunteer corps (the opalchentsi), formed in 1877. His volunteers helped take the pass from the Ottomans on 19 July, and held Mount St Nicholas, where the Samara flag flew.',
    fate: 'Survived; the peak of St Nicholas is called Stoletov Peak today.' },
  { name: 'Maj Gen Valerian Derozhinsky', title: 'Commander of the Orel and Bryansk regiments and the batteries',
    bio: 'Derozhinsky (spelled Dzerzhinsky in some Western books) directed the defence of the pass on the first days, with the Orel and Bryansk regiments and the artillery. Sources differ on exactly who held overall command on each day.',
    fate: 'Mortally wounded on 25 August during the attack on Wooded Hill and Bald Mountain; he died the same day.' },
  { name: 'Maj Gen Mikhail Dragomirov', title: 'Commander of the 14th Infantry Division', life: '1830-1905',
    bio: 'A famous military teacher and a staff officer of the Russian army, Dragomirov crossed the Danube with the 14th Division and brought it to the pass by forced march, arriving in the night of 23 to 24 August.',
    fate: 'Wounded in the leg on 24 August; he recovered and later commanded the Kiev Military District.' },
  { name: 'Süleyman Hüsnü Pasha', title: 'Commander of the Ottoman army attacking the pass', life: '1838-1892',
    bio: 'Süleyman, an Ottoman general trained at the military academy, was moved with his army from Montenegro by sea and rail to the Balkan front in the summer of 1877. His army grew to about 25,000-30,000 men during the battle.',
    fate: 'The attack failed and he withdrew to the plain; after the war he was court-martialled for the defeat at Plovdiv, and later pardoned.' },
  { name: 'Hulusi Pasha', title: 'Ottoman divisional commander',
    bio: 'A commander who knew the mountains well. He advised concentrating the attack against the western side of the position, the Russian right, where the Ottomans got closest to the road.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'ru-hq', name: 'Southern Detachment', faction: 'russia', commander: 'Lt Gen Fyodor Radetzky',
    note: 'Radetzky came up on the afternoon of 23 August with the 4th Rifle (Iron) Brigade.' },
  { id: 'ru-reg', name: 'Orel and Bryansk regiments, Cossacks and batteries', faction: 'russia', commander: 'Maj Gen Valerian Derozhinsky',
    note: 'The 36th Orel Regiment held the pass from the start; the 35th Bryansk Regiment arrived on the first day. 29 guns in five batteries.' },
  { id: 'ru-rifles', name: '4th Rifle Brigade', faction: 'russia', note: 'Four rifle battalions that earned the name "Iron Brigade". The first 200 or so arrived riding double on Cossack horses. Commander not recorded in the sources used here.' },
  { id: 'ru-14', name: '14th Infantry Division', faction: 'russia', commander: 'Maj Gen Mikhail Dragomirov',
    note: 'The Volyn, Minsk, Podolsk and Zhitomir regiments, brought by forced march from Gabrovo in the night of 23 to 24 August, with 10 more guns.' },
  { id: 'bg-vol', name: 'Bulgarian Volunteer Corps', faction: 'opalchentsi', commander: 'Maj Gen Nikolai Stoletov',
    note: 'Five druzhinas (battalions) of Bulgarian volunteers, with the Samara flag on Mount St Nicholas.' },
  { id: 'ot-south', name: 'Southern column (Shipka road)', faction: 'ottoman', note: 'The main attack, from the road and the slopes below Mount St Nicholas.' },
  { id: 'ot-west', name: 'Western column', faction: 'ottoman', commander: 'Hulusi Pasha', note: 'Sent round the Russian right to Bald Mountain, Wooded Hill and the Central Hill.' },
  { id: 'ot-east', name: 'Eastern column', faction: 'ottoman', note: 'Sent round the Russian left, by the heights of Maly Bedek.' },
  { id: 'ot-reserve', name: 'Reserves and artillery', faction: 'ottoman', note: 'Arrived on 22 and 23 August; the army grew from about 12,000 to about 26,000 men.' },
  { id: 'ot-irreg', name: 'Circassian irregulars', faction: 'ottoman', note: 'Covered the Gabrovo road behind the pass.' },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'pass', name: 'Shipka Pass' },
    { id: 'north', name: 'Gabrovo Road' },
    { id: 'south', name: 'Shipka Slopes' },
    { id: 'ridge', name: 'Balkan Ridge' },
  ],
  provinces: [
    { name: 'The Saddle', region: 'pass', x: 4400, y: 4800 },
    { name: 'Mount St Nicholas', region: 'pass', x: 4656, y: 5764 },
    { name: 'Eagle\'s Nest', region: 'pass', x: 4950, y: 5640 },
    { name: 'Central Hill', region: 'pass', x: 4350, y: 5350 },
    { name: 'Gabrovo Road', region: 'north', x: 4250, y: 2200 },
    { name: 'Northern Forest', region: 'north', x: 2400, y: 2400 },
    { name: 'Eastern Forest', region: 'north', x: 7200, y: 2700 },
    { name: 'Upper Valley', region: 'north', x: 4700, y: 800 },
    { name: 'Bald Mountain', region: 'ridge', x: 3300, y: 5500 },
    { name: 'Wooded Hill', region: 'ridge', x: 3850, y: 5250 },
    { name: 'Maly Bedek', region: 'ridge', x: 5800, y: 5500 },
    { name: 'Eastern Ridge', region: 'ridge', x: 7800, y: 6300 },
    { name: 'Western Ridge', region: 'ridge', x: 1500, y: 5800 },
    { name: 'Shipka Road', region: 'south', x: 4600, y: 7500 },
    { name: 'Ottoman Batteries', region: 'south', x: 5300, y: 6700 },
    { name: 'Shipka Village', region: 'south', x: 4230, y: 9200 },
    { name: 'South-western Slopes', region: 'south', x: 2400, y: 8000 },
    { name: 'South-eastern Slopes', region: 'south', x: 7000, y: 8600 },
  ],
};

function make(): (meta: { width: number; height: number; cols: number; rows: number; seaLevel: number }, elevation: Float32Array) => Scenario {
  return (meta, elevation) => {
    const regiments: RegimentDef[] = [
      // ------------------------------------------------ Russians and Bulgarians in the pass on 21 August (about 5,500 men, 29 guns)
      bn('Opalchentsi, Mount St Nicholas', 'opalchentsi', 'opalchenets', 600, 4650, 5850, FS, { division: 'bg-vol', commander: 'Maj Gen Nikolai Stoletov' }),
      bn('Opalchentsi, St Nicholas trenches', 'opalchentsi', 'opalchenets', 560, 4590, 5685, FS, { division: 'bg-vol' }),
      bn('Opalchentsi, Eagle\'s Nest', 'opalchentsi', 'opalchenets', 560, 4920, 5655, FS, { division: 'bg-vol' }),
      bn('Opalchentsi, Central Hill', 'opalchentsi', 'opalchenets', 540, 4330, 5320, FS, { division: 'bg-vol' }),
      bn('Opalchentsi, reserve', 'opalchentsi', 'opalchenets', 540, 4400, 5120, FS, { division: 'bg-vol', reserve: true }),
      bn('Orel Regiment, 1st and 2nd battalions', 'russia', 'imperial-infantry', 1250, 4740, 5683, FS, { division: 'ru-reg', commander: 'Maj Gen Valerian Derozhinsky' }),
      bn('Orel Regiment, 3rd and 4th battalions', 'russia', 'imperial-infantry', 1100, 4400, 5275, FS, { division: 'ru-reg' }),
      { name: 'Cossack companies', faction: 'russia', unitType: 'cossack', count: 45, x: 4350, y: 4400, facing: FS, width: 15, spacing: 3,
        order: 'defend', menPerUnit: 10, division: 'ru-reg' },
      battery('Steel Battery', 'russia', 'imperial-gun', 6, 4640, 5764, FS, { division: 'ru-reg' }),
      battery('Big Battery', 'russia', 'imperial-gun', 6, 4790, 5720, FS, { division: 'ru-reg' }),
      battery('Little Battery', 'russia', 'imperial-gun', 5, 4540, 5700, FS, { division: 'ru-reg' }),
      battery('Central Battery', 'russia', 'imperial-gun', 6, 4380, 5320, FS, { division: 'ru-reg' }),
      battery('Round Battery', 'russia', 'imperial-gun', 6, 4300, 5190, FS, { division: 'ru-reg' }),

      // ------------------------------------------------ Russian reinforcements, from Gabrovo along the road in the north
      bn('Bryansk Regiment', 'russia', 'imperial-infantry', 1700, 4300, 2400, FS, { division: 'ru-reg', arrive: 55, order: 'defend', waypoint: g(4720, 5690) }),
      bn('4th Rifle Brigade', 'russia', 'imperial-infantry', 2800, 4300, 2400, FS, { division: 'ru-rifles', arrive: D3 + 5, order: 'defend', waypoint: g(4400, 5200),
        orders: [...wave('Western column, 1st group', D3 + 78, D3 + 84, D3 + 112, g(4330, 5300))] }),
      bn('Volyn Regiment', 'russia', 'imperial-infantry', 1000, 4300, 2400, FS, { division: 'ru-14', arrive: D4 - 28, order: 'defend', waypoint: g(4300, 5200),
        orders: [...wave('Western column, 1st group', D4 + 60, D4 + 85, D4 + 115, g(4300, 5250))] }),
      bn('Minsk Regiment', 'russia', 'imperial-infantry', 1000, 4300, 2400, FS, { division: 'ru-14', arrive: D4 - 24, order: 'defend', waypoint: g(4850, 5600),
        orders: [...wave('Southern column, 2nd group', D4 + 20, D4 + 45, D4 + 80, g(4800, 5800)), { at: D4 + 90, order: 'defend', waypoint: g(4250, 5300) },
          // Wooded Hill, taken and given up again.
          ...wave('Western column, 2nd group', D5 + 5, D5 + 25, D5 + 60, g(3900, 5280)), { at: D5 + 85, order: 'withdraw', waypoint: g(4300, 5330) }] }),
      bn('Podolsk Regiment', 'russia', 'imperial-infantry', 1000, 4300, 2400, FS, { division: 'ru-14', arrive: D4 - 20, order: 'defend', waypoint: g(4600, 5640),
        orders: [...wave('Southern column, 1st group', D4 + 20, D4 + 45, D4 + 80, g(4650, 5850))] }),
      bn('Zhitomir Regiment', 'russia', 'imperial-infantry', 1000, 4300, 2400, FS, { division: 'ru-14', arrive: D4 - 16, order: 'defend', waypoint: g(4400, 5400),
        orders: [...wave('Western column, 2nd group', D4 + 70, D4 + 95, D4 + 125, g(4400, 5350))] }),
      battery('14th Division artillery', 'russia', 'imperial-gun', 10, 4300, 2300, FS, { division: 'ru-14', arrive: D4 - 14, waypoint: g(4560, 5120) }),

      // ------------------------------------------------ Ottoman army on 21 August (about 12,000 men), south of the mountain
      bn('Southern column, 1st group', 'ottoman', 'ottoman-infantry', 1500, 4560, 6900, FN, { division: 'ot-south',
        orders: [...wave('Opalchentsi, Mount St Nicholas', 5, 55, 100, g(4620, 6020)), ...wave('Opalchentsi, Mount St Nicholas', D3 + 8, D3 + 55, D3 + 100, g(4620, 6050)),
          ...wave('Opalchentsi, Mount St Nicholas', D6 + 5, D6 + 30, D6 + 70, g(4620, 6050))] }),
      bn('Southern column, 2nd group', 'ottoman', 'ottoman-infantry', 1500, 4760, 6950, FN, { division: 'ot-south',
        orders: [...wave('Opalchentsi, St Nicholas trenches', 8, 58, 100, g(4720, 6040)), ...wave('Opalchentsi, St Nicholas trenches', D3 + 10, D3 + 58, D3 + 100, g(4720, 6050)),
          ...wave('Opalchentsi, St Nicholas trenches', D6 + 8, D6 + 32, D6 + 70, g(4720, 6050))] }),
      bn('Southern column, 3rd group', 'ottoman', 'ottoman-infantry', 1500, 4400, 7000, FN, { division: 'ot-south',
        orders: [...wave('Opalchentsi, St Nicholas trenches', 10, 60, 105, g(4560, 6000)), ...wave('Opalchentsi, St Nicholas trenches', D3 + 12, D3 + 60, D3 + 100, g(4560, 6050))] }),
      bn('Southern column, 4th group', 'ottoman', 'ottoman-infantry', 1500, 4620, 7050, FN, { division: 'ot-south',
        orders: [...wave('Orel Regiment, 1st and 2nd battalions', 12, 62, 105, g(4700, 6060)), ...wave('Orel Regiment, 1st and 2nd battalions', D3 + 14, D3 + 62, D3 + 105, g(4700, 6070))] }),
      bn('Eastern column, 1st group', 'ottoman', 'ottoman-infantry', 1200, 5200, 6900, FN, { division: 'ot-east',
        orders: [...wave('Opalchentsi, Eagle\'s Nest', 15, 62, 105, g(5050, 6200)),
          { at: D2 + 20, order: 'advance', waypoint: g(5500, 5900) }, { at: D2 + 100, order: 'defend', waypoint: g(5500, 5800) },
          ...wave('Opalchentsi, Eagle\'s Nest', D3 + 20, D3 + 65, D3 + 105, g(5200, 5900))] }),
      bn('Eastern column, 2nd group', 'ottoman', 'ottoman-infantry', 1200, 5450, 6850, FN, { division: 'ot-east',
        orders: [...wave('Opalchentsi, Eagle\'s Nest', 18, 64, 105, g(5200, 6150)),
          { at: D2 + 25, order: 'advance', waypoint: g(5700, 5700) }, { at: D2 + 100, order: 'defend', waypoint: g(5700, 5650) },
          ...wave('Podolsk Regiment', D5 + 30, D5 + 60, D5 + 100, g(5500, 5800))] }),
      bn('Western column, 1st group', 'ottoman', 'ottoman-infantry', 1300, 3900, 6700, FN, { division: 'ot-west', commander: 'Hulusi Pasha',
        orders: [{ at: 30, order: 'advance', waypoint: g(3700, 6100) }, { at: D2 - 10, order: 'advance', waypoint: g(3350, 5500) }, { at: D2 + 60, order: 'defend', waypoint: g(3330, 5460) },
          ...wave('Central Battery', D3 + 15, D3 + 60, D3 + 120, g(3900, 5350)),
          { at: D4 + 60, order: 'defend', waypoint: g(3330, 5460) }] }),
      bn('Western column, 2nd group', 'ottoman', 'ottoman-infantry', 1200, 3600, 6600, FN, { division: 'ot-west',
        orders: [{ at: 30, order: 'advance', waypoint: g(3500, 6200) }, { at: D2 - 10, order: 'advance', waypoint: g(3300, 5420) }, { at: D2 + 60, order: 'defend', waypoint: g(3300, 5400) },
          ...wave('Opalchentsi, Central Hill', D3 + 20, D3 + 62, D3 + 120, g(3800, 5300)),
          { at: D4 + 60, order: 'defend', waypoint: g(3300, 5400) }] }),
      battery('Ottoman first battery', 'ottoman', 'ottoman-gun', 6, 4650, 6520, FN, { division: 'ot-reserve' }),

      // ------------------------------------------------ Ottoman reinforcements, up the road from Shipka village
      bn('Reserve, 1st group', 'ottoman', 'ottoman-infantry', 1400, 4230, 8900, FN, { division: 'ot-reserve', arrive: D2 - 30, order: 'defend', waypoint: g(4600, 6500),
        orders: [...wave('Opalchentsi, St Nicholas trenches', D3 + 25, D3 + 57, D3 + 90, g(4650, 6100)),
          ...wave('Opalchentsi, Mount St Nicholas', D5 + 25, D5 + 47, D5 + 70, g(4650, 6100))] }),
      bn('Reserve, 2nd group', 'ottoman', 'ottoman-infantry', 1400, 4300, 8950, FN, { division: 'ot-reserve', arrive: D2 - 25, order: 'defend', waypoint: g(4350, 6600),
        orders: [...wave('Orel Regiment, 3rd and 4th battalions', D3 + 28, D3 + 61, D3 + 95, g(4050, 5500))] }),
      bn('Reserve, 3rd group', 'ottoman', 'ottoman-infantry', 1400, 4400, 9000, FN, { division: 'ot-reserve', arrive: D2 - 20, order: 'defend', waypoint: g(4900, 6600),
        orders: [...wave('Opalchentsi, Eagle\'s Nest', D3 + 30, D3 + 65, D3 + 100, g(5000, 6000))] }),
      bn('Reserve, 4th group', 'ottoman', 'ottoman-infantry', 1400, 4500, 9050, FN, { division: 'ot-reserve', arrive: D2 - 15, order: 'defend', waypoint: g(3900, 6500),
        orders: [...wave('Opalchentsi, Central Hill', D3 + 35, D3 + 72, D3 + 110, g(3900, 5700))] }),
      bn('Reserve, 5th group', 'ottoman', 'ottoman-infantry', 1400, 4600, 9000, FN, { division: 'ot-reserve', arrive: D2 - 10, order: 'defend', waypoint: g(5300, 6700), reserve: true }),
      bn('Reserve, 6th group', 'ottoman', 'ottoman-infantry', 1400, 4700, 9100, FN, { division: 'ot-reserve', arrive: D2 - 5, order: 'defend', waypoint: g(5000, 6800), reserve: true }),
      battery('Ottoman 2nd battery', 'ottoman', 'ottoman-gun', 6, 4230, 9000, FN, { division: 'ot-reserve', arrive: D2 - 30, waypoint: g(4900, 6700) }),
            
      // The final reinforcements, on 23 August.
      battery('Ottoman 3rd battery', 'ottoman', 'ottoman-gun', 6, 4380, 9100, FN, { division: 'ot-reserve', arrive: D3 - 20, waypoint: g(5100, 6600) }),
      bn('Reserve, 7th group', 'ottoman', 'ottoman-infantry', 1500, 4230, 9000, FN, { division: 'ot-reserve', arrive: D3 - 20, order: 'defend', waypoint: g(4600, 6500),
        orders: [...wave('Opalchentsi, St Nicholas trenches', D3 + 35, D3 + 67, D3 + 100, g(4600, 6100))] }),
      bn('Reserve, 8th group', 'ottoman', 'ottoman-infantry', 1500, 4300, 9050, FN, { division: 'ot-reserve', arrive: D3 - 15, order: 'defend', waypoint: g(4000, 6400),
        orders: [...wave('Opalchentsi, Central Hill', D3 + 40, D3 + 75, D3 + 110, g(4000, 5800))] }),
      bn('Reserve, 9th group', 'ottoman', 'ottoman-infantry', 1500, 4400, 9100, FN, { division: 'ot-reserve', arrive: D3 - 10, order: 'defend', waypoint: g(5200, 6600) }),
      bn('Reserve, 10th group', 'ottoman', 'ottoman-infantry', 1500, 4500, 9150, FN, { division: 'ot-reserve', arrive: D3 - 5, order: 'defend', waypoint: g(4700, 6700), reserve: true }),
      // Circassian irregulars, dismounted in the forest north of the pass, covered the Gabrovo road.
      { name: 'Circassian irregulars', faction: 'ottoman', unitType: 'circassian', count: 60, x: 3500, y: 3500, facing: FS, width: 20, spacing: 3,
        order: 'defend', menPerUnit: 10, division: 'ot-irreg', arrive: D2 + 10, waypoint: g(3700, 3900) },
    ];

    // Reinforcements march at the pace of a forced march.
    for (const r of regiments) if (r.arrive && r.waypoint) {
      // The first riflemen came up two to a Cossack horse.
      r.orders = [{ at: r.arrive, order: r.order, waypoint: r.waypoint, speed: r.name === '4th Rifle Brigade' ? 3.6 : 2.0 }, ...(r.orders ?? [])];
    }
    void ({} as OrderChange);

    return {
      id: 'shipka',
      title: 'Defence of the Shipka Pass',
      date: '21-26 August 1877',
      description:
        'The Shipka Pass is the one carriage road across the central Balkan Mountains. If Suleiman Pasha\'s Ottoman army retakes it, the Russian advance ' +
        'into Bulgaria is cut in two. For six days about 5,500 Russians and Bulgarian volunteers, dug in on Mount St Nicholas, hold the crest against ' +
        'wave after wave, while reinforcements are marched up from Gabrovo, and the Samara flag flies over the volunteers.',
      notes: [
        'One circle stands for {men}, and each gun circle for one gun. Six days are compressed into about eleven and a half minutes, and marches are sped up ten times.',
        'Strength: about 5,500 defenders and 29 guns on 21 August, 7,200 after the Bryansk Regiment, and about 14,200 with 39 guns after the 4th Rifle Brigade and the 14th Division arrived on 23-24 August. The Ottomans began with about 12,000 men and grew to about 25,000-30,000.',
        'Casualties are disputed: the Russians and Bulgarians lost about 3,500-3,600 killed and wounded (over 500 of them Bulgarians); Ottoman losses are given as over 6,500 and up to almost 10,000.',
        'Weapons: the Ottomans had the Peabody-Martini and Krupp steel guns; the Russians the Krnka and Berdan single-shot rifles and bronze or early rifled guns, and ammunition for the guns almost ran out on 22 August.',
        'The Russian and Bulgarian battalions and the batteries are named after the positions they held (Steel, Big, Little, Central and Round batteries; the sources do not say which druzhina stood where), and the Ottoman groups are not named in the sources. Positions are approximate.',
        'The red, white and blue Samara flag is the banner of the Bulgarian volunteers.',
        'Dates are Gregorian. Russia still used the Julian calendar, in which the battle was on 9-14 August. This is the second of four battles of Shipka (July 1877, August 1877, September 1877, January 1878).',
      ],
      terrain: {
        width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
        seaLevel: meta.seaLevel, maxSlope: 1.1, trenches: TRENCHES,
      },
      factions: FACTIONS,
      regiments,
      speedFactor: 10,
      damageFactor: 2,
      events: [
        { at: 0, text: '21 August 1877, morning. Suleiman Pasha\'s Ottoman army deploys below Mount St Nicholas and opens fire on the pass.', sound: 'horn' },
        { at: 15, text: 'The first Ottoman assault climbs the slopes of Mount St Nicholas from the south and south-east.', sound: 'cry' },
        { at: 55, text: 'The Bryansk Regiment arrives from Gabrovo, raising the defenders to about 7,200.' },
        { at: 100, text: 'The attack is thrown back with heavy losses. The Ottomans dig in about 100 yards below the Russian trenches.' },
        { at: D2, text: '22 August. Artillery duel: the Ottomans drag their guns up the mountainside, and the Russian guns are almost out of ammunition. Ottoman columns march round both flanks.' },
        { at: D2 + 60, text: 'Ottoman infantry take Bald Mountain, west of the pass on the Russian right, with the road behind it within rifle range.' },
        { at: D3, text: '23 August. The main Ottoman assault, on all positions, above all Mount St Nicholas, held mostly by the Bulgarian volunteers.', sound: 'cry' },
        { at: D3 + 48, text: 'The Ottomans close on the Central Battery from the west. The defenders have no reserves left.' },
        { at: D3 + 62, text: 'Out of ammunition on the rocks of the Eagle\'s Nest, the defenders throw stones, tree trunks and at last the bodies of the dead down on the attackers.', sound: 'cry', kind: 'source' },
        { at: D3 + 76, text: 'In the afternoon, at the last moment, Radetzky arrives with the 4th Rifle Brigade, the first men riding double on Cossack horses. They charge and save the Central Battery.', sound: 'trumpet' },
        { at: D4 - 28, text: 'Overnight, Dragomirov\'s 14th Division arrives by forced march with ammunition, water and ten more guns. The defenders now number about 14,000.', sound: 'horn' },
        { at: D4 + 30, text: '24 August. The defenders counterattack. General Dragomirov is wounded.', sound: 'cry' },
        { at: D4 + 70, text: 'Radetzky tries to retake Bald Mountain, but the attack fails.' },
        { at: D5 + 40, text: '25 August. The Russians attack towards Bald Mountain and take Wooded Hill, west of the road, but cannot hold it. General Derozhinsky is mortally wounded.' },
        { at: D6 + 30, text: '26 August. The last Ottoman attack reaches the trenches of Mount St Nicholas, and a Bulgarian bayonet charge throws it back.', sound: 'cry' },
        { at: END - 25, text: 'The Ottomans fall back to the plain. The pass is still in Russian and Bulgarian hands.', sound: 'horn' },
      ],
      sideNames: ['Russians and Bulgarians', 'Ottomans'],
      ambience: 'wind',
      weather: [D2, D3, D4, D5, D6].map((d) => ({ kind: 'night' as const, from: d - 26, to: d + 6, look: true })),
      timeLimit: { seconds: END, winner: 0, text: 'The Ottoman attacks have failed after six days. The Shipka Pass stays in Russian and Bulgarian hands, and the Balkans are not reopened to the Ottomans.' },
      camera: { x: 4600, y: 5800, zoom: 0.35 },
      provinces: PROVINCES,
      armies: [
        { side: 0, name: 'Southern Detachment', commander: 'Lt Gen Fyodor Radetzky' },
        { side: 1, name: 'Ottoman Army of the Balkans', commander: 'Süleyman Hüsnü Pasha' },
      ],
      divisions: DIVISIONS,
      commanders: COMMANDERS_1877,
    };
  };
}

export async function shipka(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('shipka');
  return make()(meta, elevation);
}
