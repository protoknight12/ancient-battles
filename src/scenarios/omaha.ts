import { GROUND, type BuildingDef, type CommanderDef, type DivisionDef, type FactionDef, type OrderChange, type ProvinceMapDef, type RegimentDef, type Scenario } from '../sim/types';
import { loadHeightmap, type HeightmapMeta } from './terrainData';

/*
 * Omaha Beach, 6 June 1944, 6:30 to about 14:00. Terrain: Copernicus 30 m DEM, 8 m cells, drawn at 1:2.5 (one metre
 * here is two and a half real ones), with the low-tide beach of H-hour added by tools/build_terrain.py.
 * x runs east, y south; the sea is in the north. Everything is placed along the beach: `x` along the coast, `d` metres
 * seaward of the high-water line (negative = inland). Main source: US Army, Omaha Beachhead (1945).
 */

const PER = 10;
/** Lying on the sand with wet, sanded-up rifles and nothing to aim at, they hardly shoot back. */
const PINNED = 0.15;

const FACTIONS: FactionDef[] = [
  { id: 'usa', name: 'United States', color: '#4f7a3a', flag: 'usa', side: 0 },
  { id: 'germany', name: 'Germany', color: '#7b8490', flag: 'wehrmacht', side: 1 },
];

const COMMANDERS: CommanderDef[] = [
  { name: 'Major General Leonard Gerow', title: 'Commander of V Corps', life: '1888-1972', bio: 'He commanded the whole landing on Omaha Beach, at first from the ship Ancon.' },
  { name: 'Brigadier General Norman Cota', title: 'Assistant commander, 29th Infantry Division', life: '1893-1971',
    bio: 'He landed about 7:30 and walked upright along the sea wall, getting men to blow gaps in the wire and climb the bluffs with him.', fate: 'Survived. He led the first men into Vierville from behind.' },
  { name: 'Colonel Charles Canham', title: 'Commander of the 116th Infantry', life: '1901-1963', bio: 'Shot through the wrist, he went on leading with his arm in a sling.', fate: 'Survived.' },
  { name: 'Captain Taylor Fellers', title: 'Company A, 116th Infantry', life: '1914-1944',
    bio: 'His company from Bedford, Virginia, landed exactly where it should, in front of the strongest guns.', fate: 'Killed in the first minutes, with nearly all the men of his boat.' },
  { name: 'Lieutenant Colonel Max Schneider', title: '5th Ranger Battalion', life: '1912-1959', bio: 'He saw what was happening at Vierville and landed his Rangers further east, where they could get off the beach.', fate: 'Survived.' },
  { name: 'Colonel George Taylor', title: 'Commander of the 16th Infantry', life: '1899-1969',
    bio: 'He told his men: "Two kinds of people are staying on this beach, the dead and those who are going to die. Now let\'s get the hell out of here."', fate: 'Survived.' },
  { name: 'Lieutenant John Spalding', title: 'Platoon leader, Company E, 16th Infantry', life: '1914-1959', bio: 'With about 20 men he climbed the bluff between two strongpoints and took one of them from behind.', fate: 'Survived.' },
  { name: 'Captain Joseph Dawson', title: 'Company G, 16th Infantry', life: '1914-1998', bio: 'He was among the first to reach the top above Easy Red and pushed on to Colleville.', fate: 'Survived.' },
  { name: 'Major General Dietrich Kraiss', title: 'Commander of the 352nd Infantry Division', life: '1889-1944', bio: 'His division had been moved to the coast without Allied headquarters being sure of it.', fate: 'Died of wounds in August 1944.' },
  { name: 'Colonel Ernst Goth', title: 'Commander of the 916th Grenadier Regiment', bio: 'His men held the strongpoints behind the middle of the beach.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'us-116', name: '116th Infantry (29th Division): Dog and Easy Green', faction: 'usa', commander: 'Colonel Charles Canham' },
  { id: 'us-16', name: '16th Infantry (1st Division): Easy Red and Fox', faction: 'usa', commander: 'Colonel George Taylor' },
  { id: 'us-rangers', name: 'Rangers', faction: 'usa', commander: 'Lieutenant Colonel Max Schneider' },
  { id: 'us-tanks', name: '741st and 743rd Tank Battalions', faction: 'usa', commander: '', commanderTitle: 'Name not recorded', note: '27 of the 29 swimming tanks launched off the eastern half sank.' },
  { id: 'us-follow', name: 'Follow-up: 115th and 18th Infantry', faction: 'usa', commander: 'Major General Leonard Gerow' },
  { id: 'us-navy', name: 'Destroyers', faction: 'usa', note: 'They came so close to shore that some touched the bottom.' },
  { id: 'de-west', name: 'Strongpoints of the western draws', faction: 'germany', commander: 'Colonel Ernst Goth', note: 'WN 66 to 74.' },
  { id: 'de-east', name: 'Strongpoints of the eastern draws', faction: 'germany', commander: 'Major General Dietrich Kraiss', note: 'WN 60 to 65.' },
  { id: 'de-res', name: 'Reserves and artillery', faction: 'germany', commander: 'Major General Dietrich Kraiss' },
];

const P = (name: string, region: string, x: number, y: number) => ({ name, region, x, y });
const PROVINCES: ProvinceMapDef = {
  regions: [{ id: 'omaha', name: 'Omaha Beach' }, { id: 'inland', name: 'Calvados' }, { id: 'sea', name: 'English Channel', water: true }],
  provinces: [
    P('Charlie', 'omaha', 230, 340), P('Dog Green', 'omaha', 520, 590), P('Dog White', 'omaha', 760, 735), P('Dog Red', 'omaha', 990, 880),
    P('Easy Green', 'omaha', 1290, 1040), P('Easy Red', 'omaha', 1830, 1260), P('Fox Green', 'omaha', 2400, 1455), P('Fox Red', 'omaha', 2900, 1580),
    P('Vierville-sur-Mer', 'inland', 380, 960), P('Hamel-au-Prêtre', 'inland', 800, 1100), P('Saint-Laurent-sur-Mer', 'inland', 1180, 1560),
    P('The Plateau', 'inland', 1700, 1680), P('Colleville-sur-Mer', 'inland', 2260, 1860), P('Cabourg', 'inland', 2900, 1850),
    P('Off Dog Beach', 'sea', 1100, 400), P('Off Easy Beach', 'sea', 2000, 800), P('Off Fox Beach', 'sea', 2900, 1100),
  ],
};

/** The high-water line, read from the height map: a point `d` metres seaward of it at `x`, and the way inland there. */
function coast(meta: HeightmapMeta, h: Float32Array) {
  const cell = meta.width / (meta.cols - 1);
  const raw = Array.from({ length: meta.cols }, (_, c) => { let r = 0; while (r < meta.rows - 1 && h[r * meta.cols + c] < 2.95) r++; return r * cell; });
  const y = (x: number) => { const c = Math.round(x / cell); let s = 0, n = 0; for (let k = -12; k <= 12; k++) { const v = raw[Math.max(0, Math.min(raw.length - 1, c + k))]; s += v; n++; } return s / n; };
  return (x: number, d: number) => {
    const slope = (y(x + 30) - y(x - 30)) / 60, l = Math.hypot(1, slope);
    return { x: x + (slope / l) * d, y: y(x) - d / l, inland: Math.atan2(1, -slope) };
  };
}

const END = 600;

export function buildOmaha(meta: HeightmapMeta, elevation: Float32Array): Scenario {
  const at = coast(meta, elevation);
  const pt = (x: number, d: number) => { const p = at(x, d); return { x: p.x, y: p.y }; };

  /** A company in its landing craft's place at the edge of the water. */
  const company = (name: string, division: string, men: number, x: number, land: number, orders: OrderChange[], extra: Partial<RegimentDef> = {}): RegimentDef => {
    const p = at(x, 110), n = Math.round(men / PER);
    return { name, faction: 'usa', unitType: 'gi-1944', count: n, x: p.x, y: p.y, facing: p.inland, width: Math.ceil(n / 2), spacing: 4, menPerUnit: PER, order: 'defend', division,
      ...(land > 0 ? { arrive: land } : {}), orders, ...extra };
  };
  /** Across the sand to the shingle, lie there, then up the bluff (or a draw) and inland. */
  const assault = (land: number, x: number, up: number, upX: number, inlandTo: { x: number; y: number }): OrderChange[] => [
    { at: land + 1, order: 'defend', waypoint: pt(x, 5), vigour: PINNED },
    { at: up, order: 'charge', waypoint: pt(upX, -75), vigour: 0.7 },
    { at: up + 75, order: 'advance', waypoint: inlandTo, vigour: 1 },
  ];
  const VIERVILLE = { x: 400, y: 880 }, LAURENT = { x: 1230, y: 1450 }, COLLEVILLE = { x: 2230, y: 1760 }, PLATEAU = { x: 1700, y: 1570 }, CABOURG = { x: 2800, y: 1780 };

  /** A strongpoint: guns and machine guns that rake the beach, and riflemen in trenches. */
  const regiments: RegimentDef[] = [], trenches: number[][] = [], wire: number[][] = [], sandbags: number[][] = [];
  const nest = (n: string, x: number, d: number, aim: number, type = 'mg-nest') => {
    const p = at(x, d);
    const pair = type === 'mg-nest' ? 2 : 1;
    regiments.push({ name: n, faction: 'germany', unitType: type, count: pair, x: p.x, y: p.y, facing: p.inland + Math.PI + aim, width: pair, spacing: 9, order: 'defend', menPerUnit: type === 'casemate' ? 8 : 5, division: x < 1300 ? 'de-west' : 'de-east' });
  };
  const garrison = (n: string, men: number, x: number, d: number, extra: Partial<RegimentDef> = {}) => {
    const p = at(x, d), c = Math.round(men / PER), l = c * 2.2;
    regiments.push({ name: n, faction: 'germany', unitType: 'german-1944', count: c, x: p.x, y: p.y, facing: p.inland + Math.PI, width: c, spacing: 4, order: 'defend', menPerUnit: PER, division: x < 1300 ? 'de-west' : 'de-east', ...extra });
    const a = pt(x - l, d), b = pt(x + l, d);
    trenches.push([a.x, a.y, b.x, b.y]);
  };
  // The strongpoints (Widerstandsnester, WN) from west to east. Draws: D-1 Vierville, D-3 Les Moulins, E-1 Saint-Laurent, E-3 Colleville, F-1.
  const E = -0.9, W = 0.9; // aimed along the beach to the east or west
  garrison('WN 73', 80, 330, -45); nest('WN 73 machine gun', 345, -30, E); nest('WN 74 machine gun', 230, -35, E);
  garrison('WN 72', 60, 440, -22); nest('WN 72, 88 mm gun', 458, -9, E, 'casemate'); nest('WN 72 bunker', 492, -11, 0.2, 'bunker-mg'); nest('WN 72 machine gun', 520, -28, 0);
  garrison('WN 71', 80, 580, -48); nest('WN 71 machine gun', 560, -40, 0); nest('WN 71 second machine gun', 610, -42, 0.3);
  garrison('WN 70', 70, 800, -58); nest('WN 70 machine gun', 815, -52, 0);
  garrison('WN 68', 80, 1060, -52); nest('WN 68 machine gun', 1075, -30, W); nest('WN 68 bunker', 1105, -14, 0, 'bunker-mg');
  garrison('WN 66', 90, 1200, -46); nest('WN 66 machine gun', 1185, -34, 0); nest('WN 66, 50 mm gun', 1165, -10, W, 'casemate');
  garrison('WN 65', 80, 1580, -40); nest('WN 65, 50 mm gun', 1602, -10, W * 0.8, 'casemate'); nest('WN 65 machine gun', 1565, -30, 0);
  garrison('WN 64', 70, 1690, -55); nest('WN 64 machine gun', 1680, -46, 0);
  garrison('WN 62', 130, 2060, -46); nest('WN 62, upper 75 mm gun', 2040, -44, W * 0.8, 'casemate'); nest('WN 62, lower 75 mm gun', 2075, -26, W * 0.7, 'casemate'); nest('WN 62 machine gun', 2020, -40, 0.2); nest('WN 62 second machine gun', 2090, -34, -0.2);
  garrison('WN 61', 60, 2210, -30); nest('WN 61, 88 mm gun', 2225, -9, W, 'casemate'); nest('WN 61 machine gun', 2250, -24, 0); nest('WN 61 bunker', 2275, -14, 0.2, 'bunker-mg');
  garrison('WN 60', 80, 2730, -52); nest('WN 60 machine gun', 2700, -44, 0.4); nest('WN 60 second machine gun', 2745, -44, 0);
  regiments.push(
    { name: 'Reserve, II Battalion 916th', faction: 'germany', unitType: 'german-1944', count: 32, x: 1480, y: 1700, facing: -Math.PI / 2, width: 16, spacing: 4, order: 'defend', menPerUnit: PER, division: 'de-res', commander: 'Colonel Ernst Goth',
      orders: [{ at: 215, order: 'advance', waypoint: { x: 1760, y: 1600 } }] },
    { name: 'Reserve at Colleville', faction: 'germany', unitType: 'german-1944', count: 26, x: 2330, y: 1840, facing: -Math.PI / 2, width: 13, spacing: 4, order: 'defend', menPerUnit: PER, division: 'de-res',
      orders: [{ at: 235, order: 'advance', waypoint: { x: 2200, y: 1690 } }] },
    { name: '352nd Artillery Regiment', faction: 'germany', unitType: 'german-howitzer', count: 8, x: 1950, y: 1930, facing: -Math.PI / 2, width: 8, spacing: 12, order: 'shoot', menPerUnit: 8, division: 'de-res' },
  );

  regiments.push(
    // ------------------------------------------------ 6:30: tanks and the first wave
    { name: '743rd Tank Battalion', faction: 'usa', unitType: 'sherman', count: 16, ...pt(820, 95), facing: at(800, 0).inland, width: 16, spacing: 34, order: 'defend', menPerUnit: 10, division: 'us-tanks',
      orders: [{ at: 4, order: 'defend', waypoint: pt(790, 42), vigour: 0.25 }, { at: 330, order: 'advance', waypoint: LAURENT, vigour: 1 }] },
    { name: '741st Tank Battalion', faction: 'usa', unitType: 'sherman', count: 4, ...pt(2120, 95), facing: at(2120, 0).inland, width: 4, spacing: 40, order: 'defend', menPerUnit: 10, division: 'us-tanks',
      orders: [{ at: 4, order: 'defend', waypoint: pt(2120, 45), vigour: 0.25 }, { at: 330, order: 'advance', waypoint: PLATEAU, vigour: 1 }] },
    company('Company A, 116th', 'us-116', 200, 530, 0, assault(0, 540, 190, 640, VIERVILLE), { commander: 'Captain Taylor Fellers', commanderFalls: true, commanderFallsAt: 20 }),
    company('Company C, 2nd Rangers', 'us-rangers', 70, 330, 8, assault(8, 340, 70, 290, { x: 330, y: 760 })),
    company('Company G, 116th', 'us-116', 200, 960, 0, assault(0, 950, 175, 900, { x: 800, y: 1080 })),
    company('Company F, 116th', 'us-116', 200, 1130, 0, assault(0, 1120, 185, 980, { x: 900, y: 1150 })),
    company('Company E, 116th', 'us-116', 200, 1900, 0, assault(0, 1890, 170, 1860, PLATEAU)),
    company('Company E, 16th', 'us-16', 200, 1830, 0, assault(0, 1820, 80, 1800, PLATEAU), { commander: 'Lieutenant John Spalding' }),
    company('Company F, 16th', 'us-16', 200, 2230, 0, assault(0, 2230, 200, 2300, COLLEVILLE)),
    company('Company L, 16th', 'us-16', 200, 2640, 4, assault(4, 2650, 95, 2640, CABOURG)),
    company('Company I, 16th', 'us-16', 200, 2430, 10, assault(10, 2440, 175, 2450, COLLEVILLE)),
    // ------------------------------------------------ 7:00 to 7:40: the second group of waves
    company('Companies B and D, 116th', 'us-116', 380, 610, 42, assault(42, 620, 205, 680, VIERVILLE)),
    company('Company C, 116th', 'us-116', 200, 760, 52, assault(52, 755, 98, 740, VIERVILLE), { commander: 'Brigadier General Norman Cota' }),
    company('3rd Battalion, 116th', 'us-116', 800, 1360, 58, assault(58, 1360, 128, 1370, LAURENT), { commander: 'Colonel Charles Canham' }),
    company('5th Ranger Battalion', 'us-rangers', 450, 850, 60, assault(60, 860, 104, 850, { x: 620, y: 930 }), { commander: 'Lieutenant Colonel Max Schneider' }),
    company('Company G, 16th', 'us-16', 200, 1960, 38, assault(38, 1950, 88, 1930, COLLEVILLE), { commander: 'Captain Joseph Dawson' }),
    company('Company H, 16th', 'us-16', 180, 2080, 40, assault(40, 2100, 150, 1980, COLLEVILLE)),
    company('1st Battalion, 16th', 'us-16', 800, 1760, 62, assault(62, 1770, 140, 1790, PLATEAU), { commander: 'Colonel George Taylor' }),
    // ------------------------------------------------ from 10:00: fresh regiments
    company('18th Infantry', 'us-follow', 1500, 1690, 215, assault(215, 1660, 262, 1650, PLATEAU), { width: 40 }),
    company('115th Infantry', 'us-follow', 1500, 1500, 240, assault(240, 1510, 290, 1500, LAURENT), { width: 40 }),
    // ------------------------------------------------ the destroyers close in after 8:00
    ...[[640, 'McCook'], [1000, 'Carmick'], [1700, 'Frankford'], [2350, 'Doyle']].map(([x, n]): RegimentDef => {
      const p = at(x as number, 330);
      return { name: `USS ${n}`, faction: 'usa', unitType: 'destroyer', count: 1, x: p.x, y: p.y, facing: p.inland - Math.PI / 2, width: 1, order: 'defend', delay: 150, menPerUnit: 270, division: 'us-navy' };
    }),
  );

  // Craft at the water's edge, obstacles on the sand, the shingle bank, and wire behind it.
  const buildings: BuildingDef[] = [];
  const craft = (x: number, d: number, k: number) => { const p = at(x, d); buildings.push({ kind: 'landing-craft', x: p.x, y: p.y, w: 12, h: 4.4, rot: p.inland + ((k * 7) % 5 - 2) * 0.05 }); };
  [500, 520, 545, 565, 320, 340, 935, 958, 985, 1105, 1128, 1152, 1880, 1902, 1925, 1805, 1828, 1850, 2205, 2230, 2252, 2620, 2642, 2664, 2410, 2432].forEach((x, k) => craft(x, 124 + (k % 3) * 3, k));
  [625, 655, 750, 775, 850, 880, 1330, 1365, 1400, 1960, 2070, 1745, 1770].forEach((x, k) => craft(x, 132 + (k % 3) * 4, k));
  for (let x = 380; x < 2900; x += 60) {
    const [a, b] = [pt(x, 72 + (x % 7) * 2), pt(x + 16, 72 + (x % 5) * 2)];
    wire.push([a.x, a.y, b.x, b.y]); // stakes and steel hedgehogs on the tidal flat
    const [e, f] = [pt(x, 3), pt(x + 54, 3)];
    sandbags.push([e.x, e.y, f.x, f.y]);
    if ((x / 60) % 3 >= 1) { const [i, j] = [pt(x + 4, -5), pt(x + 46, -5)]; wire.push([i.x, i.y, j.x, j.y]); }
  }

  // The villages, and the sunken road that links them; hedges and orchards behind the bluffs.
  const village = (cx: number, cy: number, n: number) => {
    buildings.push({ kind: 'church', x: cx, y: cy, w: 14, h: 9, rot: 0 });
    for (let i = 0; i < n; i++) { const a = i * 2.4, r = 16 + i * 3.6; buildings.push({ kind: 'house', x: cx + Math.cos(a) * r * 1.5, y: cy + Math.sin(a) * r * 0.8, w: 9, h: 7, rot: Math.sin(i * 5) * 0.4 }); }
  };
  village(370, 920, 12); village(1190, 1520, 14); village(2230, 1800, 12);
  const ground = new Uint8Array(meta.cols * meta.rows), cell = meta.width / (meta.cols - 1);
  const road = (pts: number[][]) => pts.slice(1).forEach(([x2, y2], i) => {
    const [x1, y1] = pts[i], l = Math.hypot(x2 - x1, y2 - y1);
    for (let t = 0; t <= l; t += 1.5) { const c = Math.round((x1 + ((x2 - x1) * t) / l) / cell), r = Math.round((y1 + ((y2 - y1) * t) / l) / cell); if (c >= 0 && r >= 0 && c < meta.cols && r < meta.rows) ground[r * meta.cols + c] = GROUND.road; }
  });
  road([[0, 860], [220, 885], [390, 945], [780, 1180], [1160, 1540], [1500, 1690], [1900, 1800], [2240, 1830], [2700, 1890], [3479, 1900]]);
  road([[...Object.values(pt(470, -4))], [440, 780], [390, 945]]);
  road([[...Object.values(pt(1130, -4))], [1080, 1190], [1160, 1540]]);
  road([[...Object.values(pt(2130, -4))], [2110, 1640], [2240, 1830]]);
  for (let k = 0; k < 46; k++) { // small orchards and copses
    const w = 4 + (k * 5) % 6, t = 3 + (k * 3) % 4;
    const cx = 120 + ((k * 733) % 3250), y0 = at(cx, 0).y + 170 + ((k * 397) % 420);
    if (y0 > meta.height - 30 || Math.hypot(cx - 1480, y0 - 1700) < 60) continue;
    for (let r = -t; r <= t; r++) for (let c = -w; c <= w; c++) if ((c / w) ** 2 + (r / t) ** 2 < 0.7 + 0.35 * Math.sin(k + r * 1.7 + c)) {
      const j = (Math.round(y0 / cell) + r) * meta.cols + Math.round(cx / cell) + c;
      if (ground[j] === GROUND.open) ground[j] = GROUND.forest;
    }
  }

  return {
    id: 'omaha',
    title: 'Omaha Beach: D-Day',
    date: '6 June 1944',
    description:
      'Half past six in the morning, low tide. The bombers have missed, most of the swimming tanks have sunk, and the German strongpoints on the bluffs are awake. ' +
      'The first companies have 300 metres of open sand in front of them. Nobody will get off this beach by the roads that the plan names. The way up is between the strongpoints.',
    notes: [
      'One circle stands for {men}; a tank circle for two tanks, a bunker or nest for one of the many machine guns or one gun. The map is drawn at two fifths of real size. More than seven hours are pressed into about ten minutes.',
      'About 34,000 men landed on Omaha Beach that day. The game shows the assault regiments, the Rangers and the first fresh regiments, about 9,000 men.',
      'The Germans numbered their strongpoints. WN stands for Widerstandsnest, "nest of resistance". There were about 15 here, with 8 gun casemates, 35 pillboxes and 85 machine-gun posts.',
      'Dog, Easy and Fox were the names of beach sectors. Most boats were pushed east by the current, so many companies landed in the wrong place.',
      'The shingle bank at the high-water line, a few metres of stones, was the only cover on the beach.',
      'Where each company landed follows the US Army history of 1945. The places are approximate, and the number of men in each strongpoint is an estimate.',
      'Company A of the 116th Infantry lost almost all its men in the first minutes. Of the soldiers from the small town of Bedford, Virginia, about twenty died that day.',
    ],
    terrain: { width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation, seaLevel: meta.seaLevel, maxSlope: 1.4, mapScale: meta.mapScale, trenches, wire, sandbags, buildings, ground },
    factions: FACTIONS,
    regiments,
    rangeFactor: 0.4,
    speedFactor: 1.15,
    damageFactor: 4,
    goals: [{ name: 'Saint-Laurent', side: 0, ...LAURENT, r: 90, seconds: 40 }],
    events: [
      { at: 0, text: '6 June 1944, 6:30. The ramps go down. The machine guns on the bluffs open fire.', sound: 'horn' },
      { at: 20, text: 'Company A lands in front of the Vierville draw. Within minutes almost every man is dead or wounded.' },
      { at: 45, text: '7:00. The second wave finds the first one lying behind the shingle bank, without most of its engineers and radios.' },
      { at: 80, text: 'Lieutenant Spalding leads a few men through the wire and up the bluff between two strongpoints.' },
      { at: 100, text: '7:50. General Cota and the Rangers blow a gap in the wire and climb the bluff under the smoke of burning grass.', sound: 'cry' },
      { at: 128, text: 'Colonel Taylor: "Two kinds of people are staying on this beach, the dead and those who are going to die."', kind: 'source' },
      { at: 150, text: 'The destroyers come within a kilometre of the shore and shell the strongpoints one by one.', sound: 'horn' },
      { at: 190, text: '9:00. About 600 men are on top. From the ships General Bradley sees only smoke, and thinks about giving up the beach.', kind: 'source' },
      { at: 215, text: '10:00. Fresh regiments land in front of the Saint-Laurent draw.' },
      { at: 330, text: '11:30. The Saint-Laurent draw is open. The first vehicles drive off the beach.', sound: 'trumpet' },
    ],
    sideNames: ['Americans', 'Germans'],
    ambience: 'sea',
    timeLimit: { seconds: END, winner: 1, text: 'Afternoon. The Americans have not got off the beach.' },
    camera: { x: 1400, y: 1130, zoom: 0.55 },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'US V Corps', commander: 'Major General Leonard Gerow' },
      { side: 1, name: '352nd Infantry Division', commander: 'Major General Dietrich Kraiss' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS,
  };
}

export async function omaha(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('omaha');
  return buildOmaha(meta, elevation);
}
