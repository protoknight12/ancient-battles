import type { CommanderDef, FactionDef, ProvinceMapDef, RegimentDef, Scenario } from '../sim/types';
import { loadHeightmap } from './terrainData';

/*
 * Salamis, late September 480 BC. Terrain: Copernicus 30 m DEM (see tools/build_terrain.py). x runs east, y south.
 * The Greeks lie off the east shore of Salamis facing east, the King's fleet comes in past Psyttaleia and faces them
 * from the Attic shore. One circle is one trireme with about 200 men.
 *
 * Numbers: Greek contingents from Herodotus 8.43-48 (378 ships in all; 366 are drawn here). Herodotus and Aeschylus
 * give the Persians 1,207 ships, which modern historians put at 600-800 in the strait; 650 are drawn. The
 * Egyptian squadron, sent round to close the western channel (Diodorus 11.17), is off the map. Order of the lines:
 * Athenians against Phoenicians in the north, Spartans against Ionians in the south (Herodotus 8.85).
 */

const E = 0, W = Math.PI;

const factions: FactionDef[] = [
  { id: 'athens', name: 'Athens', color: '#2e4f8c', flag: 'athens', side: 0 },
  { id: 'sparta', name: 'Sparta', color: '#a3201c', flag: 'sparta', side: 0 },
  { id: 'corinth', name: 'Corinth & the Peloponnese', color: '#6b2d73', flag: 'corinth', side: 0 },
  { id: 'aegina', name: 'Aegina & the islands', color: '#1f6f68', flag: 'aegina', side: 0 },
  { id: 'phoenicia', name: 'Phoenicians', color: '#8f1d3f', flag: 'persia', flagTint: true, side: 1 },
  { id: 'cyprus', name: 'Cyprus, Cilicia & Lycia', color: '#b5651d', flag: 'persia', flagTint: true, side: 1 },
  { id: 'ionia', name: 'Ionians & Carians', color: '#5e3d8a', flag: 'persia', flagTint: true, side: 1 },
  { id: 'persia', name: 'Persians', color: '#7d1f5a', flag: 'persia', side: 1 },
];

const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'salamis', name: 'Salamis' },
    { id: 'attica', name: 'Attica' },
    { id: 'psyttaleia', name: 'Psyttaleia' },
    { id: 'narrows', name: 'The Straits', water: true },
    { id: 'eleusis', name: 'Bay of Eleusis', water: true },
    { id: 'saronic', name: 'Saronic Gulf', water: true },
  ],
  provinces: [
    { name: 'Paloukia Shore', region: 'salamis', x: 1700, y: 700 },
    { name: 'Town of Salamis', region: 'salamis', x: 1300, y: 2200 },
    { name: 'Cape Varvari', region: 'salamis', x: 3500, y: 2250 },
    { name: 'Kynosoura', region: 'salamis', x: 5200, y: 3350 },
    { name: 'Southern Heights', region: 'salamis', x: 1600, y: 4300 },
    { name: 'Mount Aigaleos', region: 'attica', x: 5400, y: 500 },
    { name: "The King's Seat", region: 'attica', x: 6500, y: 1150 },
    { name: 'Amphiale', region: 'attica', x: 4700, y: 1100 },
    { name: 'Piraeus', region: 'attica', x: 7900, y: 1500 },
    { name: 'Psyttaleia', region: 'psyttaleia', x: 7300, y: 3800 },
    { name: 'The Narrows', region: 'narrows', x: 4700, y: 1900 },
    { name: 'Bay of Ambelaki', region: 'narrows', x: 3600, y: 2850 },
    { name: 'Kynosoura Water', region: 'narrows', x: 5300, y: 2700 },
    { name: 'East Channel', region: 'narrows', x: 6700, y: 2500 },
    { name: 'Eleusis Channel', region: 'eleusis', x: 3300, y: 500 },
    { name: 'Open Gulf', region: 'saronic', x: 4700, y: 4700 },
    { name: 'Phaleron Roads', region: 'saronic', x: 8200, y: 4300 },
  ],
};

const commanders: CommanderDef[] = [
  { name: 'Eurybiades', title: 'Spartan admiral of the Greek fleet', bio: 'Son of Eurycleides. Sparta had only 16 ships here, but the allies would not serve under an Athenian (Herodotus 8.2). He wanted to fall back to the Isthmus until Themistocles forced the battle.', fate: 'Commanded the right wing and was given the prize of valour at Sparta (8.124).' },
  { name: 'Themistocles', title: 'General of Athens', life: 'About 524-459 BC', bio: 'He had persuaded Athens to spend its silver on 200 triremes. He sent a secret message to Xerxes that the Greeks meant to flee, so that the King would attack in the narrows (8.75).', fate: 'The architect of the victory. Years later he was ostracised and ended his life in Persian service.' },
  { name: 'Adeimantus', title: 'General of Corinth', bio: 'Son of Ocytus, commander of 40 ships. Athenians later claimed that he fled; the Corinthians and the rest of Greece denied it (8.94).', fate: 'Fought in the centre.' },
  { name: 'Ameinias', title: 'Athenian trierarch, of Pallene', bio: 'His ship is said to have struck first, and the rest of the fleet came in to help him (8.84).', fate: 'Named with Polycritus among those who fought best (8.93). He chased Artemisia without knowing who she was.' },
  { name: 'Polycritus', title: 'Aeginetan captain, son of Crius', bio: 'The Aeginetans caught the ships that tried to run out of the strait (8.91).', fate: 'Rammed a ship of Sidon and won great renown (8.92-93).' },
  { name: 'Aristides', title: 'Athenian general, "the Just"', life: 'About 530-468 BC', bio: 'Back from ostracism for the battle. He ferried hoplites to the islet of Psyttaleia.', fate: 'Killed the whole Persian garrison of the islet (8.95).' },
  { name: 'Xerxes I', title: 'King of Kings of Persia', life: 'About 518-465 BC', bio: 'He watched from a throne on the slopes of Aigaleos, with secretaries noting which captains did well (8.90).', fate: 'Lost the battle from his chair, and soon after set out for Asia.' },
  { name: 'Ariabignes', title: 'Admiral of the Ionians and Carians', life: 'Died 480 BC', bio: 'Son of Darius and half-brother of Xerxes (7.97).', fate: 'Fell in the battle (8.89).' },
  { name: 'Tetramnestus', title: 'King of Sidon', bio: 'His Phoenician ships were counted the best sailers in the fleet (7.96, 7.98).', fate: 'Faced the Athenians in the north of the strait.' },
  { name: 'Syennesis', title: 'King of Cilicia', bio: 'Led the Cilician contingent (7.98).', fate: 'Aeschylus says he fell fighting (Persians 326-328).' },
  { name: 'Artemisia', title: 'Queen of Halicarnassus', bio: 'She brought five ships and advised Xerxes not to fight at sea (8.68).', fate: 'Hard pressed, she rammed a ship of her own side; the Athenians took her for a friend and gave up the chase (8.87).' },
  { name: 'Artayctes', title: 'Persian officer', bio: 'Commanded no ships. The garrison of Psyttaleia was made up of picked Persians placed to save friends and kill enemies washed ashore (8.76); the name of its commander is not recorded.', fate: '' },
];

export async function salamis(): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('salamis');
  const regiments: RegimentDef[] = [];

  // A Greek squadron: waits, backs water (Herodotus 8.84), then charges.
  const greek = (name: string, faction: string, division: string, count: number, width: number, y: number, charge: number, commander?: string): void => {
    regiments.push({
      name, faction, division, unitType: 'greek-trireme', count, width, x: 4450, y, facing: E, order: 'hold', menPerUnit: 1, spacing: 17.5, commander,
      orders: [
        { at: 25, order: 'withdraw', waypoint: { x: 4300, y } },
        { at: charge, order: 'charge', waypoint: { x: 5150, y: y * 0.9 + 230 } },
      ],
    });
  };
  greek('Athenians of the left', 'athens', 'left', 60, 14, 1780, 80, 'Themistocles');
  greek('Athenians of Pallene', 'athens', 'left', 60, 14, 2025, 68, 'Ameinias');
  greek('Athenians of the Piraeus', 'athens', 'left', 60, 14, 2260, 85);
  greek('Chalcidians & Megarians', 'athens', 'centre', 47, 10, 2450, 90);
  greek('Corinthians', 'corinth', 'centre', 40, 9, 2620, 95, 'Adeimantus');
  greek('Peloponnesians', 'corinth', 'right', 36, 8, 2775, 95);
  greek('Aeginetans', 'aegina', 'right', 47, 9, 2925, 100, 'Polycritus');
  greek('Spartans', 'sparta', 'right', 16, 4, 3040, 92, 'Eurybiades');

  // The King's squadrons: row into the narrows, then close. The second line presses in behind the first.
  const persian = (name: string, faction: string, division: string, unitType: string, count: number, width: number, x: number, y: number, wx: number,
    extra: Partial<RegimentDef> = {}): void => {
    regiments.push({
      name, faction, division, unitType, count, width, x, y, facing: W, order: 'advance', waypoint: { x: wx, y }, menPerUnit: 1, spacing: 17.5,
      orders: [{ at: 140, order: 'charge', waypoint: { x: wx - 350, y } }], ...extra,
    });
  };
  persian('Sidonians', 'phoenicia', 'north', 'phoenician-trireme', 100, 17, 5500, 1790, 4850, { commander: 'Tetramnestus', commanderFalls: false });
  persian('Tyrians & Syrians', 'phoenicia', 'north', 'phoenician-trireme', 100, 17, 5520, 2100, 4850);
  persian('Cyprians', 'cyprus', 'mid', 'ionian-trireme', 90, 15, 5480, 2390, 4900);
  persian('Cilicians', 'cyprus', 'mid', 'ionian-trireme', 60, 11, 5500, 2620, 4900, { commander: 'Syennesis', commanderFalls: true });
  persian('Ionians', 'ionia', 'south', 'ionian-trireme', 90, 16, 5450, 2870, 4900, { commander: 'Ariabignes', commanderFalls: true });
  persian('Lycians & Pamphylians', 'cyprus', 'mid', 'ionian-trireme', 50, 10, 6000, 1950, 5150);
  persian('Carians & Dorians', 'ionia', 'south', 'ionian-trireme', 65, 12, 6000, 2350, 5150);
  persian('Halicarnassians', 'ionia', 'south', 'ionian-trireme', 5, 5, 5760, 2500, 5100, {
    commander: 'Artemisia', orders: [{ at: 270, order: 'withdraw', waypoint: { x: 8750, y: 3100 }, leave: true }],
  });
  persian('Aeolians & Hellespontines', 'ionia', 'south', 'ionian-trireme', 90, 15, 6000, 2700, 5150);

  // Psyttaleia: a Persian garrison, and Aristides' hoplites once the fleet is broken.
  regiments.push(
    { name: 'Garrison of Psyttaleia', faction: 'persia', division: 'islet', unitType: 'immortal', count: 200, width: 20, x: 7300, y: 3850, facing: 2.5, order: 'hold', menPerUnit: 2 },
    {
      name: 'Hoplites of Aristides', faction: 'athens', division: 'landing', unitType: 'hoplite', count: 300, width: 30, x: 7170, y: 3940, facing: -0.55, order: 'hold', menPerUnit: 2,
      commander: 'Aristides', arrive: 290, orders: [{ at: 300, order: 'charge' }],
    },
  );

  return {
    id: 'salamis',
    title: 'Salamis: the battle in the straits',
    date: 'September 480 BC',
    description: 'A month after Thermopylae, Athens is burning and the Greek fleet waits behind the island of Salamis. Lured by a false message, Xerxes sends his far larger fleet into the narrows by night and takes his seat on the hillside to watch.',
    terrain: { width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation, seaLevel: meta.seaLevel },
    provinces: PROVINCES,
    factions,
    regiments,
    armies: [
      { side: 0, name: 'Fleet of the Greek allies', commander: 'Eurybiades' },
      { side: 1, name: 'Fleet of Xerxes', commander: 'Xerxes I' },
    ],
    divisions: [
      { id: 'left', name: 'Left wing', faction: 'athens', commander: 'Themistocles', note: 'The Athenians, with half the ships in the fleet.' },
      { id: 'centre', name: 'Centre', faction: 'corinth', commander: 'Adeimantus', note: 'Corinth, Megara and Chalcis.' },
      { id: 'right', name: 'Right wing', faction: 'sparta', commander: 'Eurybiades', note: 'The Peloponnese and Aegina.' },
      { id: 'landing', name: 'Landing party', faction: 'athens', commander: 'Aristides' },
      { id: 'north', name: 'Phoenician wing', faction: 'phoenicia', commander: 'Tetramnestus' },
      { id: 'mid', name: 'Centre', faction: 'cyprus', commander: 'Syennesis' },
      { id: 'south', name: 'Ionian wing', faction: 'ionia', commander: 'Ariabignes' },
      { id: 'islet', name: 'Psyttaleia', faction: 'persia', commanderTitle: 'Name not recorded' },
    ],
    commanders: commanders.filter((c) => c.name !== 'Artayctes'),
    naval: {
      swell: { at: 105, for: 200, wx: -0.35, wy: -0.55, text: 'The morning breeze Themistocles waited for drives a swell up the strait. The high-sided ships of the King roll and swing their flanks to the Greek rams.' },
      flee: [
        [{ x: 3500, y: 1700 }, { x: 3200, y: 500 }, { x: 3200, y: 40 }],
        [{ x: 6300, y: 2500 }, { x: 7100, y: 2900 }, { x: 8750, y: 3100 }],
      ],
      shore: [{ x: 3600, y: 2300, speed: 1.3 }, { x: 5800, y: 1350, speed: 0.15 }],
    },
    sideNames: ['Greeks', "The King's fleet"],
    ambience: 'sea',
    camera: { x: 4950, y: 2350, zoom: 0.75 },
    events: [
      { at: 2, text: "Dawn. Singing the paean, the Greeks put out from Salamis as the King's fleet rows into the straits.", sound: 'trumpet' },
      { at: 26, text: 'The Greeks back water, stern first, drawing the enemy deeper into the narrows.' },
      { at: 68, text: 'An Athenian, Ameinias of Pallene, drives out of line and rams. The whole Greek fleet follows him.', sound: 'horn', kind: 'source' },
      { at: 145, text: "The King's second line presses forward to be seen by Xerxes, and fouls the ships in front.", sound: 'cry' },
      { at: 272, text: 'Artemisia of Halicarnassus escapes. "My men have become women, and my women men," says Xerxes, watching.', kind: 'source' },
      { at: 291, text: 'Aristides lands Athenian hoplites on Psyttaleia.', sound: 'horn' },
    ],
    timeLimit: { seconds: 620, winner: 0, text: "Night falls. What is left of the King's fleet crawls back to Phaleron, and Xerxes prepares to go home." },
    notes: [
      'One circle on the water is one trireme with about 200 men: 170 rowers, officers and marines. On Psyttaleia one circle is 2 men.',
      'A ram in the side holes a ship; bow to bow does little. Sliding close past an enemy snaps his oars. Ships that stick together are decided by their marines, and the loser is taken. Crowded ships foul one another.',
      "The Greeks had 378 ships (Herodotus 8.48), 366 of them drawn here. The ancient figure for the King's fleet, 1,207, is usually cut to 600-800 by historians; 650 are drawn.",
      'Losses reported by Diodorus (11.19): more than 40 Greek ships and more than 200 Persian, not counting those captured with their crews.',
      'Terrain is today\'s, with the modern harbour piers taken out; the sea then stood a little lower. Positions of the lines are a reconstruction and still argued over.',
      'Sources: Herodotus, Histories 8.40-97; Aeschylus, The Persians; Plutarch, Themistocles; Diodorus 11.15-19.',
    ],
  };
}
