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
import { cannae } from './cannae';
import { omaha } from './omaha';
import { gaugamela } from './gaugamela';

export interface BattleEntry {
  id: string; title: string; era: string;
  /** Where it was fought (today's country), and about how many minutes it takes at normal speed. */
  place: string; minutes: number;
  make: () => Promise<Scenario>;
}

const entry = (era: string, id: string, title: string, place: string, minutes: number, make: () => Promise<Scenario>): BattleEntry =>
  ({ id, title, era, place, minutes, make: async () => ({ ...(await make()), aftermath: AFTERMATH[id] }) });

/** The premade battles, oldest first. */
export const SCENARIOS: BattleEntry[] = [
  entry('Ancient world', 'thermopylae-1', '480 BC · Thermopylae: the first two days', 'Greece', 10, thermopylaeDay1),
  entry('Ancient world', 'thermopylae-3', '480 BC · Thermopylae: the last stand', 'Greece', 7, thermopylaeDay3),
  entry('Ancient world', 'salamis', '480 BC · Salamis: the battle in the straits', 'Greece', 9, salamis),
  entry('Ancient world', 'gaugamela', '331 BC · Gaugamela: Alexander against Darius', 'Iraq', 7, gaugamela),
  entry('Ancient world', 'cannae', '216 BC · Cannae: the encirclement', 'Italy', 9, cannae),
  entry('Middle Ages', 'jerusalem', '1099 · Jerusalem: the storming of the city', 'The Holy Land', 12, jerusalem),
  entry('Middle Ages', 'ice', '1242 · Battle on the Ice', 'Estonia and Russia', 5, battleOnTheIce),
  entry('Middle Ages', 'ice-legend', '1242 · Battle on the Ice: the legend', 'Estonia and Russia', 5, battleOnTheIceLegend),
  entry('19th century', 'shipka', '1877 · Shipka Pass', 'Bulgaria', 12, shipka),
  entry('19th century', 'campaign1885', '1885 · Serbo-Bulgarian War: the campaign', 'Bulgaria and Serbia', 9, campaign1885),
  entry('19th century', 'slivnitsa', '1885 · Slivnitsa', 'Bulgaria', 11, slivnitsa),
  entry('20th century', 'osowiec', '1915 · Osowiec: the Attack of the Dead Men', 'Poland', 8, osowiec),
  entry('20th century', 'omaha', '1944 · Omaha Beach: D-Day', 'France', 9, omaha),
  entry('20th century', 'desert-sabre', '1991 · Operation Desert Sabre', 'Kuwait and Iraq', 7, desertSabre),
];
