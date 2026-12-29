import type { CommanderDef, FactionDef, ProvinceMapDef, Scenario, WorkDef } from '../sim/types';
import { loadHeightmap } from './terrainData';

/*
 * Thermopylae, August 480 BC. Terrain: Copernicus 30 m DEM with the ancient
 * shoreline restored (see tools/build_terrain.py). x runs east, y south.
 * The Middle Gate is the narrows around x = 1350-1650; the Phocian wall is
 * rebuilt at x = 1450 and the low hill just behind it stands in for Kolonos.
 * Forces follow Herodotus 7.202 for the Greeks and modern estimates for the
 * Persian assault waves.
 */

const W = Math.PI, E = 0; // facings

// The old Phocian wall (Herodotus 7.176, 7.208), with its gateway left open.
const WALL: WorkDef[] = [[1450, 868, 1450, 928], [1450, 954, 1450, 1018]].map(([x1, y1, x2, y2]) => ({ kind: 'wall', x1, y1, x2, y2 }));

const greekFactions: FactionDef[] = [
  { id: 'sparta', name: 'Sparta', color: '#a3201c', flag: 'sparta', side: 0 },
  { id: 'arcadia', name: 'Arcadians', color: '#2f6a8f', flag: 'arcadia', side: 0 },
  { id: 'corinth', name: 'Corinth, Phlius & Mycenae', color: '#6b2d73', flag: 'corinth', side: 0 },
  { id: 'thespiae', name: 'Thespiae', color: '#24456e', flag: 'thespiae', side: 0 },
  { id: 'thebes', name: 'Thebes', color: '#c98f2e', flag: 'thebes', side: 0 },
  { id: 'locris', name: 'Opuntian Locris', color: '#1f5a4a', flag: 'locris', side: 0 },
];

/*
 * Provinces: the places the ancient writers name around the pass. Malis and
 * Trachis lie to the west (the Persian camp), Eastern Locris to the east, and
 * the Anopaia path runs over Mount Kallidromos behind the Greeks. Positions
 * are approximate.
 */
const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'malis', name: 'Malis' },
    { id: 'gates', name: 'The Hot Gates' },
    { id: 'locris', name: 'Eastern Locris' },
    { id: 'kallidromos', name: 'Mount Kallidromos' },
    { id: 'gulf', name: 'Malian Gulf', water: true },
  ],
  provinces: [
    { name: 'Anthele', region: 'malis', x: 220, y: 430 },
    { name: 'Phoenix Stream', region: 'malis', x: 680, y: 680 },
    { name: 'Trachinian Cliffs', region: 'malis', x: 380, y: 1250 },
    { name: 'Hot Springs', region: 'gates', x: 1060, y: 860 },
    { name: 'Middle Gate', region: 'gates', x: 1290, y: 935 },
    { name: 'Phocian Wall', region: 'gates', x: 1420, y: 950 },
    { name: 'Kolonos', region: 'gates', x: 1570, y: 950 },
    { name: 'Coast Road', region: 'gates', x: 1880, y: 840 },
    { name: 'Alpenoi Road', region: 'locris', x: 2330, y: 620 },
    { name: 'East Gate', region: 'locris', x: 2780, y: 470 },
    { name: 'Alpenoi', region: 'locris', x: 3230, y: 560 },
    { name: 'Kallidromos Slopes', region: 'kallidromos', x: 1380, y: 1260 },
    { name: 'Kallidromos Heights', region: 'kallidromos', x: 820, y: 1520 },
    { name: 'Anopaia Path', region: 'kallidromos', x: 2250, y: 1330 },
    { name: 'Anopaia Descent', region: 'kallidromos', x: 3020, y: 1180 },
    { name: 'Malian Gulf', region: 'gulf', x: 1300, y: 380 },
    { name: 'Spercheios Shoals', region: 'gulf', x: 320, y: 110 },
    { name: 'Gulf Mouth', region: 'gulf', x: 2900, y: 120 },
  ],
};

// ------------------------------------------------------------ order of battle
// Commanders from Herodotus, Histories book 7 (chapter numbers in brackets).

const NOT_NAMED = 'Generals of their own cities, names not recorded (7.204)';

function greekCommanders(lastDay: boolean): CommanderDef[] {
  return [
    {
      name: 'Leonidas', title: 'Agiad King of Sparta', life: 'Died 480 BC (king from about 489 BC)',
      bio: 'Son of King Anaxandridas II; he became king after his half-brother Cleomenes I. He marched north with 300 Spartiates, all men with living sons (7.205), and commanded the whole Greek force of about 7,000 at the pass.',
      fate: lastDay
        ? 'He sent most of the allies away and stayed with the Spartans, Thespians and Thebans. He fell fighting in the open pass, and the Greeks drove the Persians back four times to recover his body (7.224-225).'
        : 'Held the narrows for two days, sending the city contingents into the line in turn (7.212).',
    },
    {
      name: 'Demophilus', title: 'General of the Thespians', life: 'Died 480 BC',
      bio: 'Son of Diadromes, leader of the 700 men of Thespiae (7.222).',
      fate: lastDay
        ? 'When the other allies left, the Thespians refused to abandon Leonidas and his men. Demophilus fell with all of them (7.222).'
        : 'Fought in the front line beside the Spartans.',
    },
    {
      name: 'Leontiades', title: 'General of the Thebans',
      bio: 'Son of Eurymachus (7.205). Thebes was suspected of siding with Persia, and Herodotus says Leonidas brought the 400 Thebans along to test their loyalty.',
      fate: lastDay
        ? 'Leonidas kept the Thebans as hostages (7.222). At the end they went over to the Persians with outstretched hands. Some were killed as they came; the rest, Leontiades first, were branded with the king\'s mark (7.233).'
        : 'In reserve behind the Phocian wall.',
    },
  ];
}

function persianCommanders(lastDay: boolean): CommanderDef[] {
  return [
    {
      name: 'Xerxes I', title: 'King of Kings of Persia', life: 'About 518-465 BC (reigned 486-465)',
      bio: 'Son of Darius I and Atossa. He led the great invasion of Greece in 480 BC, crossing the Hellespont on bridges of boats, to finish what his father began at Marathon.',
      fate: lastDay
        ? 'Poured libations at sunrise and sent the army in at mid-morning (7.223). After the battle he had Leonidas\' head cut off and his body impaled (7.238).'
        : 'Watched from a throne above the pass. Herodotus says he leapt up three times in fear for his army (7.212).',
    },
    {
      name: 'Hydarnes', title: 'Commander of the Immortals',
      bio: 'Son of Hydarnes, one of the seven nobles who put Darius I on the throne. He led the 10,000 Immortals, the king\'s picked Persians, so called because any man who fell was at once replaced (7.83).',
      fate: lastDay
        ? 'Guided by Ephialtes of Trachis, he took the Immortals over the mountain by night on the Anopaia path and came down behind the Greeks (7.213-218). He went home with Xerxes after Salamis (8.113).'
        : 'Sent in after the Medes failed; in the narrows the Immortals did no better (7.211).',
    },
    {
      name: 'Tigranes', title: 'Commander of the Medes', life: 'Died 479 BC',
      bio: 'An Achaemenid, of the Persian royal house. Herodotus\' army list names him as commander of the Medes (7.62).',
      fate: 'The Medes led the first assault and were thrown back with heavy losses (7.210). A year later Tigranes commanded the Persian land army at Mycale and was killed there (9.96, 9.102).',
    },
    {
      name: 'Anaphes', title: 'Commander of the Cissians',
      bio: 'Son of Otanes. The Cissians came from the country around Susa, the Persian capital, and were armed like Persians but wore turbans (7.62).',
      fate: 'Attacked with the Medes in the first assaults (7.210).',
    },
    {
      name: 'Abrocomes', title: 'Brother of Xerxes', life: 'Died 480 BC',
      bio: 'Son of Darius I and Phratagune, the daughter of Darius\' brother Artanes (7.224). His brother Hyperanthes fought beside him.',
      fate: 'Abrocomes and Hyperanthes both fell in the struggle over Leonidas\' body (7.224).',
    },
  ];
}

async function terrain() {
  const { meta, elevation } = await loadHeightmap('thermopylae');
  return {
    width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
    seaLevel: meta.seaLevel, works: WALL, maxSlope: 0.42,
  };
}

/** Day 1: when the Spartans feign flight, and when Xerxes calls the Immortals back. */
const FEIGN = 370, RECALL = 440;

export async function thermopylaeDay1(): Promise<Scenario> {
  const per = 5;
  return {
    id: 'thermopylae-1',
    title: 'Thermopylae: the first two days',
    date: 'August 480 BC',
    description:
      'Xerxes sends the Medes and Cissians against the Greeks holding the narrows in front of the Phocian wall, then his Immortals. ' +
      'In the narrow pass Persian numbers count for little against the longer spears and heavier armour of the hoplites.',
    notes: [
      'One circle stands for {men}. Greek contingents follow Herodotus (7.202); Persian waves follow modern estimates.',
      'The coast in 480 BC ran along the foot of the cliffs. Silt from the Spercheios has since moved it kilometres north.',
      'Greek cities had no flags. The banners show each city\'s shield or coin emblem.',
      'The Spartans\' feigned flight is from Herodotus 7.211.',
      'Commanders and their fates follow Herodotus. The other Greek cities\' generals are not named in any source.',
    ],
    terrain: await terrain(),
    factions: [
      ...greekFactions,
      { id: 'medes', name: 'Medes', color: '#5e3d8a', flag: 'persia', flagTint: true, side: 1 },
      { id: 'cissians', name: 'Cissians', color: '#2d6b55', flag: 'persia', flagTint: true, side: 1 },
      { id: 'immortals', name: 'The Immortals', color: '#8f1d3f', flag: 'persia', flagTint: true, side: 1 },
    ],
    // Commanders are division commanders here (standing behind their men), so none falls on these two days.
    regiments: [
      // Front line across the narrows, west of the wall.
      { name: 'Spartans', faction: 'sparta', division: 'sparta', unitType: 'spartan', count: 60, x: 1405, y: 982, facing: W, formation: 'phalanx', width: 36, order: 'defend', menPerUnit: per,
        // The feigned flight (7.211).
        orders: [
          { at: FEIGN, order: 'defend', waypoint: { x: 1428, y: 980 } },
          { at: FEIGN + 12, order: 'defend', waypoint: { x: 1405, y: 982 } },
        ] },
      { name: 'Thespians', faction: 'thespiae', division: 'thespiae', unitType: 'hoplite', count: 140, x: 1405, y: 945, facing: W, formation: 'phalanx', width: 36, order: 'defend', menPerUnit: per },
      // Reserves take turns in the line (Herodotus 7.212: they fought "by nations, in turn"). Each stands
      // behind the men it relieves: crossing behind the Spartans, it would shoulder them out of line.
      { name: 'Mantineans', faction: 'arcadia', division: 'arcadia', unitType: 'hoplite', count: 100, x: 1428, y: 945, facing: W, formation: 'phalanx', width: 36, order: 'defend', reserve: true, menPerUnit: per },
      { name: 'Tegeans', faction: 'arcadia', division: 'arcadia', unitType: 'hoplite', count: 100, x: 1428, y: 982, facing: W, formation: 'phalanx', width: 36, order: 'defend', reserve: true, menPerUnit: per, },
      { name: 'Arcadians', faction: 'arcadia', division: 'arcadia', unitType: 'hoplite', count: 224, x: 1500, y: 960, facing: W, formation: 'phalanx', width: 32, order: 'defend', reserve: true, menPerUnit: per },
      { name: 'Corinthians & allies', faction: 'corinth', division: 'corinth', unitType: 'hoplite', count: 136, x: 1540, y: 955, facing: W, formation: 'phalanx', width: 28, order: 'defend', reserve: true, menPerUnit: per },
      { name: 'Thebans', faction: 'thebes', division: 'thebes', unitType: 'hoplite', count: 80, x: 1525, y: 1010, facing: W, formation: 'phalanx', width: 16, order: 'defend', reserve: true, menPerUnit: per },
      { name: 'Locrians', faction: 'locris', division: 'locris', unitType: 'hoplite', count: 200, x: 1575, y: 925, facing: W, formation: 'phalanx', width: 22, order: 'defend', reserve: true, menPerUnit: per },

      { name: 'Medes', faction: 'medes', division: 'medes', unitType: 'mede', count: 1600, x: 1215, y: 945, facing: E, width: 60, order: 'advance', delay: 4, menPerUnit: per,
        orders: [{ at: 230, order: 'withdraw', waypoint: { x: 150, y: 900 }, leave: true }] },
      { name: 'Cissians', faction: 'cissians', division: 'cissians', unitType: 'cissian', count: 800, x: 1165, y: 945, facing: E, width: 50, order: 'advance', delay: 4, menPerUnit: per,
        follow: 'Medes', followOffset: { x: -50, y: 0 },
        orders: [{ at: 230, order: 'withdraw', waypoint: { x: 150, y: 900 }, leave: true }] },
      { name: 'Immortals', faction: 'immortals', division: 'immortals', unitType: 'immortal', count: 2000, x: 1250, y: 960, facing: E, width: 60, order: 'advance', arrive: 245, menPerUnit: per,
        orders: [{ at: RECALL, order: 'withdraw', waypoint: { x: 150, y: 900 }, leave: true }] },
    ],
    events: [
      { at: 0, text: 'The Greeks hold the narrows in front of the old Phocian wall. Xerxes sends the Medes and Cissians to bring them to him alive.', sound: 'horn' },
      { at: 60, text: '"Our arrows will blot out the sun." "Then we shall fight in the shade." (Dienekes, Herodotus 7.226)', kind: 'source' },
      { at: 230, text: 'The Medes are beaten back. Xerxes recalls them and sends in Hydarnes and the Immortals.', sound: 'horn' },
      { at: FEIGN, text: 'The Spartans turn as if in flight, drawing the Persians on...', sound: 'trumpet', kind: 'source' },
      { at: FEIGN + 12, text: '...then wheel about and cut down their disordered pursuers.', sound: 'cry' },
      { at: RECALL, text: 'The Immortals fare no better and withdraw. The second day ends the same way.', sound: 'horn' },
    ],
    timeLimit: { seconds: 570, winner: 0, text: 'The pass holds. That night Ephialtes shows Xerxes the Anopaia path.' },
    armies: [
      { side: 0, name: 'Greek allied army', commander: 'Leonidas' },
      { side: 1, name: 'Army of Xerxes', commander: 'Xerxes I' },
    ],
    divisions: [
      { id: 'sparta', name: 'The 300 Spartans', faction: 'sparta', commander: 'Leonidas',
        note: '300 Spartiates (7.202). Among them Dienekes: "then we shall fight in the shade" (7.226).' },
      { id: 'thespiae', name: 'Thespians', faction: 'thespiae', commander: 'Demophilus', note: '700 men (7.202).' },
      { id: 'arcadia', name: 'Arcadians', faction: 'arcadia', commanderTitle: NOT_NAMED,
        note: '500 Mantineans, 500 Tegeans, 120 from Orchomenus and 1,000 from the rest of Arcadia (7.202).' },
      { id: 'corinth', name: 'Corinth, Phlius & Mycenae', faction: 'corinth', commanderTitle: NOT_NAMED,
        note: '400 Corinthians, 200 from Phlius and 80 from Mycenae (7.202).' },
      { id: 'thebes', name: 'Thebans', faction: 'thebes', commander: 'Leontiades', note: '400 men (7.202).' },
      { id: 'locris', name: 'Opuntian Locrians', faction: 'locris', commanderTitle: NOT_NAMED, note: 'They came with every man they had (7.203).' },
      { id: 'medes', name: 'Medes', faction: 'medes', commander: 'Tigranes', note: 'Sent first, with orders to bring the Greeks back alive (7.210).' },
      { id: 'cissians', name: 'Cissians', faction: 'cissians', commander: 'Anaphes' },
      { id: 'immortals', name: 'The Immortals', faction: 'immortals', commander: 'Hydarnes', note: '10,000 picked Persians (7.83).' },
    ],
    // Bronze and big shields: few hoplites fell to arrows (Herodotus 7.211 has only a few Spartans lost).
    damageFactor: 0.3,
    commanders: [...greekCommanders(false), ...persianCommanders(false)],
    sideNames: ['Greeks', 'Persians'],
    ambience: 'sea',
    camera: { x: 1390, y: 950, zoom: 2.4, span: [400, 200] },
    carryTo: { battle: 'thermopylae-3', regiments: ['Spartans', 'Thespians', 'Thebans'] },
    provinces: PROVINCES,
  };
}

// The third day in Herodotus' order (7.223-225): Leonidas falls in the open, the Immortals arrive, and only then do the
// Greeks go back through the wall to the hillock.
const LEONIDAS = 130, BEHIND = 170, BACK = 185, ARROWS = 280, LAST = 325;

export async function thermopylaeDay3(): Promise<Scenario> {
  const per = 4;
  return {
    id: 'thermopylae-3',
    title: 'Thermopylae: the last stand',
    date: 'August 480 BC, third day',
    description:
      'Warned that the Immortals have crossed the mountain by the Anopaia path, Leonidas sends most of the army away. ' +
      'He stays with his 300 Spartans, the Thespians, the Thebans and the helots, and advances into the wider part of the pass to fight in the open.',
    notes: [
      'One circle stands for {men}.',
      'The Immortals arrive from the east (right) behind the Greeks.',
      'Watch the first two days to the end, and the Spartans, Thespians and Thebans who come through them fight here. Otherwise all three start at full strength: Herodotus does not say how many had already fallen.',
      'Commanders and their fates follow Herodotus.',
      'The order of events follows Herodotus 7.223-225: Leonidas falls in the open, then the Immortals arrive, and the Greeks go back to the hillock behind the wall (Kolonos). The Thebans surrender (Herodotus 7.233). The rest are overwhelmed under a storm of arrows (7.225).',
    ],
    terrain: await terrain(),
    factions: [
      greekFactions[0], greekFactions[3], greekFactions[4],
      // Counted apart from the 300 Spartiates: the helots were serfs who served them.
      { id: 'helots', name: 'Helots (Spartan serfs)', color: '#8a6a3a', flag: 'sparta', side: 0 },
      { id: 'persia', name: 'Persian army', color: '#7d1f5a', flag: 'persia', side: 1 },
      { id: 'immortals', name: 'The Immortals', color: '#8f1d3f', flag: 'persia', flagTint: true, side: 1 },
    ],
    regiments: [
      { name: 'Spartans', faction: 'sparta', division: 'sparta', unitType: 'spartan', count: 75, x: 1418, y: 965, facing: W, formation: 'phalanx', width: 35, order: 'defend', waypoint: { x: 1355, y: 963 }, menPerUnit: per, commander: 'Leonidas', commanderFalls: true, commanderFallsAt: LEONIDAS,
        orders: [{ at: BACK, order: 'withdraw', waypoint: { x: 1512, y: 945 }, speed: 2.2 }, { at: ARROWS, order: 'defend', waypoint: { x: 1512, y: 945 } }] },
      { name: 'Thespians', faction: 'thespiae', division: 'thespiae', unitType: 'hoplite', count: 175, x: 1418, y: 925, facing: W, formation: 'phalanx', width: 45, order: 'defend', waypoint: { x: 1355, y: 922 }, menPerUnit: per, commander: 'Demophilus', commanderFalls: true, commanderFallsAt: ARROWS,
        orders: [{ at: BACK, order: 'withdraw', waypoint: { x: 1512, y: 903 }, speed: 2.2 }, { at: ARROWS, order: 'defend', waypoint: { x: 1512, y: 903 } }] },
      { name: 'Helots', faction: 'helots', division: 'helots', unitType: 'helot', count: 100, x: 1436, y: 962, facing: W, width: 25, formation: 'loose', order: 'defend', waypoint: { x: 1388, y: 948 }, menPerUnit: per,
        orders: [{ at: BACK, order: 'withdraw', waypoint: { x: 1540, y: 925 }, speed: 2.4 }, { at: ARROWS, order: 'defend', waypoint: { x: 1540, y: 925 } }] },
      { name: 'Thebans', faction: 'thebes', division: 'thebes', unitType: 'hoplite', count: 100, x: 1440, y: 925, facing: W, formation: 'phalanx', width: 25, order: 'hold', menPerUnit: per, commander: 'Leontiades',
        orders: [{ at: BACK - 10, order: 'withdraw', waypoint: { x: 1510, y: 968 }, speed: 2.2 }, { at: BACK + 45, order: 'surrender', waypoint: { x: 1560, y: 965 } }] },

      { name: 'Persian levies', faction: 'persia', division: 'main', unitType: 'persian-levy', count: 2500, x: 1190, y: 940, facing: E, formation: 'crescent', width: 70, order: 'advance', delay: 5, menPerUnit: per, commander: 'Abrocomes', commanderFalls: true, commanderFallsAt: LEONIDAS + 15,
        orders: [{ at: BACK, order: 'withdraw', waypoint: { x: 1330, y: 945 } }, { at: LAST, order: 'charge' }] },
      { name: 'Persian archers', faction: 'persia', division: 'main', unitType: 'persian-archer', count: 500, x: 1060, y: 940, facing: E, width: 60, formation: 'loose', order: 'skirmish', menPerUnit: per,
        orders: [{ at: BACK + 40, order: 'shoot', waypoint: { x: 1415, y: 942 }, target: 'Spartans' }, { at: LAST + 60, order: 'shoot', waypoint: { x: 1420, y: 915 }, target: 'Thespians' }] },
      { name: 'Immortals', faction: 'immortals', division: 'immortals', unitType: 'immortal', count: 1500, x: 1800, y: 865, facing: W, width: 24, order: 'defend', waypoint: { x: 1610, y: 915 }, arrive: BEHIND, menPerUnit: per,
        orders: [{ at: LAST, order: 'charge' }] },
    ],
    events: [
      { at: 0, text: 'Dawn on the third day. Leonidas leads the last Greeks out beyond the wall into the wider part of the pass.', sound: 'trumpet' },
      { at: LEONIDAS, text: 'Leonidas falls. The two sides fight over his body, and Herodotus says the Greeks drive the Persians back four times to recover it.', sound: 'cry', kind: 'source' },
      { at: BEHIND, text: 'Behind the Greeks, Hydarnes and the Immortals come down from the Anopaia path.', sound: 'horn' },
      { at: BACK, text: 'Caught between two armies, the Greeks fall back through the wall to the hillock behind it.', sound: 'trumpet' },
      { at: BACK + 45, text: 'The Thebans break away and surrender, holding out their hands.' },
      { at: ARROWS, text: 'The last Greeks stand on the hillock, surrounded, under a storm of arrows.', sound: 'horn' },
      { at: LAST, text: 'The final assault.', sound: 'cry' },
    ],
    // The arrows that finished them (7.225).
    damageFactor: 2.5,
    // The fight is over long before this; it only stops a few cut-off men from dragging it out.
    timeLimit: { seconds: 560, winner: 1, enemyBelow: 0.3, text: 'The last Greeks have been overrun, and the pass is open.' },
    armies: [
      { side: 0, name: 'Greek rearguard', commander: 'Leonidas' },
      { side: 1, name: 'Army of Xerxes', commander: 'Xerxes I' },
    ],
    divisions: [
      { id: 'sparta', name: 'Spartans (300 at the start)', faction: 'sparta', commander: 'Leonidas',
        note: 'Some had already died in the first two days. Dienekes was said to be the bravest of them (7.226).' },
      { id: 'thespiae', name: 'Thespians', faction: 'thespiae', commander: 'Demophilus', note: 'All 700 stayed of their own will (7.222).' },
      { id: 'thebes', name: 'Thebans', faction: 'thebes', commander: 'Leontiades', note: 'Kept back as hostages (7.222).' },
      { id: 'helots', name: 'Helots', faction: 'helots', commanderTitle: 'Serfs serving the Spartans; no leader recorded',
        note: 'Herodotus mentions helots among the dead shown to the Persian fleet (8.25).' },
      { id: 'main', name: 'Persian main army', faction: 'persia', commanderTitle: 'Battalion officers drove the men on with whips (7.223)',
        note: 'Many fell into the sea or were trampled to death by their own side (7.223).' },
      { id: 'immortals', name: 'The Immortals', faction: 'immortals', commander: 'Hydarnes',
        note: 'Led over Mount Kallidromos by night by Ephialtes of Trachis (7.213-218).' },
    ],
    commanders: [...greekCommanders(true), ...persianCommanders(true)],
    sideNames: ['Greeks', 'Persians'],
    ambience: 'sea',
    camera: { x: 1420, y: 945, zoom: 2.4, span: [400, 200] },
    provinces: PROVINCES,
  };
}
