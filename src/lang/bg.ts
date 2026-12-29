/** Bulgarian: English text to translation (see i18n.ts). One file for the interface and one for each battle. */
import { UI } from './bg/ui';
import { thermopylae1 } from './bg/thermopylae-1';
import { thermopylae3 } from './bg/thermopylae-3';
import { salamis } from './bg/salamis';
import { gaugamela } from './bg/gaugamela';
import { cannae } from './bg/cannae';
import { jerusalem } from './bg/jerusalem';
import { ice } from './bg/ice';
import { iceLegend } from './bg/ice-legend';
import { shipka } from './bg/shipka';
import { campaign1885 } from './bg/campaign1885';
import { slivnitsa } from './bg/slivnitsa';
import { osowiec } from './bg/osowiec';
import { omaha } from './bg/omaha';
import { desertSabre } from './bg/desert-sabre';

export const BG: Record<string, string> = {
  ...UI,
  ...thermopylae1,
  ...thermopylae3,
  ...salamis,
  ...gaugamela,
  ...cannae,
  ...jerusalem,
  ...ice,
  ...iceLegend,
  ...shipka,
  ...campaign1885,
  ...slivnitsa,
  ...osowiec,
  ...omaha,
  ...desertSabre,
};
