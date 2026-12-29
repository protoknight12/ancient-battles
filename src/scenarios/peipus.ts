import type { CommanderDef, ProvinceMapDef, Scenario } from '../sim/types';
import { loadHeightmap } from './terrainData';

/*
 * Battle on the Ice, 5 April 1242. Terrain: Copernicus 30 m DEM of the eastern
 * shore of Lake Teploe (the strait between Lakes Peipus and Pskov) near Cape
 * Sigovets, where the 1958-59 Soviet expedition placed the battle. x runs
 * east, y south. Forces: modern estimates (Order side c. 1,400, Novgorod side
 * c. 4,000). One circle = 2 men.
 */
const W = Math.PI, E = 0;

/*
 * Provinces: names from around Cape Sigovets, the Raven Stone and the village
 * of Kobylye Gorodishche, where the 1958-59 expedition looked for the battle.
 * The lake is the Uzmen or Lake Teploe. Positions are approximate.
 */
const PROVINCES: ProvinceMapDef = {
  regions: [
    { id: 'lake', name: 'Lake Teploe', water: true },
    { id: 'sigovets', name: 'Sigovets' },
    { id: 'kobylye', name: 'Kobylye Gorodishche' },
  ],
  provinces: [
    { name: 'Uzmen Strait', region: 'lake', x: 420, y: 330 },
    { name: 'Sigovets Ice', region: 'lake', x: 1350, y: 280 },
    { name: 'Raven Stone', region: 'lake', x: 1280, y: 860 },
    { name: 'Shore Ice', region: 'lake', x: 1640, y: 840 },
    { name: 'Open Ice', region: 'lake', x: 520, y: 1150 },
    { name: 'Southern Ice', region: 'lake', x: 1050, y: 1720 },
    { name: 'Kobylye Bay', region: 'lake', x: 2350, y: 1420 },
    { name: 'Cape Sigovets', region: 'sigovets', x: 1850, y: 280 },
    { name: 'Sigovets Ridge', region: 'sigovets', x: 2180, y: 480 },
    { name: 'North Woods', region: 'sigovets', x: 2600, y: 200 },
    { name: 'Shore Meadows', region: 'sigovets', x: 1960, y: 820 },
    { name: 'Kobylye Headland', region: 'kobylye', x: 1900, y: 1250 },
    { name: 'Gorodishche Fields', region: 'kobylye', x: 2600, y: 820 },
    { name: 'Southern Shore', region: 'kobylye', x: 2820, y: 1750 },
  ],
};

// Commanders: Novgorod First Chronicle, Laurentian Chronicle, Livonian Rhymed Chronicle.
const COMMANDERS: CommanderDef[] = [
  {
    name: 'Alexander Nevsky', title: 'Prince of Novgorod (Alexander Yaroslavich)', life: 'About 1221-1263',
    bio: 'Son of Grand Prince Yaroslav II of Vladimir. In 1240 he beat the Swedes on the Neva, which later earned him the name Nevsky. Early in 1242 he retook Pskov from the crusaders, then met their army on the ice. He was later Grand Prince of Vladimir and is a saint of the Orthodox Church.',
    fate: 'Won the battle. The Novgorod chronicle says his men pursued the fleeing enemy for seven versts across the ice.',
  },
  {
    name: 'Andrey Yaroslavich', title: 'Prince, brother of Alexander', life: 'About 1222-1264',
    bio: 'Younger brother of Alexander. Their father sent him from Suzdal with troops to help Novgorod against the Germans (Laurentian Chronicle). He was Grand Prince of Vladimir from 1249 to 1252.',
    fate: 'Fought beside his brother. The attack on the wedge\'s flank shown here is the usual modern reconstruction; the chronicles give few details.',
  },
  {
    name: 'Hermann of Dorpat', title: 'Prince-Bishop of Dorpat', life: 'About 1163-1248',
    bio: 'Hermann von Buxhoeveden, brother of Bishop Albert of Riga, the founder of Livonia. He was the first bishop of Dorpat (Tartu) from 1224. His men and the Order took Pskov in 1240.',
    fate: 'Usually named as the leader of the crusader army, though the sources do not say he was on the ice himself.',
  },
];

async function make(legend: boolean): Promise<Scenario> {
  const { meta, elevation } = await loadHeightmap('peipus');
  const per = 2;
  return {
    id: legend ? 'ice-legend' : 'ice',
    title: legend ? 'Battle on the Ice (the legend: the ice breaks)' : 'Battle on the Ice',
    date: '5 April 1242',
    description:
      'Crusaders of the Livonian Order, the Bishop of Dorpat and Danish vassals advance across frozen Lake Teploe in their wedge (the "great swine"), ' +
      'Estonian levies inside it. Prince Alexander Yaroslavich of Novgorod waits on the eastern shore with the Novgorod militia in the centre and cavalry on the wings.',
    notes: [
      'One circle stands for {men}. The numbers are modern estimates; the sources give very few.',
      legend
        ? 'This version follows the later legend, made famous by Eisenstein\'s 1938 film: heavy knights crowding on the ice break through it.'
        : 'The contemporary sources (the Novgorod First Chronicle and the Livonian Rhymed Chronicle) say nothing of the ice breaking, so here it holds.',
      'Commanders follow the Novgorod First Chronicle, the Laurentian Chronicle and the Livonian Rhymed Chronicle. The crusaders\' field commander is not named.',
      'Prokofiev wrote famous music for this battle, for the 1938 film Alexander Nevsky. You can paste a YouTube link to it in the settings row at the top.',
    ],
    terrain: {
      width: meta.width, height: meta.height, cols: meta.cols, rows: meta.rows, elevation,
      seaLevel: meta.seaLevel, frozen: true, iceStrength: legend ? 95 : 100000, maxSlope: 0.5,
      // Legend: the ice where the wedge is trapped, cracked by the fighting, gives way under the armoured horses.
      thinIce: legend ? [{ x: 1520, y: 820, r: 110, from: 215 }] : undefined,
    },
    factions: [
      { id: 'order', name: 'Livonian Order', color: '#1c1c1c', flag: 'teutonic', side: 0 },
      { id: 'dorpat', name: 'Bishopric of Dorpat', color: '#b0222a', flag: 'dorpat', side: 0 },
      { id: 'danes', name: 'Danish vassals', color: '#c8102e', flag: 'denmark', side: 0 },
      { id: 'novgorod', name: 'Novgorod', color: '#2f6fa8', flag: 'novgorod', side: 1 },
      { id: 'suzdal', name: 'Vladimir-Suzdal', color: '#c99a2e', flag: 'suzdal', side: 1 },
    ],
    regiments: [
      { name: 'Brethren of the Order', faction: 'order', division: 'order', unitType: 'teutonic-knight', count: 40, x: 1350, y: 830, facing: E, width: 9, formation: 'wedge',
        order: 'advance', marchSpeed: 1.6, menPerUnit: per, delay: 3 },
      { name: 'Danish knights', faction: 'danes', division: 'danes', unitType: 'knight', count: 30, x: 1330, y: 812, facing: E, width: 5, order: 'advance', menPerUnit: per,
        follow: 'Brethren of the Order', followOffset: { x: -16, y: -17 } },
      { name: 'Dorpat knights', faction: 'dorpat', division: 'dorpat', unitType: 'knight', count: 30, x: 1330, y: 848, facing: E, width: 5, order: 'advance', menPerUnit: per,
        follow: 'Brethren of the Order', followOffset: { x: -16, y: 17 } },
      { name: 'Mounted sergeants', faction: 'order', division: 'order', unitType: 'mounted-sergeant', count: 100, x: 1310, y: 830, facing: E, width: 12, order: 'advance', menPerUnit: per,
        follow: 'Brethren of the Order', followOffset: { x: -24, y: 0 } },
      { name: 'Estonian levies', faction: 'dorpat', division: 'dorpat', unitType: 'estonian', count: 500, x: 1270, y: 830, facing: E, width: 30, order: 'advance', menPerUnit: per,
        follow: 'Brethren of the Order', followOffset: { x: -52, y: 0 } },

      { name: 'Archers', faction: 'novgorod', division: 'novgorod', unitType: 'rus-archer', count: 250, x: 1570, y: 830, facing: W, width: 90, formation: 'loose', order: 'skirmish', menPerUnit: per },
      { name: 'Novgorod militia', faction: 'novgorod', division: 'novgorod', unitType: 'militia', count: 1000, x: 1622, y: 830, facing: W, formation: 'shieldwall', width: 110, order: 'hold', menPerUnit: per },
      { name: 'Prince Andrey\'s cavalry', faction: 'suzdal', division: 'suzdal', unitType: 'druzhina', count: 400, x: 1665, y: 560, facing: W, width: 25, order: 'hold', menPerUnit: per, commander: 'Andrey Yaroslavich',
        orders: [{ at: 200, order: 'charge', target: 'Estonian levies' }] },
      { name: 'Alexander\'s druzhina', faction: 'novgorod', division: 'druzhina', unitType: 'druzhina', count: 300, x: 1640, y: 1130, facing: W, width: 20, order: 'hold', menPerUnit: per, commander: 'Alexander Nevsky',
        orders: [{ at: 212, order: 'charge', target: 'Brethren of the Order' }] },
    ],
    events: [
      { at: 0, text: 'Saturday, 5 April 1242. The crusader host crosses the ice of Lake Teploe in its wedge, knights at the point and sides, Estonian foot inside.', sound: 'horn' },
      { at: 30, text: 'On the eastern shore, by the Raven Stone, Prince Alexander has drawn up the men of Novgorod.' },
      { at: 200, text: 'Prince Andrey\'s Suzdal horsemen ride down on the wedge\'s flank.', sound: 'cry' },
      { at: 212, text: 'Alexander leads his druzhina into the other flank. The wedge is surrounded.', sound: 'cry' },
      ...(legend ? [{ at: 230, text: 'The ice, cracked by the struggle, begins to groan under the armoured horses.', kind: 'legend' as const }] : []),
    ],
    music: 'battle-on-the-ice.mp3',
    armies: [
      { side: 0, name: 'Crusader army', commander: 'Hermann of Dorpat' },
      { side: 1, name: 'Army of Novgorod and Suzdal', commander: 'Alexander Nevsky' },
    ],
    divisions: [
      { id: 'order', name: 'Brethren of the Livonian Order', faction: 'order', commanderTitle: 'Leader not named in the sources',
        note: 'The Livonian Rhymed Chronicle says 20 brothers were killed and 6 captured.' },
      { id: 'dorpat', name: 'Bishop of Dorpat\'s men', faction: 'dorpat', commander: 'Hermann of Dorpat',
        note: 'Knights and Estonian ("Chud") foot from the bishopric.' },
      { id: 'danes', name: 'Danish vassals', faction: 'danes', commanderTitle: 'Vassals of King Valdemar II from Danish Estonia; leaders not named' },
      { id: 'novgorod', name: 'Men of Novgorod', faction: 'novgorod', commanderTitle: 'Under Alexander; no other leader named',
        note: 'Before the battle Domash Tverdislavich, brother of the posadnik, was killed scouting ahead (Novgorod First Chronicle).' },
      { id: 'druzhina', name: 'Alexander\'s druzhina', faction: 'novgorod', commander: 'Alexander Nevsky', note: 'The prince\'s own household warriors.' },
      { id: 'suzdal', name: 'Suzdal regiment', faction: 'suzdal', commander: 'Andrey Yaroslavich',
        note: 'Sent from Vladimir-Suzdal by Grand Prince Yaroslav (Laurentian Chronicle).' },
    ],
    commanders: COMMANDERS,
    sideNames: ['Crusaders', 'Rus'],
    ambience: 'ice',
    camera: { x: 1380, y: 840, zoom: 1.6 },
    provinces: PROVINCES,
  };
}

export const battleOnTheIce = () => make(false);
export const battleOnTheIceLegend = () => make(true);
