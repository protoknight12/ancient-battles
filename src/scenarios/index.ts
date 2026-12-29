import type { Scenario } from '../sim/types';
import { AFTERMATH } from './aftermath';
import { thermopylaeDay1, thermopylaeDay3 } from './thermopylae';
import { battleOnTheIce, battleOnTheIceLegend } from './peipus';
import { slivnitsa } from './slivnitsa';
import { campaign1885 } from './campaign1885';
import { desertSabre } from './desertsabre';
import { osowiec } from './osowiec';
import { shipka } from './shipka';
import { salamis } from './salamis';
import { jerusalem } from './jerusalem';

export interface BattleEntry { id: string; title: string; era: string; make: () => Promise<Scenario> }

const entry = (era: string, id: string, title: string, make: () => Promise<Scenario>): BattleEntry =>
  ({ id, title, era, make: async () => ({ ...(await make()), aftermath: AFTERMATH[id] }) });

/** The premade battles, oldest first. */
export const SCENARIOS: BattleEntry[] = [
  entry('Ancient world', 'thermopylae-1', '480 BC · Thermopylae: the first two days', thermopylaeDay1),
  entry('Ancient world', 'thermopylae-3', '480 BC · Thermopylae: the last stand', thermopylaeDay3),
  entry('Ancient world', 'salamis', '480 BC · Salamis: the battle in the straits', salamis),
  entry('Middle Ages', 'jerusalem', '1099 · Jerusalem: the storming of the city', jerusalem),
  entry('Middle Ages', 'ice', '1242 · Battle on the Ice', battleOnTheIce),
  entry('Middle Ages', 'ice-legend', '1242 · Battle on the Ice: the legend', battleOnTheIceLegend),
  entry('19th century', 'shipka', '1877 · Shipka Pass', shipka),
  entry('19th century', 'campaign1885', '1885 · Serbo-Bulgarian War: the campaign', campaign1885),
  entry('19th century', 'slivnitsa', '1885 · Slivnitsa', slivnitsa),
  entry('20th century', 'osowiec', '1915 · Osowiec: the Attack of the Dead Men', osowiec),
  entry('20th century', 'desert-sabre', '1991 · Operation Desert Sabre', desertSabre),
];
