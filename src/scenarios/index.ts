import type { Scenario } from '../sim/types';
import { thermopylaeDay1, thermopylaeDay3 } from './thermopylae';
import { battleOnTheIce, battleOnTheIceLegend } from './peipus';
import { slivnitsa } from './slivnitsa';
import { campaign1885 } from './campaign1885';
import { desertSabre } from './desertsabre';
import { osowiec } from './osowiec';
import { shipka } from './shipka';
import { salamis } from './salamis';
import { jerusalem } from './jerusalem';

export const SCENARIOS: { id: string; title: string; make: () => Promise<Scenario> }[] = [
  { id: 'thermopylae-1', title: 'Thermopylae (480 BC): the first two days', make: thermopylaeDay1 },
  { id: 'thermopylae-3', title: 'Thermopylae (480 BC): the last stand', make: thermopylaeDay3 },
  { id: 'salamis', title: 'Salamis (480 BC): the battle in the straits', make: salamis },
  { id: 'jerusalem', title: 'Jerusalem (1099): the storming of the city', make: jerusalem },
  { id: 'ice', title: 'Battle on the Ice (1242)', make: battleOnTheIce },
  { id: 'ice-legend', title: 'Battle on the Ice (1242): the legend', make: battleOnTheIceLegend },
  { id: 'campaign1885', title: 'Serbo-Bulgarian War (1885): the campaign', make: campaign1885 },
  { id: 'osowiec', title: 'Osowiec (1915): the Attack of the Dead Men', make: osowiec },
  { id: 'desert-sabre', title: 'Operation Desert Sabre (1991)', make: desertSabre },
  { id: 'shipka', title: 'Shipka Pass (1877): Russo-Turkish War', make: shipka },
  { id: 'slivnitsa', title: 'Slivnitsa (1885): Serbo-Bulgarian War', make: slivnitsa },
];
