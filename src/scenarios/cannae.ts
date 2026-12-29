import type { BuildingDef, CommanderDef, DivisionDef, FactionDef, OrderChange, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap, type HeightmapMeta } from './terrainData';

/*
 * Cannae, 2 August 216 BC. Terrain: Copernicus 30 m DEM, 8 m cells, drawn at 1:4 (one metre here is four real ones).
 * The river is carved in along old channel marks by tools/build_terrain.py. Numbers from Polybius 3.107-117.
 * x runs east, y south. Everything is placed in the battle's own frame: `f` metres north-east of the middle
 * (the Roman side), `r` metres south-east of it (towards the hill), with the river at about r = -300.
 */

const PER = 50;
const O = { x: 1235, y: 845 };
const DIR = Math.atan2(-0.67, 0.74); // the way Hannibal's army faces: down the river, north-east
const at = (f: number, r: number) => ({ x: O.x + f * Math.cos(DIR) - r * Math.sin(DIR), y: O.y + f * Math.sin(DIR) + r * Math.cos(DIR) });

function unit(side: 0 | 1, name: string, type: string, men: number, f: number, r: number, files: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  const horse = /cavalry|numidian/.test(type);
  return {
    name, faction: side ? 'rome' : 'carthage', unitType: type, count: Math.round(men / PER), ...at(f, r), facing: side ? DIR + Math.PI : DIR,
    width: files, spacing: horse ? 3 : 2.2, menPerUnit: PER, order: 'hold', ...extra,
  };
}

const FACTIONS: FactionDef[] = [
  { id: 'carthage', name: 'Carthage', color: '#a8557c', flag: 'carthage', side: 0 },
  { id: 'rome', name: 'Rome and its allies', color: '#c0392b', flag: 'rome', side: 1 },
];

const COMMANDERS: CommanderDef[] = [
  { name: 'Hannibal Barca', title: 'Carthaginian commander', life: '247 - c. 183 BC',
    bio: 'He had crossed the Alps in 218 BC and beaten the Romans at the Trebia and at Lake Trasimene. At Cannae he stood with the Gauls and Iberians in the centre, where the danger was greatest.',
    fate: 'Won. He stayed in Italy for thirteen more years without taking Rome.' },
  { name: 'Mago Barca', title: 'Brother of Hannibal', life: 'died about 203 BC', bio: 'He held the centre together with Hannibal.',
    fate: 'Carried the news to Carthage and poured out the gold rings of the dead Roman nobles before its senate, says Livy.' },
  { name: 'Hasdrubal', title: 'Commander of the heavy cavalry',
    bio: 'An officer of Hannibal, not his brother of the same name. He broke the Roman horse by the river, rode behind the whole Roman army, and struck two more times.' },
  { name: 'Hanno', title: 'Commander of the Numidians', bio: 'Named by Polybius. Livy says that Maharbal led this wing.' },
  { name: 'Maharbal', title: 'Cavalry officer',
    bio: 'Livy tells that he wanted to ride for Rome at once, and told Hannibal: "You know how to win, but not how to use a victory."' },
  { name: 'Lucius Aemilius Paullus', title: 'Consul', life: 'died 216 BC',
    bio: 'He led the Roman horse on the right wing, by the river, and rode to the centre when that was lost.', fate: 'Killed in the battle.' },
  { name: 'Gaius Terentius Varro', title: 'Consul',
    bio: 'He held the command that day and chose to fight. Roman writers put the blame on him; he led the allied horse on the left.',
    fate: 'Escaped to Venusia with about 70 riders. The Senate thanked him for not having despaired of the Republic.' },
  { name: 'Gnaeus Servilius Geminus', title: 'Consul of the year before', life: 'died 216 BC', bio: 'He commanded the infantry in the centre.', fate: 'Killed in the battle.' },
  { name: 'Marcus Minucius Rufus', title: 'Former master of the horse', life: 'died 216 BC', bio: 'He had shared the command with Fabius Maximus in 217 BC and served in the centre.', fate: 'Killed in the battle.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'c-centre', name: 'Gauls and Iberians', faction: 'carthage', commander: 'Hannibal Barca', note: 'Their line bulged towards the Romans, and then slowly gave way.' },
  { id: 'c-libya', name: 'Libyans', faction: 'carthage', commander: 'Hannibal Barca', note: 'The best infantry, held back in two columns on the wings.' },
  { id: 'c-left', name: 'Heavy cavalry, by the river', faction: 'carthage', commander: 'Hasdrubal' },
  { id: 'c-right', name: 'Numidians', faction: 'carthage', commander: 'Hanno' },
  { id: 'c-light', name: 'Light troops', faction: 'carthage', commander: '', commanderTitle: 'Name not recorded' },
  { id: 'r-right', name: 'Right wing: Roman cavalry', faction: 'rome', commander: 'Lucius Aemilius Paullus' },
  { id: 'r-centre', name: 'Centre: legions and allies', faction: 'rome', commander: 'Gnaeus Servilius Geminus',
    note: 'Eight Roman legions and as many allied ones, in a line that was much deeper than usual.' },
  { id: 'r-left', name: 'Left wing: allied cavalry', faction: 'rome', commander: 'Gaius Terentius Varro' },
  { id: 'r-light', name: 'Velites', faction: 'rome', commander: '', commanderTitle: 'Name not recorded' },
];

const P = (name: string, region: string, x: number, y: number) => ({ name, region, x, y });
const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'apulia', name: 'Apulia' }, { id: 'field', name: 'Plain of Cannae' }, { id: 'hills', name: 'Hills of Cannae' },
  ],
  provinces: [
    P('Cannae', 'hills', 1330, 1330), P('The Heights', 'hills', 1800, 1350), P('Road to Canusium', 'hills', 1020, 1600),
    P('River Plain', 'field', 1230, 800), P('Lower Plain', 'field', 1650, 520), P('Upper Plain', 'field', 700, 1250),
    P('Left Bank', 'apulia', 700, 550), P('Western Rise', 'apulia', 220, 850), P('Road to the Sea', 'apulia', 1500, 150),
  ],
};

/** Cannae was a ruined grain store on its hill: the Romans had lost it to Hannibal earlier that summer. */
const HOUSES: BuildingDef[] = [[1312, 1322, 0.2], [1332, 1338, 0.5], [1352, 1322, 0.1], [1326, 1360, 0.8], [1360, 1350, 0.3], [1298, 1350, 0.1]]
  .map(([x, y, rot]) => ({ kind: 'house', x, y, w: 11, h: 9, rot }));

const TRAP = 215; // the Libyans turn inward
const BLOCKS = 8; // number of blocks in the Roman centre

export function buildCannae(meta: HeightmapMeta, elevation: Float32Array): Scenario {
  const legions: RegimentDef[] = [];
  for (let i = 0; i < BLOCKS; i++) {
    const r = -168 + i * 48; // from the river (their right) to the hill
    const names = ['1st allied wing, right', '2nd allied wing, right', '1st and 2nd legions', '3rd and 4th legions', '5th and 6th legions', '7th and 8th legions', '1st allied wing, left', '2nd allied wing, left'];
    legions.push(unit(1, names[i], 'legionary', 6875, 118, r, 20, {
      division: 'r-centre', order: 'defend', formation: 'line',
      // Once the ring is closed they stand so tightly packed that few of them can use their weapons.
      orders: [{ at: 55, order: 'advance' }, { at: TRAP + 40, order: 'defend', vigour: 0.3 }, { at: TRAP + 100, order: 'defend', vigour: 0.12 }],
      ...(i === 2 ? { commander: 'Lucius Aemilius Paullus', commanderFalls: true, commanderFallsAt: 300 } : i === 3 ? { commander: 'Gnaeus Servilius Geminus', commanderFalls: true, commanderFallsAt: 330 } : i === 4 ? { commander: 'Marcus Minucius Rufus', commanderFalls: true, commanderFallsAt: 360 } : {}),
    }));
  }
  const centre: RegimentDef[] = [];
  const HOME = -150; // where the line stands once the bulge has been pushed in
  for (let i = 0; i < 8; i++) {
    const r = -157 + i * 45, k = 1 - Math.abs(i - 3.5) / 3.5; // 0 at the ends, 1 in the middle
    const gaul = i % 2 === 0;
    const n = Math.floor(i / 2) + 1;
    const back: OrderChange[] = [
      { at: 90 + i % 2, order: 'defend' },
      { at: 135, order: 'defend', waypoint: at(-62 - 6 * k, r) },
      { at: 180, order: 'defend', waypoint: at(HOME + 40 - 30 * k, r) },
      { at: TRAP + 25, order: 'advance' },
    ];
    centre.push(unit(0, gaul ? `Gauls, band ${n}` : `Iberians, company ${n}`, gaul ? 'gaul' : 'iberian', gaul ? 4000 : 2000, -75 + 55 * k, r, 20, {
      division: 'c-centre', order: 'defend', orders: back,
      ...(i === 4 ? { commander: 'Hannibal Barca' } : i === 3 ? { commander: 'Mago Barca' } : {}),
    }));
  }

  const regiments: RegimentDef[] = [
    ...centre,
    unit(0, 'Libyans, left column', 'libyan', 4000, -150, -205, 14, { division: 'c-libya', order: 'defend', formation: 'phalanx', flank: true,
      orders: [{ at: TRAP, order: 'charge', target: '1st allied wing, right' }] }),
    unit(0, 'Libyans, right column', 'libyan', 4000, -150, 212, 14, { division: 'c-libya', order: 'defend', formation: 'phalanx', flank: true,
      orders: [{ at: TRAP, order: 'charge', target: '2nd allied wing, left' }] }),
    unit(0, 'Hasdrubal\'s horse', 'gallic-cavalry', 6000, -80, -238, 15, { division: 'c-left', commander: 'Hasdrubal', order: 'hold',
      orders: [{ at: 14, order: 'charge', target: 'Roman cavalry' }, { at: 96, order: 'withdraw', waypoint: at(225, -262) },
        { at: 128, order: 'withdraw', waypoint: at(245, 120) }, { at: 188, order: 'charge', target: 'Allied cavalry' }, { at: TRAP + 45, order: 'charge', target: 'Velites, centre' }, { at: TRAP + 85, order: 'charge', target: '5th and 6th legions' }] }),
    unit(0, 'Numidians', 'numidian', 4000, -60, 300, 14, { division: 'c-right', commander: 'Hanno', order: 'hold',
      orders: [{ at: 20, order: 'defend', waypoint: at(35, 305) }, { at: 198, order: 'charge', target: 'Allied cavalry' }, { at: 212, order: 'withdraw', waypoint: at(330, 270) }, { at: TRAP + 70, order: 'charge', target: 'Velites, left' }, { at: TRAP + 120, order: 'charge', target: '1st allied wing, left' }] }),
    unit(0, 'Balearic slingers', 'balearic-slinger', 2000, 12, -40, 20, { division: 'c-light', order: 'skirmish', formation: 'loose', spacing: 4,
      orders: [{ at: 62, order: 'withdraw', waypoint: at(-190, -40) }, { at: 100, order: 'hold' }] }),
    unit(0, 'Javelinmen', 'light-infantry', 6000, 12, 60, 40, { division: 'c-light', order: 'skirmish', formation: 'loose', spacing: 4,
      orders: [{ at: 62, order: 'withdraw', waypoint: at(-190, 60) }, { at: 100, order: 'hold' }, { at: TRAP + 30, order: 'advance' }] }),

    ...legions,
    unit(1, 'Roman cavalry', 'roman-cavalry', 2400, 95, -240, 12, { division: 'r-right', order: 'hold',
      orders: [{ at: 98, order: 'withdraw', waypoint: at(380, -215), leave: true, panic: true }] }),
    unit(1, 'Allied cavalry', 'roman-cavalry', 4000, 95, 285, 16, { division: 'r-left', commander: 'Gaius Terentius Varro', order: 'defend',
      orders: [{ at: 196, order: 'withdraw', waypoint: at(620, 200), leave: true, panic: true }] }),
    ...[-110, 0, 110].map((r, i) => unit(1, ['Velites, right', 'Velites, centre', 'Velites, left'][i], 'velite', 5000, 78, r, 34, {
      division: 'r-light', order: 'skirmish', formation: 'loose', spacing: 3.2,
      orders: [{ at: 58, order: 'withdraw', waypoint: at(185, r) }, { at: 110, order: 'hold' }, { at: TRAP + 40, order: 'defend', vigour: 0.3 }] })),
  ];

  return {
    id: 'cannae',
    title: 'Cannae: the encirclement',
    date: '2 August 216 BC',
    description:
      'Rome has raised the largest army in its history to crush Hannibal in one day. The legions are packed deeper than ever before, to break through the middle by sheer weight. ' +
      'Hannibal has far fewer foot soldiers but better cavalry, and he puts his weakest line where the Romans will push hardest. The more it bends, the deeper the Romans march between his Libyans.',
    notes: [
      'One circle stands for {men}. The map is drawn at a quarter of real size, so that armies of this size fit on a screen. The day is pressed into about eight minutes.',
      'The numbers are those of Polybius: about 80,000 Roman and allied foot and a little over 6,000 horse, against about 40,000 foot and 10,000 horse. 10,000 Romans stayed in the camp and are not shown. Some historians think that the Roman army was much smaller, about 50,000.',
      'Polybius does not give the strength of each people in Hannibal\'s line. The split between Libyans, Gauls and Iberians is a modern estimate.',
      'The river has moved since, and the exact battlefield is disputed. Here the armies stand on the right bank, below the hill of Cannae, with the river on the Roman right as Polybius says.',
      'The Romans wore bronze helmets with tall feathers and carried the long scutum. Most of Hannibal\'s Libyans fought in Roman armour taken at Trasimene.',
      'Livy adds that a hot wind blew dust into the faces of the Romans.',
      'The names of the Roman blocks are made up for the game: the sources do not say which legion stood where.',
    ],
    terrain: { width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation, seaLevel: meta.seaLevel, maxSlope: 0.7, mapScale: meta.mapScale, buildings: HOUSES },
    factions: FACTIONS,
    regiments,
    events: [
      { at: 0, text: '2 August 216 BC. Both armies are drawn up between the river Aufidus and the hill of Cannae.', sound: 'horn' },
      { at: 14, text: 'Hasdrubal throws his Gallic and Iberian horse at the Roman cavalry by the river. There is no room to turn: men drag each other from their horses.', kind: 'source' },
      { at: 58, text: 'The light troops draw back. The legions go forward, shoulder to shoulder.', sound: 'horn' },
      { at: 105, text: 'The Roman cavalry is beaten. The consul Paullus rides to the infantry in the centre.' },
      { at: 135, text: 'Hannibal\'s bulging line gives ground step by step. The Romans crowd forward into the hollow.', sound: 'cry' },
      { at: 165, text: 'Hasdrubal has ridden round behind the Roman army. The allied cavalry sees him coming and flees, and the consul Varro with it.' },
      { at: TRAP, text: 'The Libyans turn inward from both sides. The Romans have marched into a trap.', sound: 'trumpet' },
      { at: TRAP + 45, text: 'Hasdrubal leaves the chase to the Numidians and strikes the legions from behind. The ring is closed.', sound: 'horn' },
      { at: 300, text: 'Paullus falls. Livy tells that he sat wounded on a stone and refused the horse that a tribune offered him.', kind: 'source' },
      { at: 380, text: 'Those inside cannot raise their arms any more. The killing goes on until evening.', kind: 'source' },
    ],
    sideNames: ['Carthage', 'Rome'],
    ambience: 'wind',
    timeLimit: { seconds: 600, winner: 0, text: 'Evening. The largest army Rome ever raised has been destroyed.', enemyBelow: 0.7 },
    camera: { x: O.x + 10, y: O.y, zoom: 1.35, span: [640, 520] },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'Army of Hannibal', commander: 'Hannibal Barca' },
      { side: 1, name: 'Consular armies of Rome', commander: 'Gaius Terentius Varro' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS,
  };
}

export async function cannae(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('cannae');
  return buildCannae(meta, elevation);
}
