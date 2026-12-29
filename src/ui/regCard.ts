/** The card of one regiment, opened by a click on its men: who they are, how they stand and what they were told to do. */
import { tr } from '../i18n';
import { UNIT_TYPES } from '../sim/unitTypes';
import { lossesText, tally, type WorldView } from '../sim/view';
import { State } from '../sim/world';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (string | Node)[]) => {
  const e = document.createElement(tag); e.className = cls; e.append(...kids); return e;
};
const ORDER_TEXT: Record<string, string> = {
  hold: 'Hold this place', defend: 'Defend this place', advance: 'Advance and fight', charge: 'Charge', skirmish: 'Skirmish', withdraw: 'Fall back',
  surrender: 'Lay down their arms', shoot: 'Stand and shoot',
};

export class RegimentCard {
  /** Index of the regiment shown, or -1. */
  shown = -1;
  /** The camera goes along with the regiment. */
  follow = false;
  private key = '';

  constructor(private root: HTMLElement) {}

  /** The regiment under a point of the map (world metres), or -1. `reach` is how near a man has to be. */
  static at(w: WorldView, x: number, y: number, reach: number): number {
    let best = -1, bd = Infinity;
    for (const r of w.regiments) for (const u of r.units) {
      const st = w.state[u];
      if (st !== State.Active && st !== State.Routing && st !== State.Surrendered) continue;
      const d = Math.hypot(w.x[u] - x, w.y[u] - y) - r.type.radius;
      if (d < reach && d < bd) { bd = d; best = r.index; }
    }
    return best;
  }

  show(i: number) { this.shown = i; this.follow = false; this.key = ''; this.root.classList.toggle('hidden', i < 0); }

  /** Where the regiment's men are, or null when they are gone. */
  centre(w: WorldView) {
    const r = w.regiments[this.shown];
    let x = 0, y = 0, n = 0;
    for (const u of r?.units ?? []) if (w.state[u] === State.Active || w.state[u] === State.Routing) { x += w.x[u]; y += w.y[u]; n++; }
    return n ? { x: x / n, y: y / n } : null;
  }

  update(w: WorldView) {
    const r = w.regiments[this.shown];
    if (!r) return;
    const t = tally(r, w.state), f = w.factions[r.faction], ship = !!r.type.ship, naval = ship && !!w.scenario.naval;
    const morale = Math.round(Math.max(0, Math.min(1, r.morale)) * 100);
    const doing = !r.arrived ? 'Not yet arrived' : r.surrendered ? 'Surrendered' : t.menAlive === 0 ? (ship ? 'Sunk' : 'Gone from the field') : r.routed ? 'Running away' : r.engaged > 0 ? 'Fighting' : ORDER_TEXT[r.order] ?? r.order;
    const key = [this.shown, t.menAlive, morale, doing, this.follow].join();
    if (key === this.key) return;
    this.key = key;
    const x = el('button', 'x', '✕'); x.title = tr('Close'); x.onclick = () => this.show(-1);
    const go = el('button', this.follow ? 'on' : '', tr(this.follow ? 'Stop following' : 'Follow them'));
    go.onclick = () => { this.follow = !this.follow; this.key = ''; this.update(w); };
    const kv = (k: string, v: string) => el('div', 'kv', el('span', '', tr(k)), el('span', '', v));
    const meter = (v: number) => { const i = el('i'); i.style.width = `${v}%`; return el('div', 'meter', i); };
    const sw = el('span', 'swatch'); sw.style.background = f.color;
    const lost = lossesText(t, naval);
    this.root.replaceChildren(x, el('h3', '', r.def.name), el('div', 'force sub', sw, el('span', '', f.name)),
      el('div', 'sub', tr(UNIT_TYPES[r.def.unitType].name)),
      ...(r.def.commander ? [kv('Commander', r.def.commander)] : []),
      kv(ship ? 'Ships' : 'Strength', `${t.menAlive.toLocaleString()} / ${t.men.toLocaleString()}`), meter(t.men ? (t.menAlive / t.men) * 100 : 0),
      ...(r.type.crewServed && !ship ? [] : [kv('Courage', `${morale}%`), meter(morale)]),
      kv('Now', tr(doing)),
      ...(lost ? [el('div', 'sub', lost)] : []),
      el('div', 'btns', go));
  }
}
