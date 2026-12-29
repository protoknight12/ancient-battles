import type { BuildingDef, CommanderDef, DivisionDef, FactionDef, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap, type HeightmapMeta } from './terrainData';

/*
 * Gaugamela, 1 October 331 BC. Terrain: Copernicus 30 m DEM, 12 m cells, drawn at 1:5 (one metre here is five real ones).
 * Order of battle from Arrian, Anabasis 3.8-15. x runs east, y south. Alexander's army faces east, so his right wing
 * is in the south; the real direction and the exact field are disputed. `f` counts metres east of the middle,
 * `r` metres south of it.
 */

const PER = 50;
const O = { x: 900, y: 800 };
const at = (f: number, r: number) => ({ x: O.x + f, y: O.y + r });
// Arrian: they fought without javelins or manoeuvres in the crush, each man trying to break through for himself (3.15).
const CRUSH = 0.4;
const HORSE = /cavalry|companion|thessalian/;

function unit(faction: 'macedon' | 'persia', name: string, type: string, men: number, f: number, r: number, files: number, extra: Partial<RegimentDef> = {}): RegimentDef {
  return {
    name, faction, unitType: type, count: Math.max(4, Math.round(men / PER)), ...at(f, r), facing: faction === 'macedon' ? 0 : Math.PI,
    width: files, spacing: HORSE.test(type) ? 3 : 2.2, menPerUnit: PER, order: 'hold', ...extra,
  };
}
/** Chariots: one stands for five. */
const chariots = (name: string, n: number, f: number, r: number, go: number, target: string, division: string): RegimentDef => ({
  name, faction: 'persia', unitType: 'scythed-chariot', count: n / 5, ...at(f, r), facing: Math.PI, width: n / 5, spacing: 7, menPerUnit: 5, order: 'hold', division,
  orders: [{ at: go, order: 'charge', target }],
});

const FACTIONS: FactionDef[] = [
  { id: 'macedon', name: 'Macedon and the Greek allies', color: '#3d6fb0', flag: 'macedon', side: 0 },
  { id: 'persia', name: 'Persian Empire', color: '#8c4bb0', flag: 'persia', flagTint: true, side: 1 },
];

const COMMANDERS: CommanderDef[] = [
  { name: 'Alexander the Great', title: 'King of Macedon', life: '356-323 BC',
    bio: 'He was 25. He drew the Persian horse further and further to his right until a gap opened in front of Darius, and then rode into it at the head of his Companions.',
    fate: 'Won, and was soon called King of Asia. He died in Babylon eight years later.' },
  { name: 'Parmenion', title: 'Second in command, left wing', life: 'c. 400-330 BC',
    bio: 'The old general of Alexander\'s father Philip. His wing had to hold against far greater numbers while Alexander attacked.',
    fate: 'Survived. Alexander had him killed the next year, after the trial of his son Philotas.' },
  { name: 'Philotas', title: 'Commander of the Companion cavalry', life: 'died 330 BC', bio: 'Son of Parmenion. He led the Companions under the eyes of the King.', fate: 'Survived; accused of a plot and executed in 330 BC.' },
  { name: 'Cleitus the Black', title: 'Commander of the royal squadron', life: 'died 328 BC', bio: 'He had saved Alexander\'s life at the river Granicus.',
    fate: 'Survived. Alexander killed him in a drunken quarrel three years later.' },
  { name: 'Nicanor', title: 'Commander of the hypaspists', life: 'died 330 BC', bio: 'Another son of Parmenion.' },
  { name: 'Coenus', title: 'Phalanx commander', life: 'died 326 BC', bio: 'His regiment stood at the right end of the phalanx.', fate: 'Wounded by an arrow, says Curtius.' },
  { name: 'Craterus', title: 'Phalanx commander', life: 'died 321 BC', bio: 'He commanded the left end of the phalanx, and the infantry of the left wing.' },
  { name: 'Menidas', title: 'Commander of the mercenary horse', bio: 'He was the first to charge the Persian cavalry on the right.', fate: 'Wounded, says Arrian.' },
  { name: 'Darius III', title: 'Great King of Persia', life: 'c. 380-330 BC',
    bio: 'He had chosen a wide plain and had it levelled for his chariots and cavalry. He stood in the centre, in his own chariot.',
    fate: 'Fled to Media. Bessus had him murdered the next summer.' },
  { name: 'Bessus', title: 'Satrap of Bactria, left wing', life: 'died 329 BC', bio: 'He led the horsemen of the eastern provinces against Alexander himself.',
    fate: 'Escaped, killed Darius and called himself king. Alexander had him executed.' },
  { name: 'Mazaeus', title: 'Satrap of Syria, right wing', life: 'died 328 BC', bio: 'His cavalry brought Parmenion close to defeat.',
    fate: 'Withdrew to Babylon and handed the city over. Alexander made him its governor.' },
];

const DIVISIONS: DivisionDef[] = [
  { id: 'm-king', name: 'Right wing: Companions and hypaspists', faction: 'macedon', commander: 'Alexander the Great' },
  { id: 'm-phalanx', name: 'The phalanx', faction: 'macedon', commander: 'Craterus', commanderTitle: 'Phalanx commander', note: 'Six regiments, each with its own commander. Arrian names Craterus last, on the left.' },
  { id: 'm-guard', name: 'Right flank guard', faction: 'macedon', commander: 'Menidas', note: 'Placed at an angle, to swing out when the Persians rode round the wing.' },
  { id: 'm-left', name: 'Left wing', faction: 'macedon', commander: 'Parmenion' },
  { id: 'm-second', name: 'Second line', faction: 'macedon', commander: '', commanderTitle: 'Name not recorded', note: 'Greek allies and mercenaries, told to face about if the enemy came from behind.' },
  { id: 'p-centre', name: 'Centre: the Great King', faction: 'persia', commander: 'Darius III' },
  { id: 'p-left', name: 'Left wing', faction: 'persia', commander: 'Bessus', note: 'Bactrians, Dahae, Arachosians, Persians, Susians and Cadusians.' },
  { id: 'p-right', name: 'Right wing', faction: 'persia', commander: 'Mazaeus', note: 'Syrians, Medes, Parthians, Sacae, Hyrcanians, Armenians and Cappadocians.' },
  { id: 'p-mass', name: 'Levies behind the centre', faction: 'persia', commander: '', commanderTitle: 'Name not recorded', note: 'Uxians, Babylonians, men of the Red Sea coast.' },
];

const P = (name: string, region: string, x: number, y: number) => ({ name, region, x, y });
const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'west', name: 'Macedonian side' }, { id: 'plain', name: 'Plain of Gaugamela' }, { id: 'hills', name: 'Foothills' },
  ],
  provinces: [
    P('Macedonian Camp', 'west', 250, 800), P('Northern Stream', 'west', 350, 280), P('Southern Meadows', 'west', 350, 1350),
    P('Levelled Ground', 'plain', 1000, 800), P('Karamlesh', 'plain', 1450, 900), P('Northern Fields', 'plain', 1050, 300), P('Southern Fields', 'plain', 1100, 1380),
    P('Road to Arbela', 'hills', 1950, 900), P('Foot of Jebel Maqlub', 'hills', 1850, 250), P('Southern Rise', 'hills', 1900, 1450),
  ],
};

/** Alexander's camp. */
const TENTS: BuildingDef[] = Array.from({ length: 28 }, (_, i) => ({ kind: 'hut' as const, x: 240 + (i % 4) * 16, y: 745 + Math.floor(i / 4) * 17, w: 9, h: 9 }));

const GAP = 132; // the gap opens and Alexander charges
const FLIGHT = 205; // Darius turns his chariot

export function buildGaugamela(meta: HeightmapMeta, elevation: Float32Array): Scenario {
  // The six regiments of the phalanx from right (next to the king) to left, as Arrian lists them.
  const taxeis: [string, string][] = [['Coenus\' regiment', 'Coenus'], ['Perdiccas\' regiment', 'Perdiccas'], ['Meleager\'s regiment', 'Meleager'], ['Polyperchon\'s regiment', 'Polyperchon'], ['Simmias\' regiment', 'Simmias'], ['Craterus\' regiment', 'Craterus']];
  const phalanx = taxeis.map(([name, commander], i) => {
    const r = 52 - i * 34, left = i >= 4;
    return unit('macedon', name, 'phalangite', 2000, -150, r, 14, {
      division: 'm-phalanx', commander, formation: 'phalanx', order: 'defend',
      orders: left
        // Held back by the fight on the left: this is where the line tears open.
        ? [{ at: 6, order: 'defend', waypoint: at(-95 - (i - 4) * 14, r + 30) }, { at: 285, order: 'advance' }]
        : [{ at: 6, order: 'defend', waypoint: at(-70 - i * 6, r + 45) }, { at: GAP + 4, order: 'advance', target: i < 2 ? 'Greek mercenaries of the King' : 'Persian foot guard' }],
    });
  });

  const regiments: RegimentDef[] = [
    unit('macedon', 'Royal squadron', 'companion', 300, -140, 122, 3, { division: 'm-king', commander: 'Cleitus the Black', formation: 'wedge',
      orders: [{ at: 6, order: 'defend', waypoint: at(-60, 172) }, { at: GAP, order: 'charge', target: 'Royal kinsmen' }, { at: FLIGHT + 12, order: 'charge', target: 'Mardian archers' }, { at: 268, order: 'charge', target: 'Parthian and Saka horse' }] }),
    unit('macedon', 'Companion cavalry', 'companion', 1500, -140, 150, 8, { division: 'm-king', commander: 'Alexander the Great', formation: 'wedge',
      orders: [{ at: 6, order: 'defend', waypoint: at(-60, 200) }, { at: GAP, order: 'charge', target: 'Royal kinsmen' }, { at: FLIGHT + 12, order: 'charge', target: 'Mardian archers' }, { at: 268, order: 'charge', target: 'Parthian and Saka horse' }] }),
    unit('macedon', 'Hypaspists', 'hypaspist', 3000, -148, 92, 15, { division: 'm-king', commander: 'Nicanor',
      orders: [{ at: 6, order: 'defend', waypoint: at(-66, 140) }, { at: GAP + 2, order: 'charge', target: 'Persian foot guard' }] }),
    ...phalanx,

    // ---- the right flank guard
    unit('macedon', 'Mercenary horse', 'thessalian', 700, -160, 205, 7, { division: 'm-guard', commander: 'Menidas',
      orders: [{ at: 34, order: 'charge', target: 'Bactrian horse' }] }),
    unit('macedon', 'Lancers and Paeonians', 'thessalian', 1200, -185, 225, 8, { division: 'm-guard', commander: 'Aretes',
      orders: [{ at: 62, order: 'charge', target: 'Bactrian horse' }, { at: 235, order: 'advance' }] }),
    unit('macedon', 'Agrianians and archers', 'agrianian', 2000, -105, 90, 20, { division: 'm-guard', order: 'skirmish', formation: 'loose', spacing: 4,
      orders: [{ at: 8, order: 'defend', waypoint: at(-38, 130) }, { at: 100, order: 'withdraw', waypoint: at(-120, 150) }, { at: 125, order: 'hold' }] }),
    unit('macedon', 'Old mercenaries', 'hoplite', 5000, -205, 195, 20, { division: 'm-guard', commander: 'Cleander', order: 'defend',
      orders: [{ at: 40, order: 'defend', waypoint: at(-120, 255) }, { at: 78, order: 'advance', target: 'Bactrian horse' }] }),

    // ---- the left wing
    unit('macedon', 'Thessalian cavalry', 'thessalian', 2000, -150, -185, 12, { division: 'm-left', commander: 'Parmenion',
      orders: [{ at: 6, order: 'defend', waypoint: at(-125, -160) }, { at: 240, order: 'charge', target: 'Syrian and Median horse' }] }),
    unit('macedon', 'Allied Greek horse', 'thessalian', 1300, -155, -222, 9, { division: 'm-left', commander: 'Erigyius', order: 'defend' }),
    unit('macedon', 'Thracians', 'agrianian', 4000, -175, -255, 20, { division: 'm-left', commander: 'Sitalces', order: 'defend' }),
    unit('macedon', 'Cretan archers', 'persian-archer', 2000, -168, -140, 20, { division: 'm-left', order: 'defend', formation: 'loose', spacing: 3 }),

    unit('macedon', 'Second line, right', 'hoplite', 6000, -235, 60, 30, { division: 'm-second', order: 'defend',
      orders: [{ at: 188, order: 'charge', target: 'Persian and Indian horse' }, { at: 300, order: 'defend' }] }),
    unit('macedon', 'Second line, left', 'hoplite', 6000, -235, -90, 30, { division: 'm-second', order: 'defend',
      orders: [{ at: 178, order: 'charge', target: 'Persian and Indian horse' }, { at: 300, order: 'defend' }] }),

    // ---------------------------------------------------------------- Persia
    unit('persia', 'Royal kinsmen', 'bactrian-cavalry', 1000, 122, 20, 10, { division: 'p-centre', commander: 'Darius III',
      orders: [{ at: FLIGHT, order: 'withdraw', leave: true, waypoint: at(1200, 60), panic: true }] }),
    unit('persia', 'Persian foot guard', 'immortal', 2000, 95, 42, 14, { division: 'p-centre',
      orders: [{ at: FLIGHT + 25, order: 'withdraw', leave: true, waypoint: at(1200, 60), panic: true }] }),
    unit('persia', 'Greek mercenaries of the King', 'hoplite', 2000, 95, 2, 14, { division: 'p-centre', formation: 'phalanx',
      orders: [{ at: FLIGHT + 40, order: 'withdraw', leave: true, waypoint: at(1200, 30) }] }),
    unit('persia', 'Mardian archers', 'persian-archer', 3000, 92, -45, 20, { division: 'p-centre', order: 'shoot',
      orders: [{ at: FLIGHT + 30, order: 'withdraw', leave: true, waypoint: at(1200, -40), panic: true }] }),
    unit('persia', 'Persian and Indian horse', 'persian-cavalry', 1500, 118, -95, 10, { division: 'p-centre',
      orders: [{ at: 152, order: 'withdraw', waypoint: at(-330, -62) }, { at: 226, order: 'charge', target: 'Second line, left', vigour: CRUSH }, { at: 262, order: 'withdraw', leave: true, waypoint: at(1200, -330) }] }),
    chariots('Chariots of the left', 100, 40, 190, 46, 'Hypaspists', 'p-left'),
    chariots('Chariots of the centre', 50, 60, 40, 54, 'Perdiccas\' regiment', 'p-centre'),
    chariots('Chariots of the right', 50, 40, -150, 60, 'Craterus\' regiment', 'p-right'),

    unit('persia', 'Bactrian horse', 'bactrian-cavalry', 6000, 70, 285, 24, { division: 'p-left', commander: 'Bessus',
      orders: [{ at: 24, order: 'advance', target: 'Mercenary horse' }, { at: 60, order: 'charge', vigour: CRUSH }, { at: FLIGHT + 34, order: 'withdraw', leave: true, waypoint: at(1200, 420), panic: true }] }),
    unit('persia', 'Dahae and Arachosian horse', 'persian-cavalry', 3000, 85, 360, 14, { division: 'p-left',
      orders: [{ at: 48, order: 'charge', target: 'Lancers and Paeonians', vigour: CRUSH }, { at: FLIGHT + 40, order: 'withdraw', leave: true, waypoint: at(1200, 470), panic: true }] }),
    unit('persia', 'Persians, Susians and Cadusians', 'kardakes', 12000, 120, 170, 48, { division: 'p-left',
      orders: [{ at: 70, order: 'advance', waypoint: at(60, 330) }, { at: FLIGHT + 45, order: 'withdraw', leave: true, waypoint: at(1200, 250), panic: true }] }),

    unit('persia', 'Syrian and Median horse', 'persian-cavalry', 4000, 80, -240, 18, { division: 'p-right', commander: 'Mazaeus',
      orders: [{ at: 88, order: 'charge', target: 'Thessalian cavalry', vigour: CRUSH }, { at: 318, order: 'withdraw', leave: true, waypoint: at(1200, -330), panic: true }] }),
    unit('persia', 'Parthian and Saka horse', 'bactrian-cavalry', 3000, 90, -300, 14, { division: 'p-right',
      orders: [{ at: 96, order: 'charge', target: 'Allied Greek horse', vigour: CRUSH }, { at: 325, order: 'withdraw', leave: true, waypoint: at(1200, -380), panic: true }] }),
    unit('persia', 'Armenian and Cappadocian horse', 'persian-cavalry', 3000, 75, -365, 14, { division: 'p-right',
      orders: [{ at: 84, order: 'charge', target: 'Thracians', vigour: CRUSH }, { at: 312, order: 'withdraw', leave: true, waypoint: at(1200, -420), panic: true }] }),
    unit('persia', 'Hyrcanians and Albanians', 'kardakes', 8000, 122, -190, 40, { division: 'p-right',
      orders: [{ at: 120, order: 'advance', waypoint: at(0, -200) }, { at: 290, order: 'withdraw', leave: true, waypoint: at(1200, -250), panic: true }] }),

    ...[-130, 0, 130].map((r, i) => unit('persia', ['Levies, right', 'Levies, centre', 'Levies, left'][i], 'persian-levy', 10000, 190, r, 40, { division: 'p-mass',
      orders: [{ at: FLIGHT + 22 + i * 8, order: 'withdraw', leave: true, waypoint: at(1200, r), panic: true }] })),
  ];

  return {
    id: 'gaugamela',
    title: 'Gaugamela: Alexander against Darius',
    date: '1 October 331 BC',
    description:
      'Darius has gathered an army from the whole empire and levelled the plain for his chariots. His line reaches far past both ends of Alexander\'s. ' +
      'Alexander does not march straight at it. He drifts to the right, and the Persian horse drifts with him to stop him, until a gap opens in front of the Great King.',
    notes: [
      'One circle stands for {men}; one chariot for five. The map is drawn at a fifth of real size, and the battle is pressed into about seven minutes.',
      'Arrian gives Alexander 7,000 horse and about 40,000 foot. His number for Darius, a million foot and 40,000 horse, is impossible. Modern estimates run from about 50,000 to 120,000 in all. The game uses about 80,000.',
      'The strength of each people and each regiment is an estimate. The names and the order come from Arrian, who used a Persian list found after the battle.',
      'The place is disputed. The game uses the plain near Karamlesh, east of Mosul in Iraq. The direction in which the armies faced is not certain either.',
      'Fifteen elephants are listed on the Persian side, but no writer tells of them fighting, so they are left out.',
      'The sarissa, the pike of the phalanx, was five to six metres long. The drawing is a little shorter to fit.',
      'The Agrianians, who stopped many of the chariots with their javelins, came from the upper Strymon (Struma) valley, today in western Bulgaria.',
      'Eleven days before, on 20 September, there was an eclipse of the moon. It is why we know the date so well.',
    ],
    terrain: { width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation, seaLevel: meta.seaLevel, maxSlope: 0.7, mapScale: meta.mapScale, buildings: TENTS },
    factions: FACTIONS,
    regiments,
    events: [
      { at: 0, text: '1 October 331 BC. Alexander leads his army out at an angle, towards the right.', sound: 'horn' },
      { at: 26, text: 'Bessus sends his Bactrian horse round Alexander\'s right wing. Menidas rides against them.', sound: 'cry' },
      { at: 48, text: 'The scythed chariots charge. The Agrianians shower them with javelins, and the ranks open lanes to let the rest through.', kind: 'source' },
      { at: 90, text: 'Mazaeus attacks the left wing under Parmenion with thousands of horsemen.', sound: 'horn' },
      { at: GAP, text: 'A gap opens in the Persian line. Alexander forms a wedge and rides straight for Darius.', sound: 'trumpet' },
      { at: 156, text: 'Persian and Indian horsemen break through the torn phalanx, but ride on to the camp instead of turning on its back.', kind: 'source' },
      { at: FLIGHT, text: 'Darius turns his chariot and flees. Arrian says he was the first to run; a Babylonian diary says that his troops deserted him.', sound: 'cry', kind: 'source' },
      { at: 240, text: 'The Persian centre and left fall apart. The Thessalians strike back on the left.' },
      { at: 268, text: 'Alexander gives up the chase to help Parmenion, and meets the Persian horse on its way back: the hardest cavalry fight of the day.', kind: 'source' },
      { at: 325, text: 'Mazaeus hears that the King has fled, and withdraws.' },
    ],
    sideNames: ['Macedonians', 'Persians'],
    ambience: 'wind',
    timeLimit: { seconds: 420, winner: 0, text: 'The Great King has fled, and his army with him. The road to Babylon is open.', enemyBelow: 0.7 },
    camera: { x: O.x, y: O.y, zoom: 1.1, span: [620, 780] },
    provinces: PROVINCES,
    armies: [
      { side: 0, name: 'Army of Alexander', commander: 'Alexander the Great' },
      { side: 1, name: 'Army of the Great King', commander: 'Darius III' },
    ],
    divisions: DIVISIONS,
    commanders: COMMANDERS,
  };
}

export async function gaugamela(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('gaugamela');
  return buildGaugamela(meta, elevation);
}
