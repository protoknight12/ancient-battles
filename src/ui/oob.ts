/**
 * Order of battle: the armies, divisions, regiments and named commanders of a battle.
 *
 * - A panel listing each side, its overall commander, its divisions with their commanders,
 *   and the regiments in each division with live strength and status.
 * - Commander markers on the map: a regiment's own commander (def.commander) is pinned to his
 *   man in the front rank; a division commander without a regiment of his own stands behind
 *   his division. Fallen commanders leave a † marker where they fell.
 * - A hover card with the commander's title, dates, a short bio and his fate in the battle.
 *
 * Data format: see "Divisions and commanders" in PROJECT_NOTES.md.
 */
import type { Camera } from '../gpu/renderer';
import type { CommanderDef, DivisionDef, Scenario } from '../sim/types';
import { State, type Regiment } from '../sim/world';
import type { WorldView as World } from '../sim/view';



interface Group {
  div: DivisionDef;
  regs: Regiment[];
  countEl: HTMLElement;
  rowEl: HTMLElement;
  regRows: { r: Regiment; countEl: HTMLElement; statusEl: HTMLElement; row: HTMLElement; cmdEl: HTMLElement | null }[];
  cmdEl: HTMLElement | null;
}

interface Marker {
  el: HTMLElement;
  name: string;
  /** Pinned to this regiment's commander unit... */
  reg: Regiment | null;
  /** ...or standing behind this division. */
  group: Group | null;
  fallen: boolean;
}

const FORM_NAMES: Record<string, string> = {
  line: 'line', phalanx: 'phalanx', shieldwall: 'shield wall', column: 'column', orb: 'orb',
  crescent: 'crescent', wedge: 'wedge', loose: 'loose order',
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class OrderOfBattle {
  private scenario!: Scenario;
  private world!: World;
  private groups: Group[] = [];
  private markers: Marker[] = [];
  private bios = new Map<string, CommanderDef>();
  private cardFor: HTMLElement | null = null;
  /** Every name link, so a fallen commander is struck through everywhere. */
  private links = new Map<string, HTMLElement[]>();
  showMarkers = true;

  constructor(
    private panel: HTMLElement,
    private layer: HTMLElement,
    private card: HTMLElement,
    /** Called when the user clicks a commander or regiment: centre the camera there. */
    private focus: (x: number, y: number) => void,
    private prefs: { get: (k: string, d: string) => string; set: (k: string, v: string) => void },
  ) {}

  /** Commander details by name (falls back to a bare entry for unlisted names). */
  commander(name: string, fallbackTitle?: string): CommanderDef {
    return this.bios.get(name) ?? { name, title: fallbackTitle };
  }

  setScenario(scenario: Scenario, world: World) {
    this.scenario = scenario;
    this.world = world;
    this.bios = new Map((scenario.commanders ?? []).map((c) => [c.name, c]));
    this.hideCard();
    this.links.clear();
    this.buildGroups();
    this.buildPanel();
    this.buildMarkers();
  }

  // ------------------------------------------------------------------ data

  private buildGroups() {
    const sc = this.scenario, w = this.world;
    const divs = sc.divisions ?? [];
    const byId = new Map(divs.map((d) => [d.id, d]));
    const groups = new Map<string, { div: DivisionDef; regs: Regiment[] }>();
    for (const d of divs) groups.set(d.id, { div: d, regs: [] });
    for (const r of w.regiments) {
      let key = r.def.division && byId.has(r.def.division) ? r.def.division : '';
      if (!key) {
        // No division: group the regiment under its faction.
        const f = w.factions[r.faction];
        key = '\u0000' + f.id;
        if (!groups.has(key)) groups.set(key, { div: { id: key, name: f.name, faction: f.id }, regs: [] });
      }
      groups.get(key)!.regs.push(r);
    }
    this.groups = [...groups.values()]
      .filter((g) => g.regs.length || g.div.commander)
      .map((g) => ({ ...g, countEl: el('span'), rowEl: el('div'), regRows: [], cmdEl: null }));
  }

  private factionOf(id: string) {
    return this.world.factions.find((f) => f.id === id) ?? this.world.factions[0];
  }

  private sideName(side: number) {
    const sc = this.scenario;
    return sc.sideNames?.[side] ?? sc.factions.find((f) => f.side === side)?.name ?? `Side ${side + 1}`;
  }

  // ------------------------------------------------------------------ panel

  private cmdLink(name: string, fallbackTitle?: string) {
    const a = el('span', 'cmd', name);
    a.dataset.name = name;
    if (!this.links.has(name)) this.links.set(name, []);
    this.links.get(name)!.push(a);
    if (fallbackTitle) a.dataset.title = fallbackTitle;
    a.addEventListener('mouseenter', () => this.showCard(a));
    a.addEventListener('mouseleave', () => this.hideCard(a));
    a.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = this.markers.find((mk) => mk.name === name);
      const p = m && this.markerPos(m);
      if (p) this.focus(p.x, p.y);
    });
    return a;
  }

  private buildPanel() {
    const p = this.panel, sc = this.scenario;
    p.replaceChildren();
    const head = el('div', 'oob-head');
    const title = el('span', undefined, 'Order of battle');
    const tog = el('span', 'oob-tog');
    head.append(title, tog);
    const body = el('div', 'oob-body');
    const open = this.prefs.get('oob', '1') === '1';
    body.classList.toggle('hidden', !open);
    tog.textContent = open ? '▾' : '▸';
    head.onclick = () => {
      const now = body.classList.toggle('hidden');
      tog.textContent = now ? '▸' : '▾';
      this.prefs.set('oob', now ? '0' : '1');
    };
    p.append(head, body);

    const sides = [...new Set(sc.factions.map((f) => f.side))].sort();
    for (const side of sides) {
      body.appendChild(el('div', 'side-head', this.sideName(side)));
      const army = sc.armies?.find((a) => a.side === side);
      if (army) {
        const row = el('div', 'oob-army');
        row.append(el('span', undefined, army.name));
        if (army.commander) {
          row.append(el('span', 'sep', ' · '), this.cmdLink(army.commander));
        }
        body.appendChild(row);
      }
      for (const g of this.groups) {
        const f = this.factionOf(g.div.faction);
        if (f.side !== side) continue;
        const box = el('div', 'oob-div');
        const row = g.rowEl;
        row.className = 'oob-drow';
        const tw = el('span', 'twisty');
        const sw = el('span', 'swatch'); sw.style.background = f.color;
        const nm = el('span', 'dname', g.div.name);
        g.countEl.className = 'count';
        row.append(tw, sw, nm, g.countEl);
        box.appendChild(row);
        if (g.div.commander) {
          const c = el('div', 'oob-dcmd');
          g.cmdEl = this.cmdLink(g.div.commander, g.div.commanderTitle);
          c.append(g.cmdEl);
          const t = this.commander(g.div.commander, g.div.commanderTitle).title;
          if (t) c.append(el('span', 'ctitle', t));
          box.appendChild(c);
        } else if (g.div.commanderTitle) {
          box.appendChild(el('div', 'oob-dcmd none', g.div.commanderTitle));
        }
        // Details (note and regiments) open when the division row is clicked.
        const regs = el('div', 'oob-regs');
        if (g.div.note) regs.appendChild(el('div', 'oob-note', g.div.note));
        const key = 'oob:' + sc.id + ':' + g.div.id;
        regs.classList.toggle('hidden', this.prefs.get(key, '0') !== '1');
        tw.textContent = regs.classList.contains('hidden') ? '▸' : '▾';
        for (const r of g.regs) {
          const rr = el('div', 'oob-reg');
          const name = el('span', 'rname', r.def.name);
          rr.append(name);
          let cmdEl: HTMLElement | null = null;
          if (r.def.commander && r.def.commander !== g.div.commander) {
            cmdEl = this.cmdLink(r.def.commander);
            rr.append(el('span', 'sep', ' · '), cmdEl);
          } else if (r.def.commander) cmdEl = g.cmdEl;
          const status = el('span', 'status');
          const count = el('span', 'count');
          rr.append(status, count);
          rr.title = 'Click to look at this regiment';
          rr.onclick = () => this.focusRegiment(r);
          regs.appendChild(rr);
          g.regRows.push({ r, countEl: count, statusEl: status, row: rr, cmdEl });
        }
        row.onclick = () => {
          const hid = regs.classList.toggle('hidden');
          tw.textContent = hid ? '▸' : '▾';
          this.prefs.set(key, hid ? '0' : '1');
        };
        row.title = 'Click to show or hide the regiments';
        box.appendChild(regs);
        body.appendChild(box);
      }
    }
    this.update();
  }

  private focusRegiment(r: Regiment) {
    const p = this.regimentCentre(r, false);
    if (p) this.focus(p.x, p.y);
    else this.focus(r.def.x, r.def.y);
  }

  /** Live strength and status. Call a few times a second. */
  update() {
    const w = this.world;
    for (const g of this.groups) {
      let men = 0, alive = 0, arrived = false;
      for (const rr of g.regRows) {
        const r = rr.r;
        const per = r.def.menPerUnit ?? 1;
        let a = 0;
        for (const u of r.units) if (w.state[u] === State.Active || w.state[u] === State.Waiting) a++;
        men += r.initial * per;
        alive += a * per;
        if (r.arrived) arrived = true;
        rr.countEl.textContent = (a * per).toLocaleString();
        let st = '', cls = '';
        if (!r.arrived) { st = 'not yet arrived'; cls = 'later'; }
        else if (r.surrendered) { st = 'surrendered'; cls = 'bad'; }
        else if (a === 0 && !(r.routed && r.alive > 0)) { st = 'destroyed'; cls = 'bad'; }
        else if (r.routed) { st = 'routing'; cls = 'bad'; }
        else if (r.engaged > 0) { st = 'fighting'; cls = 'fight'; }
        else st = FORM_NAMES[r.form] ?? r.form;
        rr.statusEl.textContent = st;
        rr.statusEl.className = 'status ' + cls;
        rr.row.classList.toggle('dim', !r.arrived || a === 0);
      }
      g.countEl.textContent = `${alive.toLocaleString()} / ${men.toLocaleString()}`;
      g.rowEl.classList.toggle('dim', !arrived && g.regRows.length > 0);
    }
    for (const r of w.regiments) if (r.def.commander && r.commanderUnit >= 0) this.markFallen(r.def.commander, r);
  }

  private markFallen(name: string, r: Regiment) {
    const st = this.world.state[r.commanderUnit];
    const fallen = st === State.Dead || st === State.Drowned;
    for (const a of this.links.get(name) ?? []) {
      a.classList.toggle('fallen', fallen);
      a.classList.toggle('captive', !fallen && st === State.Surrendered);
    }
  }

  // ------------------------------------------------------------------ map markers

  private buildMarkers() {
    this.layer.replaceChildren();
    this.markers = [];
    const pinned = new Set<string>();
    for (const r of this.world.regiments) {
      if (!r.def.commander || r.commanderUnit < 0) continue;
      pinned.add(r.def.commander);
      this.markers.push(this.makeMarker(r.def.commander, r, null));
    }
    for (const g of this.groups) {
      const c = g.div.commander;
      if (!c || pinned.has(c) || !g.regs.length) continue;
      pinned.add(c);
      this.markers.push(this.makeMarker(c, null, g));
    }
  }

  private makeMarker(name: string, reg: Regiment | null, group: Group | null): Marker {
    const faction = reg ? this.world.factions[reg.faction] : this.factionOf(group!.div.faction);
    const m = el('div', 'cmd-marker');
    const pen = el('span', 'pennant'); pen.style.background = faction.color;
    const label = el('span', 'cname', name);
    m.append(pen, label);
    m.dataset.name = name;
    const div = group?.div ?? this.scenario.divisions?.find((d) => d.id === reg?.def.division);
    if (div?.commanderTitle) m.dataset.title = div.commanderTitle;
    m.addEventListener('mouseenter', () => this.showCard(m));
    m.addEventListener('mouseleave', () => this.hideCard(m));
    this.layer.appendChild(m);
    return { el: m, name, reg, group, fallen: false };
  }

  private regimentCentre(r: Regiment, behind: boolean) {
    const w = this.world;
    let sx = 0, sy = 0, n = 0;
    for (const u of r.units) if (w.state[u] === State.Active) { sx += w.x[u]; sy += w.y[u]; n++; }
    if (!n) return null;
    const cx = sx / n, cy = sy / n;
    if (!behind) return { x: cx, y: cy };
    // Rearmost man along the regiment's facing.
    const fx = Math.cos(r.facing), fy = Math.sin(r.facing);
    let back = 0;
    for (const u of r.units) if (w.state[u] === State.Active) back = Math.min(back, (w.x[u] - cx) * fx + (w.y[u] - cy) * fy);
    return { x: cx + fx * (back - 6), y: cy + fy * (back - 6) };
  }

  private markerPos(m: Marker): { x: number; y: number } | null {
    const w = this.world;
    if (m.reg) {
      const r = m.reg, u = r.commanderUnit;
      if (!r.arrived) return null;
      const st = w.state[u];
      if (st === State.Fled || st === State.Waiting) return null;
      return { x: w.x[u], y: w.y[u] };
    }
    // Division commander: behind the largest regiment still standing in his division.
    let best: Regiment | null = null, bestN = 0;
    for (const r of m.group!.regs) {
      if (!r.arrived || r.routed || r.surrendered) continue;
      if (r.alive > bestN) { best = r; bestN = r.alive; }
    }
    return best ? this.regimentCentre(best, true) : null;
  }

  /** Position the markers. Call every frame. */
  updateMarkers(cam: Camera, canvas: HTMLCanvasElement) {
    const dpr = canvas.width / canvas.clientWidth;
    const w = this.world;
    this.layer.classList.toggle('hidden', !this.showMarkers);
    if (!this.showMarkers) return;
    // Labels shrink when zoomed far out so they don't hide the battle.
    const small = cam.zoom / dpr < 1.2;
    for (const m of this.markers) {
      const p = this.markerPos(m);
      if (!p) { m.el.style.display = 'none'; continue; }
      if (m.reg) {
        const st = w.state[m.reg.commanderUnit];
        const fallen = st === State.Dead || st === State.Drowned;
        if (fallen !== m.fallen) {
          m.fallen = fallen;
          m.el.classList.toggle('fallen', fallen);
          (m.el.lastChild as HTMLElement).textContent = (fallen ? '† ' : '') + m.name;
        }
        m.el.classList.toggle('captive', st === State.Surrendered);
      }
      const x = ((p.x - cam.x) * cam.zoom + canvas.width / 2) / dpr;
      const y = ((p.y - cam.y) * cam.zoom + canvas.height / 2) / dpr;
      if (x < -100 || y < -40 || x > canvas.clientWidth + 100 || y > canvas.clientHeight + 40) { m.el.style.display = 'none'; continue; }
      m.el.style.display = '';
      m.el.classList.toggle('small', small);
      m.el.classList.toggle('rear', !m.reg);
      m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  // ------------------------------------------------------------------ hover card

  private showCard(anchor: HTMLElement) {
    const name = anchor.dataset.name!;
    const c = this.commander(name, anchor.dataset.title);
    const rows: HTMLElement[] = [el('div', 'cc-name', c.name)];
    if (c.title) rows.push(el('div', 'cc-title', c.title));
    if (c.life) rows.push(el('div', 'cc-life', c.life));
    if (c.bio) rows.push(el('div', 'cc-bio', c.bio));
    if (c.fate) {
      const f = el('div', 'cc-fate');
      f.append(el('b', undefined, 'In this battle: '), document.createTextNode(c.fate));
      rows.push(f);
    }
    if (!c.bio && !c.fate) rows.push(el('div', 'cc-none', 'No more is recorded about him.'));
    this.card.replaceChildren(...rows);
    this.card.classList.remove('hidden');
    this.cardFor = anchor;
    const b = anchor.getBoundingClientRect();
    const cw = this.card.offsetWidth, ch = this.card.offsetHeight;
    let x = b.left, y = b.bottom + 6;
    if (x + cw > window.innerWidth - 8) x = window.innerWidth - cw - 8;
    if (y + ch > window.innerHeight - 8) y = b.top - ch - 6;
    this.card.style.left = `${Math.max(8, x)}px`;
    this.card.style.top = `${Math.max(8, y)}px`;
  }

  private hideCard(anchor?: HTMLElement) {
    if (anchor && this.cardFor !== anchor) return;
    this.card.classList.add('hidden');
    this.cardFor = null;
  }

  // ------------------------------------------------------------------ briefing

  /** "Commanders" list for the briefing card, or null when the battle names none. */
  briefingList(): HTMLElement | null {
    const sc = this.scenario;
    const items: { name: string; role: string; title?: string }[] = [];
    const seen = new Set<string>();
    const add = (name: string | undefined, role: string, title?: string) => {
      if (!name || seen.has(name)) return;
      seen.add(name);
      items.push({ name, role, title });
    };
    const sides = [...new Set(sc.factions.map((f) => f.side))].sort();
    const box = el('div', 'b-cmds');
    for (const side of sides) {
      items.length = 0;
      const army = sc.armies?.find((a) => a.side === side);
      add(army?.commander, army ? `in command of the ${army.name.replace(/^the /i, '').replace(/^Army\b/, 'army')}` : '');
      for (const g of this.groups) {
        if (this.factionOf(g.div.faction).side !== side) continue;
        add(g.div.commander, g.div.name, g.div.commanderTitle);
        for (const r of g.regs) add(r.def.commander, r.def.name);
      }
      if (!items.length) continue;
      const col = el('div', 'b-side');
      col.append(el('div', 'side-head', this.sideName(side)));
      for (const it of items) {
        const row = el('div', 'b-cmd');
        row.append(this.cmdLink(it.name, it.title));
        if (it.role) row.append(el('span', 'role', it.role));
        col.append(row);
      }
      box.append(col);
    }
    return box.childElementCount ? box : null;
  }
}
