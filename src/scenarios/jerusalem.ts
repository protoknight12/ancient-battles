import type { BuildingDef, CommanderDef, DivisionDef, FactionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario, WorkDef } from '../sim/types';
import { loadHeightmap, type HeightmapMeta } from './terrainData';

/*
 * The storming of Jerusalem, 13-15 July 1099. Terrain: Copernicus 30 m DEM, smoothed to take out the modern city,
 * 4 m cells, about 2.8 x 2.4 km. x runs east, y south. The walls follow today's Old City walls on the north, east
 * and west; in the south the 11th-century Fatimid wall left Mount Zion outside, which is where Raymond of Toulouse
 * attacked. Two days are compressed into about ten minutes. Positions are approximate.
 */

const PER = 5;
const N = -Math.PI / 2, S = Math.PI / 2, EAST = 0, WEST = Math.PI;
const g = (x: number, y: number) => ({ x, y });

/** When the northern and southern towers are ordered to the wall. */
const TOWER_NORTH = 150, TOWER_SOUTH = 215;
/** When the storming parties go in behind them. */
const ASSAULT_NORTH = 285, ASSAULT_SOUTH = 380;
const END = 720;

// ------------------------------------------------------------ the walls
const DEFENDERS = 1;
const stone = (a: number[], b: number[]): WorkDef => ({ kind: 'wall', x1: a[0], y1: a[1], x2: b[0], y2: b[1], side: DEFENDERS, hp: 12000 });
const gate = (a: number[], b: number[]): WorkDef => ({ kind: 'gate', x1: a[0], y1: a[1], x2: b[0], y2: b[1], side: DEFENDERS, hp: 2500 });

/** A wall through the corner points, with a 14 m gate in the middle of the legs listed in `gates`. */
function walls(points: number[][], gates: number[]): WorkDef[] {
  const out: WorkDef[] = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    if (!gates.includes(i)) { out.push(stone(a, b)); return; }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = 7 / len;
    const p = [a[0] + (b[0] - a[0]) * (0.5 - k), a[1] + (b[1] - a[1]) * (0.5 - k)];
    const q = [a[0] + (b[0] - a[0]) * (0.5 + k), a[1] + (b[1] - a[1]) * (0.5 + k)];
    out.push(stone(a, p), gate(p, q), stone(q, b));
  });
  return out;
}

const CITY = [
  [776, 1006], [899, 874], [1100, 770], [1228, 752] /* Damascus Gate */, [1440, 640], [1568, 624] /* Herod's Gate */, [1816, 652],
  [1816, 830], [1816, 894] /* St Stephen's (Lions') Gate */, [1788, 1172] /* Golden Gate, long walled up */, [1816, 1471],
  [1523, 1526], [1180, 1528], [1090, 1528] /* Zion Gate */, [927, 1548], [937, 1400], [937, 1330] /* David Gate */,
];
// Gates by the leg that starts at the point of the same index.
const WORKS: WorkDef[] = [
  ...walls(CITY, [3, 5, 7, 12, 15]).map((w) => {
    const y = (w.y1 + w.y2) / 2, x = (w.x1 + w.x2) / 2;
    const place = y > 1460 ? 'south' : x > 1780 ? 'east' : x < 940 && y > 1000 ? 'west' : 'north';
    return { ...w, name: w.kind === 'gate' ? `${place} gate` : `${place} wall of the city` };
  }),
  // The low outer wall in front of the north side, which the ram had to break first.
  { ...stone([1500, 588], [1830, 620]), hp: 2000, name: 'outer wall' },
];

// ------------------------------------------------------------ the city
/** The landmarks, placed as in today's Old City. Al-Aqsa and the Dome of the Rock stand on the Temple Mount. */
const LANDMARKS: BuildingDef[] = [
  { kind: 'dome-of-the-rock', x: 1655, y: 1175, w: 54, h: 54 },
  { kind: 'mosque', x: 1655, y: 1400, w: 58, h: 84 },
  { kind: 'church', x: 1150, y: 1130, w: 92, h: 62 }, // the Holy Sepulchre
  { kind: 'citadel', x: 1010, y: 1405, w: 58, h: 52 }, // the Tower of David
  { kind: 'church', x: 1690, y: 905, w: 44, h: 30 }, // St Anne's
];
/** Ground left open, as x, y, radius: the gates and the lanes the storming parties take, the garrison's posts, and the Temple Mount. */
const OPEN: number[][] = [
  [1650, 745, 95], [1110, 1455, 100], [1020, 1385, 75], [1040, 1300, 60], [940, 965, 70], [1100, 1100, 45],
];

/** Houses in rough blocks along lanes, with a wide street every few blocks. Generated, not a plan of the real city. */
function city(): BuildingDef[] {
  const out = [...LANDMARKS];
  const rnd = (i: number, j: number, k: number) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const inside = (x: number, y: number) => CITY.reduce((c, a, i) => {
    const b = CITY[(i + CITY.length - 1) % CITY.length];
    return (a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !c : c;
  }, false);
  const toWall = (x: number, y: number) => Math.min(...CITY.map((a, i) => {
    const b = CITY[(i + 1) % CITY.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  }));
  const PITCH = 21;
  for (let i = 0; i < 52; i++) for (let j = 0; j < 46; j++) {
    if (i % 4 === 3 || j % 3 === 2) continue; // streets
    if (rnd(i, j, 1) < 0.1) continue; // a court or a garden
    const x = 780 + i * PITCH + (rnd(i, j, 2) - 0.5) * 4, y = 630 + j * PITCH + (rnd(i, j, 3) - 0.5) * 4;
    if (!inside(x, y) || toWall(x, y) < 38) continue;
    if (x > 1560 && y > 1060) continue; // the open platform of the Temple Mount
    if (OPEN.some(([ox, oy, r]) => Math.hypot(x - ox, y - oy) < r)) continue;
    if (LANDMARKS.some((b) => Math.abs(b.x - x) < b.w / 2 + 16 && Math.abs(b.y - y) < b.h / 2 + 16)) continue;
    out.push({ kind: rnd(i, j, 4) < 0.35 ? 'dome-house' : 'house', x, y, w: 13 + rnd(i, j, 5) * 5, h: 13 + rnd(i, j, 6) * 5, rot: (rnd(i, j, 7) - 0.5) * 0.16 });
  }
  return out;
}

// ------------------------------------------------------------ factions and people
const FACTIONS: FactionDef[] = [
  { id: 'lorraine', name: 'Lorraine (Godfrey)', color: '#b8861f', flag: 'lorraine', side: 0 },
  { id: 'normans', name: 'Normandy & Flanders', color: '#a3261f', flag: 'normandy-flanders', side: 0 },
  { id: 'tancred', name: 'Tancred\'s Normans', color: '#2c5c94', flag: 'tancred', side: 0 },
  { id: 'toulouse', name: 'Toulouse (Raymond)', color: '#7a2a52', flag: 'toulouse', side: 0 },
  { id: 'fatimid', name: 'Fatimid garrison', color: '#3b7a4b', flag: 'fatimid', side: DEFENDERS },
];

const COMMANDERS: CommanderDef[] = [
  { name: 'Godfrey of Bouillon', title: 'Duke of Lower Lorraine', life: 'About 1060-1100',
    bio: 'He sold and mortgaged his lands to take the cross in 1096. His siege tower was moved by night to a weaker stretch of the north wall, and he fought from its upper floor.',
    fate: 'Entered the city on 15 July and was chosen its first ruler a week later, refusing the title of king. He died a year later.' },
  { name: 'Raymond of Toulouse', title: 'Count of Toulouse', life: 'About 1041-1105',
    bio: 'The oldest and richest of the crusade\'s leaders. He attacked from Mount Zion in the south, where the defenders opposed him most strongly.',
    fate: 'Took the surrender of the Tower of David and let the Fatimid governor and his men leave for Ascalon.' },
  { name: 'Robert of Normandy', title: 'Duke of Normandy', life: 'About 1051-1134',
    bio: 'Eldest son of William the Conqueror. He camped with the others before the north wall.', fate: 'Went home after the victory at Ascalon in August 1099.' },
  { name: 'Robert of Flanders', title: 'Count of Flanders', life: 'About 1065-1111',
    bio: 'He camped before the north wall beside Godfrey and Robert of Normandy.', fate: 'Returned to Flanders after the crusade.' },
  { name: 'Tancred', title: 'Norman prince from southern Italy', life: 'About 1075-1112',
    bio: 'A nephew of Bohemond. He took Bethlehem on the way and attacked at the north-western corner of the city.',
    fate: 'Took the surrender of people who had fled to the Temple Mount and gave them his banner, but could not stop them being killed.' },
  { name: 'Letold of Tournai', title: 'Knight of Godfrey\'s following',
    bio: 'The chronicles name him as the first man to get from the siege tower onto the wall, followed by his brother Engelbert.',
    fate: 'First on the wall on 15 July 1099.' },
  { name: 'Iftikhar al-Dawla', title: 'Fatimid governor of Jerusalem',
    bio: 'He drove out the Christian inhabitants, poisoned or blocked the wells outside the walls and held the city while a relief army gathered in Egypt.',
    fate: 'Held the Tower of David until Raymond agreed terms, then left for Ascalon with his men.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'godfrey', name: 'North wall: Lorrainers', faction: 'lorraine', commander: 'Godfrey of Bouillon', note: 'The great siege tower and the ram.' },
  { id: 'roberts', name: 'North wall: Normans and Flemings', faction: 'normans', commander: 'Robert of Normandy', note: 'With Robert of Flanders.' },
  { id: 'tancred', name: 'North-west corner', faction: 'tancred', commander: 'Tancred' },
  { id: 'raymond', name: 'Mount Zion: Provençals', faction: 'toulouse', commander: 'Raymond of Toulouse', note: 'The second siege tower.' },
  { id: 'garrison', name: 'Garrison of the city', faction: 'fatimid', commander: 'Iftikhar al-Dawla', note: 'Egyptian troops and townsmen, with about 400 picked horsemen.' },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'north', name: 'Northern Camps' },
    { id: 'city', name: 'Jerusalem' },
    { id: 'zion', name: 'Mount Zion' },
    { id: 'olives', name: 'Kidron & Olivet' },
  ],
  wiggle: 20,
  provinces: [
    { name: 'Camp of Godfrey', region: 'north', x: 1450, y: 300 },
    { name: 'Camp of the Roberts', region: 'north', x: 900, y: 450 },
    { name: 'Camp of Tancred', region: 'north', x: 450, y: 850 },
    { name: 'Jehoshaphat Ridge', region: 'north', x: 2100, y: 380 },
    { name: 'Patriarch\'s Quarter', region: 'city', x: 1100, y: 1020 },
    { name: 'Jewish Quarter of the North-East', region: 'city', x: 1600, y: 800 },
    { name: 'Temple Mount', region: 'city', x: 1650, y: 1260 },
    { name: 'Tower of David', region: 'city', x: 1020, y: 1340 },
    { name: 'South Quarter', region: 'city', x: 1350, y: 1420 },
    { name: 'Mount Zion', region: 'zion', x: 1050, y: 1800 },
    { name: 'Hinnom Valley', region: 'zion', x: 450, y: 1700 },
    { name: 'Siloam', region: 'zion', x: 1800, y: 1950 },
    { name: 'Kidron Valley', region: 'olives', x: 2050, y: 1150 },
    { name: 'Mount of Olives', region: 'olives', x: 2550, y: 1250 },
  ],
};

// ------------------------------------------------------------ regiments
/** A body of `men` men, several ranks deep. */
function co(name: string, faction: string, unitType: string, men: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  const count = Math.max(4, Math.round(men / PER));
  return { name, faction, unitType, count, x, y, facing, width: Math.ceil(count / 6), spacing: 1.3, order: 'defend', menPerUnit: PER, ...extra };
}
/** One siege engine or tower per circle. */
function engine(name: string, faction: string, unitType: string, n: number, x: number, y: number, facing: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  return { name, faction, unitType, count: n, x, y, facing, width: n, spacing: 14, order: 'defend', menPerUnit: 20, ...extra };
}
/** Through the breach by way of the given points, then loose on whoever is nearest. */
const storm = (at: number, ...through: { x: number; y: number }[]): OrderChange[] => [
  ...through.map((waypoint, i): OrderChange => ({ at: at + i * 45, order: 'advance', waypoint })),
  { at: at + through.length * 45 + 15, order: 'charge' },
];

function regiments(): RegimentDef[] {
  const inNorth = g(1650, 720), inSouth = g(1110, 1470);
  return [
    // ------------------------------------------------ north: Godfrey, the two Roberts
    engine('Battering ram', 'lorraine', 'battering-ram', 1, 1652, 520, S, { division: 'godfrey',
      orders: [{ at: 8, order: 'advance' }, { at: TOWER_NORTH - 40, order: 'withdraw', waypoint: g(1760, 450) }] }),
    engine('Godfrey\'s siege tower', 'lorraine', 'siege-tower', 1, 1650, 455, S, { division: 'godfrey', commander: 'Letold of Tournai',
      orders: [{ at: TOWER_NORTH, order: 'advance' }] }),
    engine('Lorraine mangonels', 'lorraine', 'catapult', 3, 1530, 430, S, { division: 'godfrey', order: 'advance' }),
    co('Lorraine crossbowmen', 'lorraine', 'crossbowman', 500, 1660, 470, S, { division: 'godfrey', formation: 'loose', spacing: 3, order: 'skirmish' }),
    co('Godfrey\'s knights', 'lorraine', 'crusader-knight', 400, 1640, 370, S, { division: 'godfrey', commander: 'Godfrey of Bouillon', orders: storm(ASSAULT_NORTH, inNorth) }),
    co('Lorraine foot, first band', 'lorraine', 'crusader-foot', 1400, 1570, 330, S, { division: 'godfrey', orders: storm(ASSAULT_NORTH + 8, inNorth) }),
    co('Lorraine foot, second band', 'lorraine', 'crusader-foot', 1400, 1730, 330, S, { division: 'godfrey', orders: storm(ASSAULT_NORTH + 16, inNorth) }),
    co('Norman knights', 'normans', 'crusader-knight', 300, 1350, 420, S, { division: 'roberts', commander: 'Robert of Normandy', orders: storm(ASSAULT_NORTH + 24, g(1650, 560), inNorth) }),
    co('Flemish knights', 'normans', 'crusader-knight', 250, 1270, 430, S, { division: 'roberts', commander: 'Robert of Flanders', orders: storm(ASSAULT_NORTH + 30, g(1650, 560), inNorth) }),
    co('Norman and Flemish foot', 'normans', 'crusader-foot', 2200, 1300, 340, S, { division: 'roberts', orders: storm(ASSAULT_NORTH + 40, g(1650, 540), inNorth) }),

    // ------------------------------------------------ north-west corner: Tancred
    engine('Tancred\'s tower', 'tancred', 'siege-tower', 1, 640, 840, 0.75, { division: 'tancred', orders: [{ at: TOWER_SOUTH + 40, order: 'advance' }] }),
    engine('Tancred\'s mangonel', 'tancred', 'catapult', 1, 660, 790, 0.75, { division: 'tancred', order: 'advance' }),
    co('Tancred\'s knights', 'tancred', 'crusader-knight', 200, 590, 800, 0.75, { division: 'tancred', commander: 'Tancred', orders: storm(ASSAULT_SOUTH + 20, g(900, 990), g(1100, 1100)) }),
    co('Tancred\'s foot', 'tancred', 'crusader-foot', 800, 540, 760, 0.75, { division: 'tancred', orders: storm(ASSAULT_SOUTH + 30, g(900, 990), g(1100, 1100)) }),

    // ------------------------------------------------ south: Raymond on Mount Zion
    engine('Raymond\'s siege tower', 'toulouse', 'siege-tower', 1, 1130, 1690, N, { division: 'raymond', orders: [{ at: TOWER_SOUTH, order: 'advance' }] }),
    engine('Provençal mangonels', 'toulouse', 'catapult', 3, 1010, 1700, N, { division: 'raymond', order: 'advance' }),
    co('Provençal crossbowmen', 'toulouse', 'crossbowman', 600, 1130, 1670, N, { division: 'raymond', formation: 'loose', spacing: 3, order: 'skirmish' }),
    co('Provençal knights', 'toulouse', 'crusader-knight', 450, 1140, 1760, N, { division: 'raymond', commander: 'Raymond of Toulouse', orders: storm(ASSAULT_SOUTH, inSouth) }),
    co('Provençal foot, first band', 'toulouse', 'crusader-foot', 2000, 1040, 1790, N, { division: 'raymond', orders: storm(ASSAULT_SOUTH + 8, inSouth) }),
    co('Provençal foot, second band', 'toulouse', 'crusader-foot', 1800, 1230, 1800, N, { division: 'raymond', orders: storm(ASSAULT_SOUTH + 20, inSouth) }),

    // ------------------------------------------------ the garrison
    engine('Wall towers, north', 'fatimid', 'tower', 3, 1650, 668, N, { division: 'garrison', spacing: 90, orders: [{ at: ASSAULT_SOUTH + 120, order: 'surrender' }] }),
    engine('Wall towers, south', 'fatimid', 'tower', 3, 1120, 1496, S, { division: 'garrison', spacing: 100, orders: [{ at: ASSAULT_SOUTH + 120, order: 'surrender' }] }),
    engine('Stone throwers, north', 'fatimid', 'catapult', 2, 1620, 730, N, { division: 'garrison' }),
    engine('Stone throwers, south', 'fatimid', 'catapult', 1, 1120, 1440, S, { division: 'garrison' }),
    co('Archers of the north wall', 'fatimid', 'fatimid-archer', 700, 1650, 690, N, { division: 'garrison', formation: 'loose', spacing: 3, width: 60 }),
    co('Spearmen of the north wall', 'fatimid', 'fatimid-infantry', 900, 1650, 745, N, { division: 'garrison' }),
    co('North-western wall guard', 'fatimid', 'fatimid-infantry', 500, 940, 960, -2.3, { division: 'garrison' }),
    co('Archers of the south wall', 'fatimid', 'fatimid-archer', 600, 1120, 1505, S, { division: 'garrison', formation: 'loose', spacing: 3, width: 50 }),
    co('Spearmen of the south wall', 'fatimid', 'fatimid-infantry', 900, 1120, 1465, S, { division: 'garrison' }),
    co('Townsmen on the Temple Mount', 'fatimid', 'fatimid-infantry', 800, 1650, 1250, N, { division: 'garrison', orders: [{ at: ASSAULT_SOUTH + 150, order: 'surrender' }] }),
    co('Egyptian horse', 'fatimid', 'fatimid-cavalry', 400, 1040, 1300, WEST, { division: 'garrison', commander: 'Iftikhar al-Dawla',
      orders: [{ at: ASSAULT_SOUTH + 140, order: 'withdraw', waypoint: g(150, 1350), leave: true }] }),
    co('Tower of David garrison', 'fatimid', 'fatimid-infantry', 300, 975, 1370, EAST, { division: 'garrison',
      orders: [{ at: ASSAULT_SOUTH + 140, order: 'withdraw', waypoint: g(150, 1380), leave: true }] }),
  ];
}

export function buildJerusalem(meta: HeightmapMeta, elevation: Float32Array): Scenario {
  return {
    id: 'jerusalem',
    title: 'Jerusalem: the storming of the city',
    date: '15 July 1099',
    description:
      'After three years on the road the First Crusade stands before Jerusalem with no time to starve it out: an Egyptian army is coming. ' +
      'With timber brought up from the ships at Jaffa it builds siege towers, a ram and mangonels. Godfrey attacks the north wall and Raymond attacks from Mount Zion.',
    notes: [
      'One circle stands for {men}, or one siege engine, tower or wall turret. Two days of assault are compressed into ten minutes.',
      'The crusaders had about 1,300 knights and 12,500 foot when they arrived; fewer were still fit by July. The garrison is not recorded: a few thousand men with 400 picked Egyptian horse is the usual estimate.',
      'There were no counterweight trebuchets yet: both sides threw stones with man-powered mangonels, drawn here as catapults. The defenders also used fire against the towers, which the game does not show.',
      'The walls follow today\'s Old City except in the south, where the Fatimid wall left Mount Zion outside. The exact places of the towers, gates and camps are approximate.',
      'Heraldry had hardly begun in 1099, so the banners are stand-ins.',
      'The storming was followed by a massacre of Muslims and Jews in the city, which the simulation does not show.',
    ],
    terrain: {
      width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
      seaLevel: meta.seaLevel, maxSlope: 0.75, works: WORKS, buildings: city(),
    },
    factions: FACTIONS,
    regiments: regiments(),
    speedFactor: 2,
    events: [
      { at: 0, text: '14 July 1099. The mangonels open on the walls. In the north the ram is rolled up to the outer wall.', sound: 'horn' },
      { at: TOWER_NORTH, text: 'Godfrey\'s tower, moved by night to a weaker stretch of wall, rolls forward.', sound: 'horn' },
      { at: TOWER_SOUTH, text: 'On Mount Zion Raymond\'s men push their tower towards the south wall.' },
      { at: ASSAULT_NORTH, text: '15 July. Letold of Tournai leaps from the tower onto the wall, and Godfrey\'s knights follow.', sound: 'cry', kind: 'source' },
      { at: ASSAULT_SOUTH, text: 'News of the breach reaches Mount Zion, and the Provençals storm the south wall.', sound: 'trumpet' },
      { at: ASSAULT_SOUTH + 140, text: 'Iftikhar al-Dawla gives up the Tower of David to Raymond and is allowed to leave for Ascalon.', sound: 'horn' },
    ],
    sideNames: ['Crusaders', 'Fatimids'],
    ambience: 'wind',
    timeLimit: { seconds: END, winner: 0, enemyBelow: 0.4, text: 'Jerusalem has fallen to the crusade.' },
    camera: { x: 1420, y: 1050, zoom: 0.55 },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'Army of the First Crusade' },
      { side: 1, name: 'Fatimid garrison', commander: 'Iftikhar al-Dawla' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS,
  };
}

export async function jerusalem(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('jerusalem');
  return buildJerusalem(meta, elevation);
}
