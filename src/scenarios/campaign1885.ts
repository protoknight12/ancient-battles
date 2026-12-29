import type { DivisionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap } from './terrainData';
import { COMMANDERS_1885 } from './slivnitsa';

/*
 * The Serbo-Bulgarian War, 14-28 November 1885: the whole campaign on one map, to show the troop movements.
 * Terrain: Copernicus GLO-90 DEM from Pirot (top left) to Haskovo (bottom right), drawn at 1:250, so one world
 * metre is 250 real metres (terrain.mapScale). Heights are real. x runs east, y south.
 *
 * When Serbia attacked, nearly the whole Bulgarian army stood on the Ottoman border in the south-east, where an
 * Ottoman attack was expected after the union with Eastern Rumelia. It was brought west across the country by
 * the railway (Harmanli - Plovdiv - Sarambey, today Belovo) and then by forced marches over Ihtiman and Vakarel to
 * Sofia and Slivnitsa, arriving battalion by battalion while the Western Corps held the Slivnitsa trenches.
 *
 * Time: one day is 40 seconds; the battle starts on the morning of 14 November. One circle stands for 25 men,
 * drawn at about true size for the 1:250 map, so each army is a block of dots. Ranges and damage are scaled down for the map; the fighting
 * here is only a sketch, see the Slivnitsa battle for the detail. Routes and timings follow the sources;
 * exact positions are approximate.
 */

const DAY = 40;
/** Battle time from a date in November 1885 (Gregorian) and an hour of the day. */
const T = (day: number, hour = 8) => Math.round((day - 14) * DAY + ((hour - 8) / 24) * DAY);

/** Map coordinates from latitude and longitude (the box in public/data/campaign1885.json). */
const ll = (lat: number, lon: number) => ({ x: Math.round((lon - 22.35) * 327.9), y: Math.round((43.3 - lat) * 442.3) });

const P = {
  pirot: ll(43.153, 22.586), pirotHeights: ll(43.14, 22.62), nis: { x: 6, y: 30 },
  tsaribrod: ll(42.996, 22.776), dragoman: ll(42.922, 22.931), slivnitsa: ll(42.852, 23.038),
  sofia: ll(42.698, 23.322), breznik: ll(42.741, 22.904), tran: ll(42.835, 22.652), visker: ll(42.79, 22.99),
  vakarel: ll(42.56, 23.7), ihtiman: ll(42.43, 23.82), belovo: ll(42.21, 24.02), pazardzhik: ll(42.19, 24.33),
  plovdiv: ll(42.15, 24.75), chirpan: ll(42.2, 25.33), haskovo: ll(41.93, 25.555), staraZagora: ll(42.425, 25.635),
  asenovgrad: ll(42.01, 24.87), botevgrad: ll(42.9, 23.79),
};
const off = (p: { x: number; y: number }, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy });

const PER = 25;
const FE = 0.4, FW = Math.PI + 0.4;
// Speeds for order legs, in m/s before the scenario's speedFactor (2): by rail, and forced marches.
const RAIL = 10, FORCED = 3;

function div(name: string, faction: string, unitType: string, men: number, at: { x: number; y: number }, facing: number,
  division: string, orders: OrderChange[], extra: Partial<RegimentDef> = {}): RegimentDef {
  const count = Math.max(12, Math.round(men / PER));
  return {
    name, faction, unitType, count, x: at.x, y: at.y, facing, width: Math.ceil(Math.sqrt(count * 2.5)), spacing: 0.8,
    order: 'defend', menPerUnit: PER, division, orders, ...extra,
  };
}

/** A trench line `half` map metres either side of `at`, a few metres in front of it, facing west. */
function trenchAt(at: { x: number; y: number }, half: number): number[] {
  const fx = Math.cos(FW), fy = Math.sin(FW), c = { x: at.x + fx * 4, y: at.y + fy * 4 };
  return [c.x + fy * half, c.y - fx * half, c.x - fy * half, c.y + fx * half];
}

/** A march leg: go to `to` from time `at` (defend = move there, then hold the position, firing at anything in range). */
const go = (at: number, to: { x: number; y: number }, speed?: number): OrderChange => ({ at, order: 'defend', waypoint: to, speed });

const DIVISIONS: DivisionDef[] = [
  { id: 'bg-hq', name: 'Headquarters', faction: 'bulgaria', commander: 'Prince Alexander I', note: 'The Prince and his chief of staff, Captain Racho Petrov.' },
  { id: 'bg-popov', name: 'Tsaribrod detachment', faction: 'bulgaria', commander: 'Captain Hristo Popov' },
  { id: 'bg-panitsa', name: 'Volunteers', faction: 'bulgaria', commander: 'Captain Kosta Panitsa' },
  { id: 'bg-tantilov', name: 'Sofia battalions', faction: 'bulgaria', commander: 'Captain Petar Tantilov' },
  { id: 'bg-west', name: 'Western Corps', faction: 'bulgaria', commander: 'Major Avram Guchev',
    note: 'The few battalions and volunteer detachments left to watch the Serbian border.' },
  { id: 'bg-east', name: 'Eastern Corps', faction: 'bulgaria', commander: 'Captain Danail Nikolaev',
    note: 'The army on the Ottoman border, mostly former Eastern Rumelian militia, sent west by rail and forced marches.' },
  { id: 'bg-north', name: 'Northern Corps (Vidin, off the map)', faction: 'bulgaria', commander: 'Captain Atanas Uzunov',
    note: 'Defended Vidin on the Danube against the Serbian Timok Army until the ceasefire.' },
  { id: 'sr-danube', name: 'Danube Division', faction: 'serbia', commander: 'General Milutin Jovanović' },
  { id: 'sr-sumadija', name: 'Šumadija Division', faction: 'serbia', commander: 'Colonel Stevan Binički' },
  { id: 'sr-drina', name: 'Drina Division', faction: 'serbia', commander: 'Colonel Jovan Mišković' },
  { id: 'sr-morava', name: 'Morava Division', faction: 'serbia', commander: 'Colonel Petar Topalović' },
  { id: 'sr-cavalry', name: 'Cavalry Brigade', faction: 'serbia', commander: 'Colonel Jovan Praporčetović' },
  { id: 'sr-timok', name: 'Timok Army (Vidin, off the map)', faction: 'serbia', commander: 'General Milojko Lešjanin',
    note: 'Besieged Vidin in the north-west until the ceasefire.' },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'serbia', name: 'Kingdom of Serbia' },
    { id: 'bulgaria', name: 'Principality of Bulgaria' },
    { id: 'rumelia', name: 'Eastern Rumelia' },
    { id: 'ottoman', name: 'Ottoman Empire' },
  ],
  provinces: [
    { name: 'Pirot', region: 'serbia', ...P.pirot },
    { name: 'Nišava Valley', region: 'serbia', x: 22, y: 40 },
    { name: 'Lužnica', region: 'serbia', x: 40, y: 150 },
    { name: 'Vlasina', region: 'serbia', x: 35, y: 260 },
    { name: 'Tsaribrod', region: 'bulgaria', ...P.tsaribrod },
    { name: 'Dragoman', region: 'bulgaria', ...P.dragoman },
    { name: 'Slivnitsa', region: 'bulgaria', ...P.slivnitsa },
    { name: 'Breznik', region: 'bulgaria', ...P.breznik },
    { name: 'Tran', region: 'bulgaria', ...P.tran },
    { name: 'Sofia', region: 'bulgaria', ...P.sofia },
    { name: 'Radomir', region: 'bulgaria', ...ll(42.545, 22.96) },
    { name: 'Kyustendil', region: 'bulgaria', ...ll(42.284, 22.691) },
    { name: 'Samokov', region: 'bulgaria', ...ll(42.34, 23.56) },
    { name: 'Dupnitsa', region: 'bulgaria', ...ll(42.26, 23.12) },
    { name: 'Ihtiman', region: 'bulgaria', ...P.ihtiman },
    { name: 'Orhaniye', region: 'bulgaria', ...P.botevgrad },
    { name: 'Berkovitsa', region: 'bulgaria', ...ll(43.24, 23.13) },
    { name: 'Balkan Passes', region: 'bulgaria', ...ll(43.1, 23.95) },
    { name: 'Pazardzhik', region: 'rumelia', ...P.pazardzhik },
    { name: 'Sarambey', region: 'rumelia', ...P.belovo },
    { name: 'Plovdiv', region: 'rumelia', ...P.plovdiv },
    { name: 'Stanimaka', region: 'rumelia', ...P.asenovgrad },
    { name: 'Karlovo', region: 'rumelia', ...ll(42.64, 24.81) },
    { name: 'Kazanlak', region: 'rumelia', ...ll(42.62, 25.4) },
    { name: 'Chirpan', region: 'rumelia', ...P.chirpan },
    { name: 'Stara Zagora', region: 'rumelia', ...P.staraZagora },
    { name: 'Haskovo', region: 'rumelia', ...P.haskovo },
    { name: 'Batak', region: 'rumelia', ...ll(41.94, 24.22) },
    { name: 'Gorna Dzhumaya', region: 'ottoman', ...ll(42.02, 23.1) },
    { name: 'Razlog', region: 'ottoman', ...ll(41.88, 23.47) },
  ],
  wiggle: 6,
};

export async function campaign1885(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('campaign1885');
  const mapScale = meta.mapScale ?? 250;
  const sl = P.slivnitsa;

  const regiments: RegimentDef[] = [
    // ------------------------------------------------ Bulgaria: the Western Corps, thin on the ground
    div('Tsaribrod detachment', 'bulgaria', 'bulgarian-infantry', 1500, P.tsaribrod, FW, 'bg-popov', [
      go(T(15, 4), off(P.dragoman, 4, 0)), go(T(16, 6), off(sl, -2, -14)), go(T(19, 2), off(P.visker, 8, 2), FORCED),
      go(T(20, 6), off(P.breznik, -6, 0)), go(T(24, 12), off(P.tran, 6, 0)), go(T(26, 8), off(P.pirot, 14, 30)),
    ]),
    div('Tran detachment', 'bulgaria', 'bulgarian-volunteer', 1000, P.tran, FW, 'bg-panitsa', [
      go(T(15, 6), off(P.breznik, 4, 0)), go(T(17, 6), off(P.visker, 12, 6)), go(T(20, 12), off(P.breznik, -4, 4)),
      go(T(25, 8), off(P.tran, 2, 2)),
    ]),
    div('Slivnitsa position', 'bulgaria', 'bulgarian-infantry', 7500, off(sl, 3, 0), FW, 'bg-west', [
      go(T(20, 8), off(P.dragoman, 8, 6)), go(T(23, 8), off(P.tsaribrod, 8, 4)), go(T(25, 20), off(P.pirot, 30, 10)),
      { at: T(26, 14), order: 'advance', target: 'Šumadija Division' }, { at: T(27, 10), order: 'advance', target: 'Šumadija Division' },
    ], { width: 20 }),
    div('Slivnitsa batteries', 'bulgaria', 'krupp-gun', 800, off(sl, 9, 0), FW, 'bg-west', [
      go(T(20, 14), off(P.dragoman, 14, 8)), go(T(23, 14), off(P.tsaribrod, 14, 6)), go(T(26, 0), off(P.pirot, 40, 14)),
    ], { spacing: 1.5 }),
    div('Sofia garrison', 'bulgaria', 'bulgarian-infantry', 2500, P.sofia, FW, 'bg-tantilov', [
      go(T(16, 12), off(sl, 6, -4), FORCED), go(T(18, 20), off(P.visker, 4, -4), FORCED),
      go(T(20, 8), off(P.breznik, -2, -6)), go(T(24, 0), off(P.tran, 0, -10)), go(T(26, 0), off(P.pirot, 20, 38)),
      { at: T(26, 12), order: 'advance', target: 'Drina Division' },
    ]),
    { name: 'Prince Alexander\'s escort', faction: 'bulgaria', unitType: 'hussar', count: 30, x: P.sofia.x + 4, y: P.sofia.y, facing: FW, width: 10, spacing: 0.8,
      order: 'defend', menPerUnit: PER, division: 'bg-hq',
      // The Prince left Plovdiv and reached Slivnitsa on the evening of 16 November.
      orders: [go(T(16, 12), off(sl, 12, 4), FORCED), go(T(21, 0), off(P.dragoman, 16, 6)), go(T(24, 0), off(P.tsaribrod, 16, 4)), go(T(26, 6), off(P.pirot, 32, 22))] },

    // ------------------------------------------------ Bulgaria: the Eastern Corps, from the Ottoman border
    div('Plovdiv battalions', 'bulgaria', 'bulgarian-infantry', 6000, off(P.asenovgrad, 0, 20), FW, 'bg-east', [
      go(T(14, 10), P.plovdiv, FORCED), go(T(14, 22), P.belovo, RAIL), go(T(15, 6), P.vakarel, FORCED), go(T(16, 4), P.sofia, FORCED),
      go(T(16, 14), off(sl, 4, 10), FORCED), go(T(20, 10), off(P.dragoman, 6, 12)), go(T(23, 10), off(P.tsaribrod, 6, 10)),
      go(T(25, 16), off(P.pirot, 28, 18)), { at: T(26, 14), order: 'advance', target: 'Drina Division' },
      { at: T(27, 10), order: 'advance', target: 'Drina Division' },
    ]),
    div('Haskovo battalions', 'bulgaria', 'bulgarian-infantry', 8000, off(P.haskovo, -10, 10), FW, 'bg-east', [
      go(T(14, 12), off(P.plovdiv, 6, 4), RAIL), go(T(15, 2), off(P.belovo, 4, 2), RAIL), go(T(15, 12), off(P.vakarel, 4, 2), FORCED),
      go(T(16, 12), off(P.sofia, 4, 2), FORCED), go(T(17, 2), off(sl, 5, -10), FORCED), go(T(20, 4), off(P.dragoman, 4, -6)),
      go(T(23, 4), off(P.tsaribrod, 4, -6)), go(T(25, 10), off(P.pirot, 26, 2)), { at: T(26, 14), order: 'advance', target: 'Danube Division' },
      { at: T(27, 9), order: 'advance', target: 'Danube Division' },
    ]),
    div('Stara Zagora battalions', 'bulgaria', 'bulgarian-infantry', 5000, P.staraZagora, FW, 'bg-east', [
      go(T(14, 14), P.chirpan, FORCED), go(T(15, 12), off(P.plovdiv, -4, 6), FORCED), go(T(16, 0), off(P.belovo, -2, 6), RAIL),
      go(T(16, 8), off(P.vakarel, -2, 6), FORCED), go(T(17, 8), off(P.sofia, -2, 6), FORCED), go(T(17, 22), off(sl, 8, 16), FORCED),
      go(T(20, 16), off(P.dragoman, 10, 16)), go(T(23, 16), off(P.tsaribrod, 10, 14)), go(T(26, 2), off(P.pirot, 36, 30)),
      { at: T(26, 16), order: 'advance', target: 'Morava Division' },
    ]),
    div('Battalions from northern Bulgaria', 'bulgaria', 'bulgarian-infantry', 4000, ll(43.29, 23.95), FW, 'bg-east', [
      go(T(16, 8), P.botevgrad, FORCED), go(T(17, 12), off(P.sofia, 2, -6), FORCED), go(T(18, 4), off(sl, 10, -18), FORCED),
      go(T(20, 20), off(P.dragoman, 2, -12)), go(T(23, 20), off(P.tsaribrod, 2, -12)), go(T(26, 4), off(P.pirot, 22, -10)),
    ], { arrive: T(15, 20) }),

    // ------------------------------------------------ Serbia: the Nišava Army
    div('Danube Division', 'serbia', 'serbian-infantry', 7500, off(P.tsaribrod, -36, -16), FE, 'sr-danube', [
      go(T(14, 12), off(P.tsaribrod, -2, -6)), go(T(15, 14), off(P.dragoman, -6, -8)), go(T(16, 14), off(sl, -16, -12)),
      go(T(17, 8), off(sl, -11, -10)), go(T(19, 20), off(P.dragoman, -6, -8)), go(T(21, 18), off(P.tsaribrod, -6, -6)),
      go(T(24, 0), off(P.pirot, 12, 0)), go(T(27, 18), P.nis),
    ]),
    div('Šumadija Division', 'serbia', 'serbian-infantry', 10000, off(P.tsaribrod, -40, 8), FE, 'sr-sumadija', [
      go(T(14, 12), off(P.tsaribrod, -6, 8)), go(T(15, 16), off(P.dragoman, -8, 6)), go(T(16, 16), off(sl, -16, 0)),
      go(T(17, 8), off(sl, -10, 0)), go(T(19, 22), off(P.dragoman, -8, 4)), go(T(21, 20), off(P.tsaribrod, -8, 4)),
      go(T(24, 4), off(P.pirot, 10, 10)), go(T(27, 16), off(P.nis, 4, 8)),
    ]),
    div('Šumadija Division artillery', 'serbia', 'la-hitte-gun', 1000, off(P.tsaribrod, -46, 8), FE, 'sr-sumadija', [
      go(T(14, 16), off(P.tsaribrod, -14, 8)), go(T(16, 0), off(P.dragoman, -14, 6)), go(T(17, 0), off(sl, -22, 0)),
      go(T(19, 20), off(P.dragoman, -14, 4)), go(T(21, 22), off(P.tsaribrod, -14, 4)), go(T(24, 6), off(P.pirot, 2, 10)), go(T(27, 14), off(P.nis, 2, 14)),
    ], { spacing: 1.5 }),
    div('Drina Division', 'serbia', 'serbian-infantry', 7500, off(P.pirot, 0, 4), FE, 'sr-drina', [
      go(T(15, 0), off(P.tsaribrod, -12, 0)), go(T(16, 10), off(P.dragoman, -14, 2)), go(T(17, 12), off(sl, -16, 10)),
      go(T(19, 2), off(sl, -12, 14)), go(T(19, 22), off(P.dragoman, -12, 10)), go(T(22, 0), off(P.tsaribrod, -12, 10)),
      go(T(24, 8), off(P.pirotHeights, 4, 16)), go(T(27, 18), off(P.nis, 8, 18)),
    ]),
    div('Morava Division', 'serbia', 'serbian-infantry', 7500, off(P.tran, -40, 0), FE, 'sr-morava', [
      go(T(14, 14), off(P.tran, -6, 0)), go(T(16, 12), off(P.breznik, -6, 0)), go(T(18, 20), off(P.visker, -8, 4)),
      go(T(20, 0), off(P.breznik, -14, -2)), go(T(22, 12), off(P.tran, -10, 0)), go(T(24, 12), off(P.pirot, 0, 32)), go(T(27, 20), off(P.nis, 0, 30)),
    ]),
    { name: 'Serbian cavalry brigade', faction: 'serbia', unitType: 'hussar', count: 60, x: P.tsaribrod.x - 30, y: P.tsaribrod.y + 20, facing: FE, width: 12, spacing: 0.8,
      order: 'defend', menPerUnit: PER, division: 'sr-cavalry',
      orders: [go(T(15, 0), off(P.tsaribrod, -4, 18)), go(T(16, 18), off(sl, -24, 16)), go(T(19, 22), off(P.dragoman, -14, 16)),
        go(T(22, 0), off(P.tsaribrod, -16, 16)), go(T(24, 0), off(P.pirot, -6, 20)), go(T(27, 14), off(P.nis, -2, 20))] },
  ];

  return {
    id: 'campaign1885',
    title: 'The Serbo-Bulgarian War: the campaign',
    date: '14-28 November 1885',
    description:
      'On 14 November 1885 King Milan of Serbia declares war on Bulgaria, two months after Bulgaria\'s union with Eastern Rumelia. ' +
      'Almost the whole Bulgarian army is on the Ottoman border in the far south-east. Watch it race across the country by rail and forced marches ' +
      'to Slivnitsa, where the Western Corps holds the road to Sofia, and then drive the Serbs back over the border to Pirot.',
    notes: [
      'One circle stands for {men}. One day passes every 40 seconds. The map is drawn at 1:250 and the soldiers at about true size, so each army is a block of small dots: zoom in to see them.',
      'The fighting on this map is only a sketch: ranges and damage are scaled down. Play "Slivnitsa (1885)" for the battle itself.',
      'Casualties in the whole war are given as about 550 killed and 4,200 wounded for Bulgaria, and about 770 killed and 4,600 wounded for Serbia.',
      'The redeployment: battalions from the Ottoman border went by the railway from Harmanli and Haskovo through Plovdiv to Sarambey (today Belovo), the end of the line, then marched over Ihtiman and Vakarel to Sofia. One regiment covered 95 km in 32 hours.',
      'The Serbian Timok Army besieged Vidin in the north-west, off this map, until the ceasefire; Captain Atanas Uzunov held the town.',
      'Strengths: Serbia about 60,000 in all (about 40,000 in the Nišava Army shown here), Bulgaria about 50,000. Dates are Gregorian; Bulgaria and Serbia then used the Julian calendar, 12 days behind.',
      'Austria-Hungary stopped the Bulgarian advance on 28 November by threatening to enter the war. The Treaty of Bucharest (3 March 1886) restored the pre-war border, but the union of Bulgaria was saved.',
    ],
    terrain: {
      width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
      seaLevel: meta.seaLevel, maxSlope: 0.45, mapScale,
      // The Slivnitsa trenches (see the Slivnitsa battle for the detailed line).
      // Popov's men held the right of the line, Panitsa's volunteers the Visker heights on the left.
      trenches: [trenchAt(off(sl, 3, 0), 11), trenchAt(off(sl, -2, -14), 8), trenchAt(off(P.visker, 12, 6), 7)],
    },
    factions: [
      { id: 'bulgaria', name: 'Principality of Bulgaria', color: '#2f7a3d', flag: 'bulgaria', side: 0 },
      { id: 'serbia', name: 'Kingdom of Serbia', color: '#2c4f96', flag: 'serbia', side: 1 },
    ],
    regiments,
    speedFactor: 2,
    rangeFactor: 1 / 30,
    damageFactor: 0.08,
    spriteScale: 0.15,
    events: [
      { at: T(14, 8), text: '14 November 1885. Serbia declares war. Four Serbian divisions cross the border towards Sofia; a fifth army marches on Vidin in the north.', sound: 'horn' },
      { at: T(14, 10), text: 'The Bulgarian army is on the Ottoman border, over 300 km away. Prince Alexander orders it west by rail and on foot.' },
      { at: T(14, 20), text: 'Trains carry battalion after battalion from Haskovo and Plovdiv to Sarambey, the end of the railway.' },
      { at: T(15, 4), text: '15 November. Captain Popov\'s detachment fights a delaying action at Tsaribrod, then falls back on the Dragoman pass.' },
      { at: T(15, 12), text: 'From Sarambey the battalions march day and night over Ihtiman and Vakarel to Sofia.' },
      { at: T(16, 8), text: '16 November. The Serbs reach the Slivnitsa position. Major Guchev\'s men wait in their trenches.' },
      { at: T(16, 20), text: 'The first battalions from the south reach Slivnitsa. Prince Alexander arrives that evening.' },
      { at: T(17, 8), text: '17 November: the Battle of Slivnitsa begins. Reinforcements keep arriving during the three days of fighting.', sound: 'cry' },
      { at: T(18, 20), text: 'The Morava Division, coming round through Breznik, threatens the Bulgarian left. Battalions from Sofia march to the Visker hills to stop it.' },
      { at: T(19, 20), text: '19 November, evening. Beaten at Slivnitsa, the Serbian army falls back towards the border.', sound: 'horn' },
      { at: T(22, 8), text: '22 November. The Bulgarians retake the Dragoman pass.' },
      { at: T(24, 8), text: '24 November. Tsaribrod is retaken; the Serbs are back in Serbia. The Bulgarians follow them over the border.' },
      { at: T(26, 8), text: '26 November: the Battle of Pirot. The Bulgarians attack the Serbian positions around the town.', sound: 'cry' },
      { at: T(27, 8), text: '27 November. Prince Alexander leads the final attack himself. The Serbs abandon Pirot and fall back towards Niš.', sound: 'trumpet' },
      { at: T(28, 0), text: '28 November. Austria-Hungary threatens to enter the war if the Bulgarians go on. A ceasefire is signed.', sound: 'horn' },
    ],
    sideNames: ['Bulgarians', 'Serbs'],
    ambience: 'wind',
    timeLimit: { seconds: T(28, 8), winner: 0, text: 'The ceasefire of 28 November ends the war. Bulgaria has won, and its union with Eastern Rumelia stands.' },
    camera: { x: 560, y: 320, zoom: 1.3 },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'Bulgarian Army', commander: 'Prince Alexander I' },
      { side: 1, name: 'Serbian Army (Nišava Army)', commander: 'King Milan I' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS_1885,
  };
}
