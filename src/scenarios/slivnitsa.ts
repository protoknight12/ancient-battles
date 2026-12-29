import type { CommanderDef, DivisionDef, FactionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap } from './terrainData';

/*
 * Battle of Slivnitsa, 17-19 November 1885 (Gregorian; 5-7 November in the Julian calendar Bulgaria used then).
 * Terrain: Copernicus 30 m DEM of the Slivnitsa basin, 8 m cells, about 11.4 x 12.2 km. x runs east, y south.
 * The town of Slivnitsa is at about (8800, 4750). The road from Dragoman and the Serbian border comes in at the
 * top-left corner and runs south-east to the town; the road to Sofia leaves by the east edge. The Bulgarian
 * trenches run along the low heights west of the town, from the hills in the north (the right flank, towards
 * Meka Crev) across the road to the Visker hills in the south (the left flank, towards Breznik).
 *
 * The battle lasted three days. It is compressed here into about eleven minutes, and marches are sped up
 * fourteen times (speedFactor), so the Bulgarian reinforcements arriving along the Sofia road can be watched.
 * One circle stands for 10 men (one gun for each artillery circle). Positions are approximate.
 */

/** Map coordinates from latitude and longitude (the box in public/data/slivnitsa.json). */
const ll = (lat: number, lon: number) => ({ x: Math.round((lon - 22.93) * 81655), y: Math.round((42.895 - lat) * 110574) });
void ll;

const PER = 10;
const GUN = 20; // gunners and drivers per gun, for the HUD
const FW = -Math.PI + 0.35; // facing west-north-west, towards the Serbs
const FE = 0.35; // facing east-south-east, towards the Bulgarians

/** A battalion-sized block: two ranks, wide spacing (open order of 1885). */
function bn(name: string, faction: string, unitType: string, men: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  const count = Math.max(16, Math.round(men / PER));
  return {
    name, faction, unitType, count, x, y, facing, width: Math.ceil(count / 2), spacing: 5,
    order: 'defend', menPerUnit: PER, formation: 'line', ...extra,
  };
}

/** A battery of field guns, one circle per gun. */
function battery(name: string, faction: string, unitType: string, guns: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  return { name, faction, unitType, count: guns, x, y, facing, width: guns, spacing: 14, order: 'defend', menPerUnit: GUN, ...extra };
}

// Day boundaries in battle seconds.
const D2 = 225, D3 = 440, END = 680;

/** Trench line, west of Slivnitsa (points along the Bulgarian front, north to south). */
const LINE = [
  [7950, 1650], [7350, 2550], [6850, 3150], [6650, 3650], [6620, 4300], [6800, 5150], [6450, 6050], [5950, 6950],
];
const TRENCHES: number[][] = [];
for (let i = 0; i < LINE.length - 1; i++) {
  const [x1, y1] = LINE[i], [x2, y2] = LINE[i + 1];
  // Dug in sections with gaps, about 60% of the front: nearly 4 km of trenches and redoubts.
  for (let t = 0; t < 1; t += 0.25) {
    const a = t + 0.03, b = t + 0.18;
    TRENCHES.push([x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b]);
  }
}

// Popov's position in the Visker hills on the third day (hastily dug).
TRENCHES.push([5480, 9300, 5560, 9140], [5590, 9080, 5660, 8940]);

const FACTIONS: FactionDef[] = [
  { id: 'bulgaria', name: 'Principality of Bulgaria', color: '#2f7a3d', flag: 'bulgaria', side: 0 },
  { id: 'serbia', name: 'Kingdom of Serbia', color: '#2c4f96', flag: 'serbia', side: 1 },
];

export const COMMANDERS_1885: CommanderDef[] = [
  { name: 'Prince Alexander I', title: 'Prince of Bulgaria, commander-in-chief', life: '1857-1893',
    bio: 'Alexander of Battenberg, a German prince elected Prince of Bulgaria in 1879. He accepted the union with Eastern Rumelia in September 1885 against Russian wishes, then led the army in person: he reached Slivnitsa on the evening of 16 November and led the final attack at Pirot himself.',
    fate: 'Forced to abdicate in 1886 after a pro-Russian coup; died in Graz in 1893.' },
  { name: 'Captain Racho Petrov', title: 'Chief of staff of the Bulgarian army', life: '1861-1942',
    bio: 'A 24-year-old captain who ran the staff work for the redeployment of the army from the Ottoman border to the Serbian front.',
    fate: 'Later a general, Minister of War and Prime Minister of Bulgaria.' },
  { name: 'Major Avram Guchev', title: 'Commander of the Slivnitsa position',
    bio: 'He organised the trenches and redoubts at Slivnitsa and commanded the Western Corps there until the Prince arrived. At Pirot a column under his name drove the Šumadija Division back to the Temska.' },
  { name: 'Captain Atanas Benderev', title: 'Commander of the right flank', life: '1859-1946',
    bio: 'On the first day his column retook the heights on the Bulgarian right and drove the Danube Division back to the road; on the second day he took two more mountain positions.',
    fate: 'In August 1886 he was one of the officers behind the coup against Prince Alexander.' },
  { name: 'Captain Hristo Popov', title: 'Commander of the left flank',
    bio: 'He had fought the delaying action at Tsaribrod at the start of the war. On the third day his three battalions, brought up from Sofia, held the Morava Division in the Visker hills, then took Gurgulyat.' },
  { name: 'Captain Petar Tantilov', title: 'Commander of a reinforcement column',
    bio: 'He brought the 4th Thracian and 2nd Sofia battalions, a militia battalion and a battery into the Slivnitsa line during the battle.' },
  { name: 'Captain Kosta Panitsa', title: 'Commander of a volunteer detachment', life: '1857-1890',
    bio: 'A veteran of the April Uprising and the Russo-Turkish War. His volunteers retook Malo Malovo and Komshtitsa on the Serbian right on the third day.',
    fate: 'Executed in 1890 for a conspiracy against Prime Minister Stambolov.' },
  { name: 'Captain Danail Nikolaev', title: 'Commander of the Eastern Corps', life: '1852-1942',
    bio: 'He commanded the troops facing the Ottoman Empire on the south-eastern border, most of them former Eastern Rumelian militia. When Serbia attacked, his battalions were sent west by rail and forced marches. At Pirot he commanded a division.',
    fate: 'Later a general and Minister of War.' },
  { name: 'Captain Atanas Uzunov', title: 'Commander of the Northern Corps (Vidin)', life: '1857-1887',
    bio: 'He organised the defence of Vidin, which the Serbian Timok Division besieged until the ceasefire.',
    fate: 'Executed in 1887 after the officers\' rising at Ruse.' },
  { name: 'King Milan I', title: 'King of Serbia, commander-in-chief', life: '1854-1901',
    bio: 'Milan Obrenović declared war on 14 November 1885, expecting a short campaign while the Bulgarian army was tied down on the Ottoman border. He commanded the Nišava Army himself.',
    fate: 'Abdicated in 1889 in favour of his son Alexander.' },
  { name: 'Colonel Stevan Binički', title: 'Commander of the Šumadija Division',
    bio: 'His division advanced along the Jerma valley and then on the main road to Sofia. It made the frontal attacks on the Slivnitsa trenches.' },
  { name: 'General Milutin Jovanović', title: 'Commander of the Danube Division',
    bio: 'His division took Tsaribrod and the Dragoman pass, then attacked the Bulgarian right in the mountains north of the road.' },
  { name: 'Colonel Jovan Mišković', title: 'Commander of the Drina Division',
    bio: 'The Drina Division followed in reserve and was thrown in against the Bulgarian left on the third day.' },
  { name: 'Colonel Petar Topalović', title: 'Commander of the Morava Division',
    bio: 'His division took the southern road through Tran and was meant to outflank Slivnitsa from Breznik. It arrived too late and was held in the Visker hills.' },
  { name: 'Colonel Jovan Praporčetović', title: 'Commander of the cavalry brigade',
    bio: 'Commanded the Serbian cavalry brigade of the Nišava Army.' },
  { name: 'General Milojko Lešjanin', title: 'Commander of the Timok Army',
    bio: 'Commanded the northern Serbian army that besieged Vidin.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'bg-hq', name: 'Headquarters', faction: 'bulgaria', commander: 'Prince Alexander I', note: 'The Prince and his chief of staff, Captain Racho Petrov.' },
  { id: 'bg-right', name: 'Right flank', faction: 'bulgaria', commander: 'Captain Atanas Benderev' },
  { id: 'bg-centre', name: 'Centre (the Slivnitsa position)', faction: 'bulgaria', commander: 'Major Avram Guchev' },
  { id: 'bg-left', name: 'Left flank', faction: 'bulgaria', commander: 'Captain Hristo Popov' },
  { id: 'bg-tantilov', name: 'Tantilov\'s column', faction: 'bulgaria', commander: 'Captain Petar Tantilov',
    note: 'Two battalions, a militia battalion and a battery brought into the line on the first day.' },
  { id: 'bg-volunteers', name: 'Volunteer detachments', faction: 'bulgaria', commander: 'Captain Kosta Panitsa' },
  { id: 'bg-reinf', name: 'Reinforcements from the Ottoman border', faction: 'bulgaria', commander: 'Captain Danail Nikolaev',
    note: 'Battalions of the Eastern Corps, brought west by rail and forced marches.' },
  { id: 'sr-danube', name: 'Danube Division', faction: 'serbia', commander: 'General Milutin Jovanović' },
  { id: 'sr-sumadija', name: 'Šumadija Division', faction: 'serbia', commander: 'Colonel Stevan Binički' },
  { id: 'sr-drina', name: 'Drina Division', faction: 'serbia', commander: 'Colonel Jovan Mišković' },
  { id: 'sr-morava', name: 'Morava Division', faction: 'serbia', commander: 'Colonel Petar Topalović' },
  { id: 'sr-cavalry', name: 'Cavalry Brigade', faction: 'serbia', commander: 'Colonel Jovan Praporčetović' },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'slivnitsa', name: 'Slivnitsa' },
    { id: 'dragoman', name: 'Dragoman Road' },
    { id: 'meka', name: 'Meka Crev Heights' },
    { id: 'visker', name: 'Visker Hills' },
  ],
  provinces: [
    { name: 'Slivnitsa', region: 'slivnitsa', x: 8800, y: 4750 },
    { name: 'Sofia Road', region: 'slivnitsa', x: 10700, y: 5600 },
    { name: 'The Trenches', region: 'slivnitsa', x: 7000, y: 3700 },
    { name: 'Slivnitsa Field', region: 'slivnitsa', x: 8600, y: 6600 },
    { name: 'Aldomirovtsi', region: 'dragoman', x: 4600, y: 2400 },
    { name: 'Dragoman Approach', region: 'dragoman', x: 1300, y: 900 },
    { name: 'Aldomirovtsi Marsh', region: 'dragoman', x: 4200, y: 4400 },
    { name: 'Western Fields', region: 'dragoman', x: 1500, y: 5000 },
    { name: 'Meka Crev', region: 'meka', x: 6900, y: 900 },
    { name: 'Northern Ridge', region: 'meka', x: 9800, y: 1500 },
    { name: 'Karnul', region: 'visker', x: 5000, y: 7300 },
    { name: 'Visker Heights', region: 'visker', x: 3200, y: 9600 },
    { name: 'Gurgulyat Road', region: 'visker', x: 1200, y: 11300 },
    { name: 'Southern Hills', region: 'visker', x: 7600, y: 10500 },
  ],
};

// Where reinforcements come in: the Sofia road at the east edge, and a track from the south-east.
const SOFIA_ROAD = { x: 9600, y: 5000 };

function make(): (meta: { width: number; height: number; cols: number; rows: number; seaLevel: number }, elevation: Float32Array) => Scenario {
  return (meta, elevation) => {
    const g = (x: number, y: number) => ({ x, y });
    const regiments: RegimentDef[] = [
      // ------------------------------------------------ Bulgaria: in the trenches on 17 November (about 12,000)
      bn('2nd Struma Regiment', 'bulgaria', 'bulgarian-infantry', 850, 7950, 1650, FW, { division: 'bg-right' }),
      bn('3rd Bdin Regiment', 'bulgaria', 'bulgarian-infantry', 1700, 7350, 2550, FW, { division: 'bg-right',
        // The Prince's sortie on the right: three battalions surprise the Danube Division in the mist, then are pushed back.
        orders: [{ at: 35, order: 'advance', target: 'Danube Division, 1st Brigade' }, { at: 95, order: 'defend', waypoint: g(7350, 2550) }] }),
      bn('1st Sofia Regiment', 'bulgaria', 'bulgarian-infantry', 1700, 6850, 3150, FW, { division: 'bg-centre' }),
      bn('4th Pleven Regiment', 'bulgaria', 'bulgarian-infantry', 850, 6650, 3650, FW, { division: 'bg-centre' }),
      bn('6th Tarnovo Regiment', 'bulgaria', 'bulgarian-infantry', 1700, 6620, 4300, FW, { division: 'bg-centre' }),
      bn('Volunteer detachments', 'bulgaria', 'bulgarian-volunteer', 2000, 6800, 5150, FW, { division: 'bg-volunteers',
        orders: [{ at: D3 + 125, order: 'charge', target: 'Danube Division, 2nd Brigade' }] }),
      bn('5th Danube Regiment', 'bulgaria', 'bulgarian-infantry', 850, 6450, 6050, FW, { division: 'bg-left' }),
      bn('8th Primorski Regiment', 'bulgaria', 'bulgarian-infantry', 850, 5950, 6950, FW, { division: 'bg-left' }),
      battery('Slivnitsa battery', 'bulgaria', 'krupp-gun', 8, 7250, 3350, FW, { division: 'bg-centre' }),
      battery('Right redoubt battery', 'bulgaria', 'krupp-gun', 8, 7900, 2350, FW, { division: 'bg-right' }),
      battery('Centre redoubt battery', 'bulgaria', 'krupp-gun', 8, 7050, 4500, FW, { division: 'bg-centre' }),
      battery('Left redoubt battery', 'bulgaria', 'krupp-gun', 8, 6950, 6000, FW, { division: 'bg-left' }),
      { name: 'Prince Alexander\'s escort', faction: 'bulgaria', unitType: 'hussar', count: 24, x: 8200, y: 4300, facing: FW, width: 12, spacing: 3,
        order: 'defend', menPerUnit: PER, division: 'bg-hq' },

      // ------------------------------------------------ Bulgaria: the reinforcements, arriving along the Sofia road
      bn('Benderev\'s column', 'bulgaria', 'bulgarian-infantry', 1700, SOFIA_ROAD.x - 900, 3900, FW, { division: 'bg-right',
        arrive: 60, order: 'defend', waypoint: g(8300, 1900),
        orders: [{ at: 160, order: 'advance', target: 'Danube Division, 1st Brigade' }, { at: D2 - 15, order: 'defend', waypoint: g(7900, 1500) },
          { at: D2 + 95, order: 'advance', target: 'Danube Division, 2nd Brigade' }, { at: D3 - 20, order: 'defend', waypoint: g(7400, 1300) },
          { at: D3 + 120, order: 'charge', target: 'Danube Division, 1st Brigade' }] }),
      bn('4th Thracian battalion', 'bulgaria', 'bulgarian-infantry', 850, SOFIA_ROAD.x, SOFIA_ROAD.y, FW, { division: 'bg-tantilov',
        arrive: 120, order: 'defend', waypoint: g(7300, 3800), reserve: true }),
      bn('2nd Sofia battalion', 'bulgaria', 'bulgarian-infantry', 850, SOFIA_ROAD.x + 60, SOFIA_ROAD.y + 120, FW, { division: 'bg-tantilov',
        arrive: 125, order: 'defend', waypoint: g(7500, 3000), reserve: true }),
      bn('1st militia battalion', 'bulgaria', 'bulgarian-volunteer', 800, SOFIA_ROAD.x + 120, SOFIA_ROAD.y + 240, FW, { division: 'bg-tantilov',
        arrive: 130, order: 'defend', waypoint: g(7300, 4700), reserve: true }),
      battery('Tantilov\'s battery', 'bulgaria', 'krupp-gun', 8, SOFIA_ROAD.x + 150, SOFIA_ROAD.y - 100, FW, { division: 'bg-tantilov',
        arrive: 135, waypoint: g(7550, 4000) }),
      bn('7th Preslav Regiment', 'bulgaria', 'bulgarian-infantry', 1700, SOFIA_ROAD.x, SOFIA_ROAD.y, FW, { division: 'bg-left',
        arrive: D2 - 50, order: 'defend', waypoint: g(6800, 5700) }),
      bn('Plovdiv battalions', 'bulgaria', 'bulgarian-infantry', 1700, SOFIA_ROAD.x, SOFIA_ROAD.y, FW, { division: 'bg-reinf',
        arrive: D2 + 40, order: 'defend', waypoint: g(7600, 5300), reserve: true }),
      bn('Haskovo battalions', 'bulgaria', 'bulgarian-infantry', 1700, SOFIA_ROAD.x + 80, SOFIA_ROAD.y + 160, FW, { division: 'bg-reinf',
        arrive: D2 + 60, order: 'defend', waypoint: g(7800, 2900), reserve: true }),
      battery('Rumelian battery', 'bulgaria', 'krupp-gun', 8, SOFIA_ROAD.x + 150, SOFIA_ROAD.y - 120, FW, { division: 'bg-reinf',
        arrive: D2 + 70, waypoint: g(7200, 5300) }),
      bn('Popov\'s battalions', 'bulgaria', 'bulgarian-infantry', 2500, 9200, 8200, -Math.PI * 0.85, { division: 'bg-left',
        arrive: D3 - 115, order: 'defend', waypoint: g(5600, 9200),
        orders: [{ at: D3 + 125, order: 'advance', target: 'Morava Division, 1st Brigade' }] }),
      bn('Stara Zagora battalions', 'bulgaria', 'bulgarian-infantry', 2500, SOFIA_ROAD.x, SOFIA_ROAD.y, FW, { division: 'bg-reinf',
        arrive: D3 - 30, order: 'defend', waypoint: g(7400, 6300),
        orders: [{ at: D3 + 125, order: 'charge', target: 'Drina Division, 1st Brigade' }] }),
      bn('Sliven battalions', 'bulgaria', 'bulgarian-infantry', 2500, SOFIA_ROAD.x + 80, SOFIA_ROAD.y + 160, FW, { division: 'bg-reinf',
        arrive: D3 - 10, order: 'defend', waypoint: g(7700, 4300),
        orders: [{ at: D3 + 130, order: 'charge', target: 'Šumadija Division, 1st Brigade' }] }),

      // ------------------------------------------------ Serbia: the Nišava Army (about 25,000 on the first day)
      bn('Danube Division, 1st Brigade', 'serbia', 'serbian-infantry', 3800, 6600, 1000, FE, { division: 'sr-danube',
        orders: [{ at: 20, order: 'advance', target: '2nd Struma Regiment' }, { at: 120, order: 'defend', waypoint: g(6400, 1100) },
          { at: D2 + 10, order: 'advance', target: '2nd Struma Regiment' }, { at: D2 + 130, order: 'defend', waypoint: g(6300, 900) },
          { at: END - 60, order: 'withdraw', waypoint: g(250, 250) }] }),
      bn('Danube Division, 2nd Brigade', 'serbia', 'serbian-infantry', 3700, 6000, 1950, FE, { division: 'sr-danube',
        orders: [{ at: 30, order: 'advance', target: '3rd Bdin Regiment' }, { at: 130, order: 'defend', waypoint: g(5900, 2100) },
          { at: D2 + 20, order: 'advance', target: '3rd Bdin Regiment' }, { at: D2 + 140, order: 'defend', waypoint: g(5800, 2000) },
          { at: END - 60, order: 'withdraw', waypoint: g(250, 300) }] }),
      battery('Danube Division artillery', 'serbia', 'la-hitte-gun', 8, 5500, 1300, FE, { division: 'sr-danube' }),
      bn('Šumadija Division, 1st Brigade', 'serbia', 'serbian-infantry', 5000, 5600, 3000, FE, { division: 'sr-sumadija',
        orders: [{ at: 50, order: 'advance', target: '1st Sofia Regiment' }, { at: 170, order: 'defend', waypoint: g(5500, 3000) },
          { at: D2 + 40, order: 'advance', target: '1st Sofia Regiment' }, { at: D2 + 160, order: 'defend', waypoint: g(5400, 3100) },
          { at: D3 + 10, order: 'advance', target: '5th Danube Regiment' }, { at: END - 60, order: 'withdraw', waypoint: g(250, 600) }] }),
      bn('Šumadija Division, 2nd Brigade', 'serbia', 'serbian-infantry', 5000, 5400, 4100, FE, { division: 'sr-sumadija',
        orders: [{ at: 55, order: 'advance', target: '6th Tarnovo Regiment' }, { at: 175, order: 'defend', waypoint: g(5300, 4100) },
          { at: D2 + 45, order: 'advance', target: '4th Pleven Regiment' }, { at: D2 + 165, order: 'defend', waypoint: g(5200, 4200) },
          { at: D3 + 10, order: 'advance', target: '8th Primorski Regiment' }, { at: END - 60, order: 'withdraw', waypoint: g(250, 900) }] }),
      battery('Šumadija Division artillery', 'serbia', 'la-hitte-gun', 16, 5000, 3550, FE, { division: 'sr-sumadija' }),
      { name: 'Serbian cavalry brigade', faction: 'serbia', unitType: 'hussar', count: 152, x: 4300, y: 5900, facing: FE, width: 38, spacing: 3,
        order: 'defend', menPerUnit: PER, division: 'sr-cavalry',
        orders: [{ at: END - 60, order: 'withdraw', waypoint: g(250, 1500) }] },
      // The Drina Division comes up in reserve on the first evening.
      bn('Drina Division, 1st Brigade', 'serbia', 'serbian-infantry', 3800, 2600, 3300, FE, { division: 'sr-drina',
        arrive: 140, order: 'defend', waypoint: g(4600, 4800),
        orders: [{ at: D2 + 60, order: 'advance', target: '8th Primorski Regiment' }, { at: D2 + 175, order: 'defend', waypoint: g(4700, 5300) },
          { at: D3 + 20, order: 'advance', target: '8th Primorski Regiment' }, { at: END - 60, order: 'withdraw', waypoint: g(250, 2000) }] }),
      bn('Drina Division, 2nd Brigade', 'serbia', 'serbian-infantry', 3700, 2600, 3900, FE, { division: 'sr-drina',
        arrive: 150, order: 'defend', waypoint: g(4400, 5600),
        orders: [{ at: D3 + 25, order: 'advance', target: 'Volunteer detachments' }, { at: END - 60, order: 'withdraw', waypoint: g(250, 2500) }] }),
      battery('Drina Division artillery', 'serbia', 'la-hitte-gun', 8, 2600, 3600, FE, { division: 'sr-drina', arrive: 150, waypoint: g(4700, 4500) }),
      // The Morava Division, sent round by Tran and Breznik, reaches the Visker hills on the third day.
      bn('Morava Division, 1st Brigade', 'serbia', 'serbian-infantry', 3800, 1500, 11200, -0.6, { division: 'sr-morava',
        arrive: D3 - 95, order: 'defend', waypoint: g(3900, 9300),
        orders: [{ at: D3 + 15, order: 'advance', target: 'Popov\'s battalions' }, { at: END - 60, order: 'withdraw', waypoint: g(250, 12000) }] }),
      bn('Morava Division, 2nd Brigade', 'serbia', 'serbian-infantry', 3700, 1900, 11700, -0.6, { division: 'sr-morava',
        arrive: D3 - 85, order: 'defend', waypoint: g(3800, 10200),
        orders: [{ at: D3 + 25, order: 'advance', target: 'Popov\'s battalions' }, { at: END - 60, order: 'withdraw', waypoint: g(250, 12000) }] }),
      battery('Morava Division artillery', 'serbia', 'la-hitte-gun', 8, 1500, 11800, -0.6, { division: 'sr-morava', arrive: D3 - 80, waypoint: g(3000, 10100),
        orders: [{ at: END - 60, order: 'withdraw', waypoint: g(250, 12000) }] }),
    ];
    // Reinforcements come up at the pace of a forced march: the order to reach their position is given as they arrive.
    for (const r of regiments) if (r.arrive && r.waypoint) {
      r.orders = [{ at: r.arrive, order: r.order, waypoint: r.waypoint, speed: 2.0 }, ...(r.orders ?? [])];
    }
    // Serbian batteries pull back with their divisions.
    for (const r of regiments) if (r.faction === 'serbia' && r.unitType === 'la-hitte-gun' && !r.orders) {
      r.orders = [{ at: END - 60, order: 'withdraw', waypoint: g(250, 1200) } as OrderChange];
    }

    return {
      id: 'slivnitsa',
      title: 'Battle of Slivnitsa',
      date: '17-19 November 1885',
      description:
        'King Milan\'s Serbian army has marched on Sofia, expecting to find the Bulgarian army still on the Ottoman border far to the south-east. ' +
        'At Slivnitsa, 30 km from the capital, about 12,000 Bulgarians hold a line of trenches across the road. For three days the Serbs attack, ' +
        'while Bulgarian battalions arrive one after another along the Sofia road after forced marches from the other end of the country.',
      notes: [
        'One circle stands for {men}, and each gun circle for one gun. Three days are compressed into about eleven minutes, and marches are sped up fourteen times (the battlefield is 11 km across).',
        'Strength: Bulgarians about 12,000 on the first day, rising to about 30,000 as the reinforcements arrive (sources give up to 32,000). Serbs about 25,000, rising to about 40,000 with the Drina and Morava divisions.',
        'Weapons: the Serbs had the better rifle (Mauser-Milovanović M1880); the Bulgarians had the Russian Berdan II but modern steel Krupp guns, against Serbian La Hitte muzzle-loaders. Both used black powder, hence the smoke.',
        'The Bulgarian regiment names in the line are representative: the sources name the 1st Sofia, 3rd Bdin, 4th Pleven and 7th Preslav regiments, the 4th Thracian and 2nd Sofia battalions and volunteer detachments at Slivnitsa; the exact placement of each battalion is approximate.',
        'Dates are Gregorian. Bulgaria and Serbia still used the Julian calendar, in which the battle was on 5-7 November.',
        'Casualties are disputed: the sources range from about 1,800 Bulgarian and 2,100 Serbian to 2,300 Bulgarian and 6,800 Serbian killed and wounded.',
      ],
      terrain: {
        width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
        seaLevel: meta.seaLevel, maxSlope: 0.7, trenches: TRENCHES,
      },
      factions: FACTIONS,
      regiments,
      speedFactor: 14,
      damageFactor: 0.68,
      events: [
        { at: 0, text: '17 November 1885, morning. Rain and mist over Slivnitsa. The Serbian Danube and Šumadija divisions face the Bulgarian trenches across the Dragoman road.', sound: 'horn' },
        { at: 35, text: 'Prince Alexander sends three battalions against the Serbian right. They surprise the Danube Division in the mist.', sound: 'cry' },
        { at: 55, text: 'The Šumadija Division attacks the centre. Its La Hitte guns cannot reach the Bulgarian batteries; the Krupp guns can reach them.' },
        { at: 60, text: 'Captain Benderev\'s column arrives from Sofia and heads for the right flank.' },
        { at: 120, text: 'Captain Tantilov brings the 4th Thracian and 2nd Sofia battalions, a militia battalion and a battery along the Sofia road.' },
        { at: 140, text: 'The Serbian Drina Division comes up in reserve behind the Šumadija Division.' },
        { at: 160, text: 'Benderev counterattacks and drives the Danube Division off the heights on the right.', sound: 'cry' },
        { at: D2 - 50, text: '18 November, dawn. Two battalions of the 7th Preslav Regiment arrive after a forced march of 95 km in 32 hours, just in time to reinforce the left.', sound: 'horn' },
        { at: D2, text: 'The Serbs attack along the whole line, hardest against the weaker Bulgarian left.', sound: 'cry' },
        { at: D2 + 40, text: 'More battalions of the Eastern Corps arrive from Plovdiv and Haskovo, brought from the Ottoman border by rail and road.' },
        { at: D2 + 95, text: 'Benderev takes two more mountain positions on the right.' },
        { at: D3 - 115, text: '19 November. Captain Popov\'s three battalions come up from Sofia towards the Visker hills.' },
        { at: D3 - 95, text: 'The Serbian Morava Division, sent round by Tran and Breznik, finally appears in the south-west.' },
        { at: D3 + 10, text: 'The Šumadija and Drina divisions mass against the Bulgarian left near Karnul to break through and join the Morava Division.', sound: 'cry' },
        { at: D3 + 90, text: 'Popov holds the Morava Division in the Visker hills. The flanking move has failed.' },
        { at: D3 + 120, text: 'Prince Alexander orders a counterattack on both flanks.', sound: 'trumpet' },
        { at: END - 60, text: 'The Serbian army falls back towards Dragoman and the border. Only nightfall saves it from collapse.', sound: 'horn' },
      ],
      sideNames: ['Bulgarians', 'Serbs'],
      ambience: 'wind',
      // Only drawn: the numbers of this battle already include them.
      weather: [
        { kind: 'rain', from: 0, to: 95, look: true }, { kind: 'fog', from: 0, to: 60, look: true },
        { kind: 'night', from: D2 - 84, to: D2 - 46, look: true }, { kind: 'night', from: D3 - 150, to: D3 - 112, look: true }, { kind: 'night', from: END - 25, to: END + 60, look: true },
      ],
      timeLimit: { seconds: END, winner: 0, text: 'Night falls on 19 November. The Serbs retreat: Slivnitsa is a Bulgarian victory, and Sofia is saved.' },
      camera: { x: 6400, y: 3600, zoom: 0.16 },
      provinces: PROVINCES,
      armies: [
        { side: 0, name: 'Bulgarian Army', commander: 'Prince Alexander I' },
        { side: 1, name: 'Nišava Army', commander: 'King Milan I' },
      ],
      divisions: DIVISIONS,
      commanders: COMMANDERS_1885,
    };
  };
}

export async function slivnitsa(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('slivnitsa');
  return make()(meta, elevation);
}
