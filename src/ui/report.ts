/** "What really happened": the card at the end of a battle, with the game's result beside history's (Scenario.aftermath). */
import { tr } from '../i18n';
import type { Scenario } from '../sim/types';
import { State } from '../sim/world';
import { lossesText, newTally, tally, type Tally, type WorldView } from '../sim/view';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, ...kids: (string | Node)[]) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};
const list = (title: string, items: string[] | undefined) =>
  items?.length ? [el('h2', '', tr(title)), el('ul', '', ...items.map((t) => el('li', '', t)))] : [];

/** The names of a battle's two sides. */
export function sideName(sc: Scenario, side: number): string {
  return sc.sideNames?.[side] ?? sc.factions.find((f) => f.side === side)?.name ?? tr(side ? 'Second side' : 'First side');
}

export interface ReportActions {
  again(): void;
  close(): void;
  /** The battle that follows this one, if there is one. */
  next?: { title: string; go(): void };
}

export function buildReport(sc: Scenario, w: WorldView, headline: string, act: ReportActions): HTMLElement {
  const naval = !!sc.naval, num = (v: number) => v.toLocaleString();
  const counts = (r: WorldView['regiments'][number]) => !naval || r.type.ship;
  const total = (f: (r: WorldView['regiments'][number]) => boolean) => {
    const t = newTally();
    for (const r of w.regiments) if (counts(r) && f(r)) tally(r, w.state, t);
    return t;
  };
  const line = (t: Tally) => el('div', '', el('div', 'big', tr(naval ? '{0} of {1} ships left' : '{0} of {1} men left', num(t.menAlive), num(t.men))), lossesText(t, naval) || tr('no losses'));
  const sides = [...new Set(sc.factions.map((f) => f.side))].sort();
  const real = sc.aftermath;
  const table = el('div', 'r-table' + (real ? ' two' : ''));
  if (real) table.append(el('div', 'r-corner'), el('div', 'side-head', tr('In this simulation')), el('div', 'side-head', tr('In history')));
  for (const s of sides) {
    table.append(el('div', 'r-side', sideName(sc, s)), el('div', 'r-cell', line(total((r) => r.side === s))));
    if (real) table.append(el('div', 'r-cell', real.losses[s] ?? ''));
  }

  const kids: (string | Node)[] = [
    el('h1', '', tr(real ? 'What really happened' : 'After the battle')),
    el('div', 'r-sub', `${sc.title} · ${headline}`),
    ...(sc.whatIf ? [el('div', 'r-sub', tr('You changed history: what if {0}', sc.whatIf.map((v) => tr(v)).join(' ')))] : []),
    table,
    ...list('What happened next', real?.after),
    ...list('Where this simulation differs', real?.differs),
  ];

  // Losses by division, folded away.
  const divs = (sc.divisions?.length ? sc.divisions.map((d) => ({ name: d.name, side: sc.factions.find((f) => f.id === d.faction)?.side, t: total((r) => r.def.division === d.id) }))
    : sc.factions.map((f, i) => ({ name: f.name, side: f.side, t: total((r) => r.faction === i) }))).filter((d) => d.t.men);
  const dl = el('details', '', el('summary', '', tr(sc.divisions?.length ? 'Losses by division' : 'Losses by army')));
  for (const s of sides) {
    dl.append(el('div', 'side-head', sideName(sc, s)));
    for (const d of divs) if (d.side === s) dl.append(el('div', 'r-row', el('b', '', d.name), ` ${tr('{0} of {1} left', num(d.t.menAlive), num(d.t.men))}${d.t.men > d.t.menAlive ? ': ' + lossesText(d.t, naval) : ''}`));
  }
  kids.push(dl);

  const bios = new Map((sc.commanders ?? []).map((c) => [c.name, c]));
  const named = [...new Set([...(sc.armies ?? []).map((a) => a.commander), ...(sc.divisions ?? []).map((d) => d.commander), ...w.regiments.map((r) => r.def.commander)])]
    .filter((n): n is string => !!n);
  if (named.length) {
    const cl = el('details', '', el('summary', '', tr('What became of the commanders')));
    for (const n of named) {
      const r = w.regiments.find((q) => q.def.commander === n && q.commanderUnit >= 0);
      const st = r ? w.state[r.commanderUnit] : -1;
      const here = st === State.Dead || st === State.Drowned ? tr('Fell in this simulation.') : st === State.Surrendered ? tr('Captured in this simulation.') : '';
      const fate = bios.get(n)?.fate;
      cl.append(el('div', 'r-row', el('b', '', n), ` ${[here, fate && (real ? tr('In history:') + ' ' : '') + fate].filter(Boolean).join(' ') || tr('Came through.')}`));
    }
    kids.push(cl);
  }
  if (real?.sources) kids.push(el('div', 'r-src', tr('Sources:') + ' ' + real.sources));

  const btn = (text: string, go: () => void, main = false) => { const b = el('button', main ? 'main' : '', text); b.onclick = go; return b; };
  kids.push(el('div', 'r-btns',
    ...(act.next ? [btn(tr('Next: {0}', act.next.title), act.next.go, true)] : []),
    btn(tr('Watch again'), act.again), btn(tr('Back to the map'), act.close, !act.next)));
  return el('div', 'card', ...kids);
}
