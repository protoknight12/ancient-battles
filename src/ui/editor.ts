/**
 * The battle creator: a panel for sculpting terrain, setting up factions and regiments, naming provinces and picking
 * music. It edits a BattleDoc (scenarios/custom.ts) and asks main.ts to redraw it. Every change is saved at once.
 */
import type { Camera, Renderer } from '../gpu/renderer';
import type { Scenario } from '../sim/types';
import { UNIT_TYPES } from '../sim/unitTypes';
import { Terrain } from '../sim/terrain';
import { fbm } from '../scenarios/noise';
import { parseYouTube } from '../audio/music';
import {
  CELL, FLAGS, FORMATIONS, ORDERS_OFFERED, SIZES, SPEEDS, WORK_KINDS, circles, decode, encode, grid, isGun, newDoc, newId, playProblem, toScenario,
  type BattleDoc,
} from '../scenarios/custom';
import { codes, saveCode, removeCode } from './store';
import { flagDesigner } from './flagEditor';
import { CATALOG, ERAS, countLabel, kindOf, stats, type Era } from '../scenarios/unitCatalog';

export interface EditorHost {
  renderer: Renderer;
  cam: Camera;
  /** Draw this battle without running it. `fit` moves the camera to show the whole map. */
  preview(sc: Scenario, fit: boolean): Promise<void>;
  play(doc: BattleDoc): void;
  close(): void;
  hideUi(): void;
  /** The list of saved battles changed. */
  listChanged(doc: BattleDoc | null, removed?: string): void;
}

type Tab = 'Map' | 'Terrain' | 'Factions' | 'Units' | 'Build' | 'Regions';
type Tool = (typeof WORK_KINDS)[number] | 'fort' | 'erase';
const TOOLS: [Tool, string][] = [['wall', 'Stone wall'], ['palisade', 'Palisade'], ['gate', 'Gate'], ['sandbags', 'Sandbags'],
  ['trench', 'Trench'], ['wire', 'Barbed wire'], ['fort', 'Fort'], ['erase', 'Erase']];
const TOOL_COLOURS: Record<(typeof WORK_KINDS)[number], string> = {
  wall: '#e8e2d0', palisade: '#b98345', gate: '#ffd24a', sandbags: '#d8c48c', trench: '#5b4630', wire: '#9aa0a8',
};
/** How to look around while the left button draws. */
const MOVE_HINT = matchMedia('(pointer: coarse)').matches ? 'Two fingers move and zoom the map.' : 'To move the map, hold the right mouse button and drag, or press W A S D. The wheel zooms.';
/** A gate is one piece of wall this long (metres). */
const GATE = 16;
type Brush = 'raise' | 'lower' | 'paint' | 'smooth' | 'move';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
/** The unit's drawing; men are small in theirs, so they are shown closer. */
const unitPicture = (id: string) => {
  const e = el('span', { className: 'ed-pic' + (['Vehicle', 'Aircraft', 'Ship', 'Siege machine', 'Fortification', 'Gun'].includes(kindOf(UNIT_TYPES[id])) ? '' : ' near') });
  e.style.backgroundImage = `url(${import.meta.env.BASE_URL}art/units/${id}.svg)`;
  return e;
};
const button = (text: string, onclick: () => void, className = ''): HTMLElement => el('button', { type: 'button', textContent: text, onclick, className });
const field = (label: string, control: HTMLElement): HTMLElement => el('label', {}, el('span', { textContent: label }), control);
const select = <T extends string | number>(options: [T, string][], value: T, onChange: (v: T) => void) => {
  const s = el('select', {}, ...options.map(([v, text]) => el('option', { value: String(v), textContent: text })));
  s.value = String(value);
  s.onchange = () => onChange(options[s.selectedIndex][0]);
  return s;
};
const input = (type: string, value: string | number, onChange: (v: string) => void, extra: Partial<HTMLInputElement> = {}) => {
  const i = el('input', { type, ...extra });
  i.value = String(value);
  i.onchange = () => onChange(i.value);
  return i;
};

export class Editor {
  active = false;
  doc!: BattleDoc;
  private tab: Tab = 'Terrain';
  private brush: Brush = 'raise';
  private radius = 80;
  private strength = 4;
  private level = 30;
  private selReg = -1;
  private selProv = -1;
  private faction = 0;
  private tool: Tool = 'wall';
  private fort = { size: 96, material: 'wall' as 'wall' | 'palisade', gate: 0, towers: true };
  /** Faction whose flag is being designed, or -1. */
  private flagOf = -1;
  private region = 0;
  private adding = false;
  /** The unit picker is open. */
  private picking = false;
  private pickEra: Era | '' = '';
  private pickText = '';
  private unit = { unitType: 'hoplite', men: 200 };
  private undoStack: BattleDoc[] = [];
  /** The document as of the last saved change (the undo point for the next one). */
  private last!: BattleDoc;
  private sc!: Scenario;
  private terrain!: Terrain;
  private queue: Promise<void> = Promise.resolve();
  /** The pointer gesture in progress. */
  private drag: { kind: 'paint' | 'reg' | 'prov' | 'line'; moved: boolean; x: number; y: number; x2?: number; y2?: number } | null = null;
  private msg = el('div', { className: 'ed-msg' });
  private body = el('div', { className: 'ed-body' });
  private collapsed = false;

  constructor(private root: HTMLElement, private host: EditorHost) {}

  async open(doc: BattleDoc) {
    this.active = true;
    this.doc = doc;
    this.last = structuredClone(doc);
    this.undoStack = [];
    this.selReg = this.selProv = this.flagOf = -1;
    this.faction = this.region = 0;
    this.adding = this.picking = false;
    this.say('');
    this.root.classList.remove('hidden');
    this.build();
    await this.redraw(true);
  }

  hide() {
    this.active = false;
    this.drag = null;
    this.root.classList.add('hidden');
  }

  say(text: string) { this.msg.textContent = text; }

  private redraw(fit = false) {
    // One at a time: loading the renderer is asynchronous.
    this.queue = this.queue.then(async () => {
      if (!this.active) return;
      this.sc = toScenario(this.doc);
      this.terrain = new Terrain(this.sc.terrain);
      await this.host.preview(this.sc, fit);
    }).catch((err) => { console.error(err); this.say(String(err.message ?? err)); });
    return this.queue;
  }

  /** Record a change: undo point, save, redraw. */
  private commit(rebuild = true) {
    this.undoStack.push(this.last);
    if (this.undoStack.length > 30) this.undoStack.shift();
    this.last = structuredClone(this.doc);
    void this.save();
    if (rebuild) this.build();
    void this.redraw();
  }

  private async save() {
    try {
      saveCode(this.doc.id, await encode(this.doc));
      this.host.listChanged(this.doc);
    } catch (err) {
      console.error(err);
      this.say('Could not save in this browser. Use "Download" so you don\'t lose your work.');
    }
  }

  private undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.doc = prev;
    this.last = structuredClone(prev);
    this.selReg = this.selProv = -1;
    if (this.flagOf >= prev.factions.length) this.flagOf = -1;
    this.faction = Math.min(this.faction, prev.factions.length - 1);
    this.region = Math.max(0, Math.min(this.region, prev.regions.length - 1));
    void this.save();
    this.build();
    void this.redraw();
  }

  // ------------------------------------------------------------------ map gestures (world metres)

  /** Returns true if the editor uses this gesture (otherwise it pans the map). */
  down(x: number, y: number): boolean {
    this.drag = null;
    if (this.tab === 'Terrain') { if (this.brush !== 'move') this.drag = { kind: 'paint', moved: false, x, y }; } else if (this.tab === 'Build' && this.tool !== 'fort' && this.tool !== 'erase') this.drag = { kind: 'line', moved: false, ...this.onMap(x, y) };
    else if (this.tab === 'Units' && !this.adding) {
      const r = this.regimentAt(x, y);
      if (r >= 0) { this.picking = false; this.selReg = r; this.faction = this.doc.regiments[r].faction; this.drag = { kind: 'reg', moved: false, x, y }; this.build(); }
    } else if (this.tab === 'Regions' && !this.adding) {
      const near = 24 / this.host.cam.zoom;
      const p = this.doc.provinces.findIndex((v) => Math.hypot(v.x - x, v.y - y) < near);
      if (p >= 0) { this.selProv = p; this.drag = { kind: 'prov', moved: false, x, y }; this.build(); }
    }
    return !!this.drag;
  }

  move(x: number, y: number) {
    const d = this.drag;
    if (!d) return;
    d.moved = true;
    if (d.kind === 'line') {
      const p = this.onMap(x, y);
      d.x2 = p.x; d.y2 = p.y;
    } else if (d.kind === 'paint') {
      // Dab at even intervals along the stroke, however far apart the pointer events are.
      const gap = this.radius / 3, len = Math.hypot(x - d.x, y - d.y);
      for (let t = gap; t <= len; t += gap) this.dab(d.x + ((x - d.x) * t) / len, d.y + ((y - d.y) * t) / len);
      const done = len - (len % gap);
      if (done) { d.x += ((x - d.x) * done) / len; d.y += ((y - d.y) * done) / len; }
    } else {
      const item = d.kind === 'reg' ? this.doc.regiments[this.selReg] : this.doc.provinces[this.selProv];
      const g = grid(this.doc.size);
      item.x = Math.round(Math.min(g.width, Math.max(0, x)));
      item.y = Math.round(Math.min(g.height, Math.max(0, y)));
    }
  }

  /** `tap` = the pointer barely moved. `used` = down() returned true. */
  up(x: number, y: number, tap: boolean, used: boolean) {
    const d = this.drag;
    this.drag = null;
    if (d) {
      if (d.kind === 'line') {
        if (d.moved) this.addLine(d.x, d.y, this.onMap(x, y));
        else if (this.tool === 'gate') this.addLine(d.x - GATE / 2, d.y, { x: d.x + GATE / 2, y: d.y });
      } else if (d.kind === 'paint') {
        this.dab(x, y);
        this.doc.h = Int16Array.from(this.sc.terrain.elevation, (v) => Math.round(v * 10));
        this.commit(false);
        void this.queue.then(() => this.warnStranded());
      } else if (d.moved) { this.commit(); if (d.kind === 'reg') this.warnStranded(); }
      return;
    }
    if (!tap || used) return;
    const g = grid(this.doc.size);
    if (x < 0 || y < 0 || x > g.width || y > g.height) return;
    if (this.tab === 'Build') {
      if (this.tool === 'fort') this.addFort(Math.round(x), Math.round(y));
      else if (this.tool === 'erase') this.erase(x, y);
    } else if (this.tab === 'Units') {
      if (this.adding) this.addRegiment(Math.round(x), Math.round(y));
      else if (this.selReg >= 0) { this.selReg = -1; this.build(); }
    } else if (this.tab === 'Regions') {
      if (this.adding) this.addProvince(Math.round(x), Math.round(y));
      else if (this.selProv >= 0) { this.selProv = -1; this.build(); }
    }
  }

  /** A second finger arrived: this was a pinch, not an edit. */
  cancel() {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    this.doc = structuredClone(this.last);
    void this.redraw();
  }

  private dab(x: number, y: number) {
    const t = this.sc.terrain, e = t.elevation, R = this.radius;
    const cw = t.width / (t.cols - 1), ch = t.height / (t.rows - 1);
    const before = this.brush === 'smooth' ? e.slice() : e;
    for (let r = Math.max(0, Math.floor((y - R) / ch)); r <= Math.min(t.rows - 1, Math.ceil((y + R) / ch)); r++) {
      for (let c = Math.max(0, Math.floor((x - R) / cw)); c <= Math.min(t.cols - 1, Math.ceil((x + R) / cw)); c++) {
        const f = 1 - Math.hypot(c * cw - x, r * ch - y) / R;
        if (f <= 0) continue;
        const i = r * t.cols + c;
        let v = e[i];
        if (this.brush === 'raise') v += this.strength * f * 0.5;
        else if (this.brush === 'lower') v -= this.strength * f * 0.5;
        else if (this.brush === 'paint') v += (this.level - v) * Math.min(1, f * 2);
        else {
          let sum = 0, n = 0;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && cc >= 0 && rr < t.rows && cc < t.cols) { sum += before[rr * t.cols + cc]; n++; }
          }
          v += (sum / n - v) * f;
        }
        e[i] = Math.min(1000, Math.max(-30, v));
      }
    }
    this.host.renderer.updateHeights();
  }

  /** A point snapped to the nearest end of an existing line (so walls join up), kept on the map. */
  private onMap(x: number, y: number) {
    const g = grid(this.doc.size), near = 14 / this.host.cam.zoom;
    for (const w of this.doc.works ?? []) {
      for (const [ex, ey] of [[w.x1, w.y1], [w.x2, w.y2]]) if (Math.hypot(ex - x, ey - y) < near) return { x: ex, y: ey };
    }
    return { x: Math.round(Math.min(g.width, Math.max(0, x))), y: Math.round(Math.min(g.height, Math.max(0, y))) };
  }

  private addLine(x1: number, y1: number, to: { x: number; y: number }) {
    const kind = this.tool;
    if (kind === 'fort' || kind === 'erase') return;
    let x2 = to.x, y2 = to.y;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 2) return;
    // A gate is always the same width: the drag only sets which way it runs.
    if (kind === 'gate') { x2 = x1 + ((x2 - x1) / len) * GATE; y2 = y1 + ((y2 - y1) / len) * GATE; }
    const g = grid(this.doc.size), cx = (v: number) => Math.round(Math.min(g.width, Math.max(0, v))), cy = (v: number) => Math.round(Math.min(g.height, Math.max(0, v)));
    (this.doc.works ??= []).push({ kind, x1: cx(x1), y1: cy(y1), x2: cx(x2), y2: cy(y2) });
    this.commit();
  }

  /** A square fort: four sides with a gate in one of them, and towers manned by the chosen faction. */
  private addFort(x: number, y: number) {
    const { size, material, gate, towers } = this.fort, h = size / 2, g = grid(this.doc.size);
    if (x - h < 0 || y - h < 0 || x + h > g.width || y + h > g.height) { this.say('The fort would stick out over the edge of the map.'); return; }
    const works = (this.doc.works ??= []);
    // Sides in order east, south, west, north.
    const corners = [[x + h, y - h], [x + h, y + h], [x - h, y + h], [x - h, y - h]];
    corners.forEach(([x1, y1], side) => {
      const [x2, y2] = corners[(side + 1) % 4];
      if (side !== gate) { works.push({ kind: material, x1, y1, x2, y2 }); return; }
      const ux = (x2 - x1) / size, uy = (y2 - y1) / size, a = (size - GATE) / 2, b = a + GATE;
      works.push({ kind: material, x1, y1, x2: x1 + ux * a, y2: y1 + uy * a },
        { kind: 'gate', x1: x1 + ux * a, y1: y1 + uy * a, x2: x1 + ux * b, y2: y1 + uy * b },
        { kind: material, x1: x1 + ux * b, y1: y1 + uy * b, x2, y2 });
    });
    if (towers) {
      for (const [tx, ty] of corners) {
        this.doc.regiments.push({
          name: 'Fort tower', faction: this.faction, unitType: 'tower', men: 1,
          x: Math.round(tx + (x - tx) * 0.1), y: Math.round(ty + (y - ty) * 0.1),
          facing: Math.round((Math.atan2(ty - y, tx - x) * 180) / Math.PI), width: 1, order: 'hold', formation: 'line', commander: '', delay: 0,
        });
      }
    }
    this.say('Now put your garrison inside (Units tab) and give it the order "hold" or "defend".');
    this.commit();
  }

  private erase(x: number, y: number) {
    const reach = Math.max(3, 14 / this.host.cam.zoom);
    const works = this.doc.works ?? [];
    for (let i = works.length - 1; i >= 0; i--) {
      const w = works[i], dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - w.x1 - dx * t, y - w.y1 - dy * t) < reach) { works.splice(i, 1); this.commit(); return; }
    }
  }

  private buildPane(): Node[] {
    const d = this.doc, f = this.fort, tool = this.tool;
    const hint = tool === 'fort' ? 'Tap the map to drop a fort.'
      : tool === 'erase' ? 'Tap a wall, trench or wire to remove it.'
        : tool === 'gate' ? 'Tap for a gate, or drag to set which way it runs. Start at the end of a wall to join them.'
          : 'Drag on the map to draw. Start at the end of another line to join them. ' + MOVE_HINT;
    const out: Node[] = [
      el('div', { className: 'ed-row' }, ...TOOLS.map(([t, text]) => button(text, () => { this.tool = t; this.say(''); this.build(); }, t === tool ? 'on' : ''))),
      el('div', { className: 'ed-hint', textContent: hint }),
    ];
    if (tool === 'fort') {
      out.push(
        field('Width', select([64, 96, 144, 208].map((n) => [n, n + ' m'] as [number, string]), f.size, (v) => { f.size = v; })),
        field('Walls', select<'wall' | 'palisade'>([['wall', 'Stone'], ['palisade', 'Timber palisade']], f.material, (v) => { f.material = v; })),
        field('Gate faces', select([[0, 'East'], [1, 'South'], [2, 'West'], [3, 'North']] as [number, string][], f.gate, (v) => { f.gate = v; })),
        field('Corner towers', select<number>([[1, 'Yes'], [0, 'No']], f.towers ? 1 : 0, (v) => { f.towers = !!v; })),
        field('Garrison faction', select(d.factions.map((v, i) => [i, v.name] as [number, string]), this.faction, (v) => { this.faction = v; })));
    }
    out.push(el('div', { className: 'ed-hint', textContent: 'Bunkers, machine-gun nests, trebuchets and other machines are in the Units tab.' }));
    return out;
  }

  private regimentAt(x: number, y: number): number {
    const reach = Math.max(4, 18 / this.host.cam.zoom);
    for (let i = this.doc.regiments.length - 1; i >= 0; i--) {
      const r = this.doc.regiments[i];
      const n = circles(this.doc, r), sp = UNIT_TYPES[r.unitType].radius * (r.formation === 'loose' ? 3.4 : 2.3);
      const a = (r.facing * Math.PI) / 180, dx = x - r.x, dy = y - r.y;
      const along = dx * Math.cos(a) + dy * Math.sin(a), across = dy * Math.cos(a) - dx * Math.sin(a);
      const files = Math.min(r.width, n);
      if (Math.abs(along) < (Math.ceil(n / files) * sp) / 2 + reach && Math.abs(across) < (files * sp) / 2 + reach) return i;
    }
    return -1;
  }

  private addRegiment(x: number, y: number) {
    const { unitType, men } = this.unit;
    const { ship } = UNIT_TYPES[unitType];
    if (!this.canStand(unitType, x, y)) { this.say(ship ? 'A ship needs water to float in.' : 'They can\'t stand there (deep water or a cliff).'); return; }
    const side = this.doc.factions[this.faction].side;
    const n = isGun(unitType) ? men : Math.max(1, Math.round(men / this.doc.per));
    this.doc.regiments.push({
      name: '', faction: this.faction, unitType, men, x, y, facing: side === 0 ? 0 : 180,
      width: Math.max(1, Math.round(Math.sqrt(n * 3))), order: 'advance', formation: 'line', commander: '', delay: 0,
    });
    this.selReg = this.doc.regiments.length - 1;
    this.adding = false;
    this.say('');
    this.commit();
  }

  private canStand(unitType: string, x: number, y: number) {
    const { ship, flies } = UNIT_TYPES[unitType];
    return flies || (ship ? this.terrain.depth(x, y) > 1 : this.terrain.walkable(x, y));
  }

  /** Regiments standing where they can't be (the ground was changed under them). */
  private stranded() {
    return this.doc.regiments.filter((r) => !this.canStand(r.unitType, r.x, r.y));
  }

  /** Offers to move stranded regiments to the nearest good ground. */
  private warnStranded() {
    const lost = this.stranded();
    if (!lost.length) return;
    const n = lost.length;
    this.msg.replaceChildren(`${n === 1 ? 'One regiment now stands' : n + ' regiments now stand'} in deep water, on dry land for a ship, or on a cliff. `,
      button(`Move ${n === 1 ? 'it' : 'them'} to good ground`, () => {
        const g = grid(this.doc.size);
        let failed = 0;
        for (const r of this.stranded()) {
          let best: { x: number; y: number } | null = null;
          for (let d = 10; d < Math.max(g.width, g.height) && !best; d += 10) {
            for (let a = 0; a < 24 && !best; a++) {
              const x = Math.round(r.x + Math.cos((a * Math.PI) / 12) * d), y = Math.round(r.y + Math.sin((a * Math.PI) / 12) * d);
              if (x > 5 && y > 5 && x < g.width - 5 && y < g.height - 5 && [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]].every(([dx, dy]) => this.canStand(r.unitType, x + dx, y + dy))) best = { x, y };
            }
          }
          if (best) Object.assign(r, best); else failed++;
        }
        this.say(failed ? 'There is no good ground for some of them on this map.' : '');
        this.commit();
      }));
  }

  private addProvince(x: number, y: number) {
    if (this.doc.provinces.length >= 64) { this.say('64 provinces is the most a map can have.'); return; }
    if (!this.doc.regions.length) this.doc.regions.push({ name: 'New region', water: false });
    const water = this.terrain.isWater(x, y);
    // Water provinces need a water region and land ones a land region.
    if (this.doc.regions[this.region]?.water !== water) {
      let i = this.doc.regions.findIndex((r) => r.water === water);
      if (i < 0) i = this.doc.regions.push({ name: water ? 'New sea' : 'New region', water }) - 1;
      this.region = i;
    }
    this.doc.provinces.push({ name: `Province ${this.doc.provinces.length + 1}`, region: this.region, x, y });
    this.selProv = this.doc.provinces.length - 1;
    this.adding = false;
    this.say('');
    this.commit();
  }

  /** Selection and seed marks, drawn on the labels canvas in device pixels. */
  overlay(ctx: CanvasRenderingContext2D) {
    if (!this.active) return;
    const { cam } = this.host, cv = ctx.canvas, g = grid(this.doc.size);
    const sx = (x: number) => (x - cam.x) * cam.zoom + cv.width / 2, sy = (y: number) => (y - cam.y) * cam.zoom + cv.height / 2;
    const dpr = cv.width / (cv.clientWidth || cv.width);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineWidth = 2 * dpr;
    const ring = (x: number, y: number, r: number, color: string) => {
      ctx.beginPath(); ctx.arc(sx(x), sy(y), r, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.stroke();
    };
    ctx.strokeStyle = '#c9a55a';
    ctx.strokeRect(sx(0), sy(0), g.width * cam.zoom, g.height * cam.zoom);
    if (this.tab === 'Units') {
      this.doc.regiments.forEach((r, i) => {
        const a = (r.facing * Math.PI) / 180, x = sx(r.x), y = sy(r.y), len = 26 * dpr;
        ring(r.x, r.y, (i === this.selReg ? 14 : 8) * dpr, i === this.selReg ? '#fff' : this.doc.factions[r.faction].color);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
      });
    } else if (this.tab === 'Build') {
      const line = (x1: number, y1: number, x2: number, y2: number, color: string) => {
        ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(sx(x1), sy(y1)); ctx.lineTo(sx(x2), sy(y2)); ctx.stroke();
      };
      for (const w of this.doc.works ?? []) {
        line(w.x1, w.y1, w.x2, w.y2, TOOL_COLOURS[w.kind]);
        ring(w.x1, w.y1, 3 * dpr, '#2a1f17'); ring(w.x2, w.y2, 3 * dpr, '#2a1f17');
      }
      const d = this.drag;
      if (d?.kind === 'line' && d.x2 !== undefined) line(d.x, d.y, d.x2, d.y2!, '#fff');
    } else if (this.tab === 'Regions') {
      ctx.font = `${13 * dpr}px system-ui`;
      ctx.textAlign = 'center';
      this.doc.provinces.forEach((p, i) => {
        ring(p.x, p.y, 6 * dpr, i === this.selProv ? '#fff' : '#2a1f17');
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2a1f17'; ctx.lineWidth = 3 * dpr;
        ctx.strokeText(p.name, sx(p.x), sy(p.y) - 10 * dpr); ctx.fillText(p.name, sx(p.x), sy(p.y) - 10 * dpr);
        ctx.lineWidth = 2 * dpr;
      });
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ panel

  private build() {
    const scroll = this.body.scrollTop;
    const tabs = (['Map', 'Terrain', 'Factions', 'Units', 'Build', 'Regions'] as Tab[]).map((t) =>
      button(t, () => { this.tab = t; this.flagOf = -1; this.adding = this.picking = false; this.collapsed = false; this.say(''); this.build(); }, t === this.tab ? 'on' : ''));
    const bar = el('div', { className: 'ed-row' },
      button('▶ Play', () => this.play(), 'ed-play'),
      button('↶ Undo', () => this.undo()),
      button('Share', () => void this.share()),
      button(this.collapsed ? '▴' : '▾', () => { this.collapsed = !this.collapsed; this.build(); }),
      button('⛶', () => this.host.hideUi()),
      button('✕', () => this.host.close()));
    const panes: Record<Tab, () => Node[]> = {
      Map: () => this.mapPane(), Terrain: () => this.terrainPane(), Factions: () => this.factionPane(),
      Units: () => this.unitPane(), Build: () => this.buildPane(), Regions: () => this.regionPane(),
    };
    this.body.replaceChildren(...panes[this.tab]());
    this.body.classList.toggle('hidden', this.collapsed);
    this.root.replaceChildren(bar, el('div', { className: 'ed-row ed-tabs' }, ...tabs), this.msg, this.body);
    this.body.scrollTop = scroll;
  }

  private play() {
    const problem = playProblem(this.doc);
    if (problem) { this.say(problem); return; }
    if (this.stranded().length) { this.warnStranded(); return; }
    this.host.play(this.doc);
  }

  private async share() {
    const url = `${location.origin}${location.pathname}#b=${await encode(this.doc)}`;
    try {
      await navigator.clipboard.writeText(url);
      this.say(`Link copied (${Math.ceil(url.length / 1000)}k characters). If a chat app cuts it off, send the downloaded file instead.`);
    } catch {
      // No clipboard access: show the link to copy by hand.
      const box = el('input', { type: 'text', readOnly: true, value: url });
      this.msg.replaceChildren('Copy this link: ', box);
      box.select();
    }
  }

  private mapPane(): Node[] {
    const d = this.doc;
    const saved = Object.keys(codes());
    const file = el('input', { type: 'file', accept: '.battle,text/plain', className: 'hidden' });
    file.onchange = async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const doc = await decode(await f.text());
        if (codes()[doc.id]) doc.id = newId(); // never overwrite a saved battle
        saveCode(doc.id, await encode(doc));
        this.host.listChanged(doc);
        await this.open(doc);
      } catch (err) { console.error(err); this.say('That file is not a battle from this creator.'); }
    };
    const others = saved.filter((id) => id !== d.id);
    return [
      field('Name', input('text', d.title, (v) => { d.title = v; this.commit(false); }, { maxLength: 80 })),
      field('Description', Object.assign(el('textarea', { rows: 3, maxLength: 2000, value: d.description }), {
        onchange: (e: Event) => { d.description = (e.target as HTMLTextAreaElement).value; this.commit(false); },
      })),
      field('Music (YouTube link)', input('url', d.youtube, (v) => {
        if (v.trim() && !parseYouTube(v)) { this.say('That is not a YouTube link.'); return; }
        d.youtube = v.trim(); this.say(''); this.commit(false);
      })),
      field('Map size', select(SIZES.map((s, i) => [i, s.name] as [number, string]), d.size, (v) => this.resizeMap(v))),
      field('Men per circle', select([1, 2, 5, 10, 20].map((n) => [n, String(n)] as [number, string]), d.per, (v) => { d.per = v; this.commit(); })),
      field('March speed', select(SPEEDS.map((n) => [n, n + '×'] as [number, string]), d.speed, (v) => { d.speed = v; this.commit(); })),
      el('div', { className: 'ed-row' },
        button('New battle', () => void this.open(newDoc())),
        button('Copy this one', () => { d.id = newId(); d.title = (d.title + ' (copy)').slice(0, 80); this.commit(); }),
        button('Download', () => void this.download()),
        button('Open file', () => file.click()),
        button('Delete', () => {
          if (!window.confirm(`Delete "${d.title}" from this browser? This cannot be undone.`)) return;
          removeCode(d.id);
          this.host.listChanged(null, d.id);
          void this.open(newDoc());
        })),
      ...(others.length ? [el('div', { className: 'ed-head', textContent: 'My other battles' }), ...others.map((id) => {
        const b = button('…', () => void decode(codes()[id]).then((doc) => this.open(doc)));
        void decode(codes()[id]).then((doc) => { b.textContent = doc.title; }).catch(() => { b.textContent = id + ' (damaged)'; });
        return b;
      })] : []),
      file,
    ];
  }

  private async download() {
    const a = el('a', {
      href: URL.createObjectURL(new Blob([await encode(this.doc)], { type: 'text/plain' })),
      download: (this.doc.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'battle') + '.battle',
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** Stretch the terrain and everything on it to the new size. */
  private resizeMap(size: number) {
    const d = this.doc, a = grid(d.size), b = grid(size);
    const h = new Int16Array(b.cols * b.rows);
    for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
      h[r * b.cols + c] = d.h[Math.round((r / (b.rows - 1)) * (a.rows - 1)) * a.cols + Math.round((c / (b.cols - 1)) * (a.cols - 1))];
    }
    for (const w of d.works ?? []) {
      w.x1 = Math.round((w.x1 * b.width) / a.width); w.x2 = Math.round((w.x2 * b.width) / a.width);
      w.y1 = Math.round((w.y1 * b.height) / a.height); w.y2 = Math.round((w.y2 * b.height) / a.height);
    }
    for (const p of [...d.regiments, ...d.provinces]) { p.x = Math.round((p.x * b.width) / a.width); p.y = Math.round((p.y * b.height) / a.height); }
    d.size = size;
    d.h = h;
    this.commit();
    void this.redraw(true);
  }

  private terrainPane(): Node[] {
    const slider = (label: string, value: number, min: number, max: number, step: number, unit: string, set: (v: number) => void) => {
      const out = el('b', { textContent: value + unit });
      const i = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
      i.oninput = () => { set(+i.value); out.textContent = i.value + unit; };
      return el('label', {}, el('span', {}, label + ' ', out), i);
    };
    const names: [Brush, string][] = [['raise', 'Raise'], ['lower', 'Lower'], ['paint', 'Set height'], ['smooth', 'Smooth'], ['move', '✋ Move map']];
    return [
      el('div', { className: 'ed-hint', textContent: this.brush === 'move' ? 'Drag to move the map. ' + MOVE_HINT : 'Drag on the map to sculpt. Below 0 m is water; very steep ground can\'t be climbed. ' + MOVE_HINT }),
      el('div', { className: 'ed-row' }, ...names.map(([b, text]) => button(text, () => { this.brush = b; this.build(); }, b === this.brush ? 'on' : ''))),
      ...(this.brush === 'move' ? [] : [slider('Brush size', this.radius, CELL * 2, 500, CELL, ' m', (v) => { this.radius = v; })]),
      ...(this.brush === 'paint' ? [slider('Height', this.level, -10, 200, 1, ' m', (v) => { this.level = v; })]
        : this.brush === 'smooth' || this.brush === 'move' ? [] : [slider('Strength', this.strength, 1, 20, 1, '', (v) => { this.strength = v; })]),
      el('div', { className: 'ed-row' },
        button('Flatten all', () => this.fill(() => 5)),
        button('Random hills', () => {
          const seed = Math.floor(Math.random() * 1000);
          this.fill((x, y) => (fbm(x / 350, y / 350, 4, seed) - 0.4) * 90);
        })),
    ];
  }

  private fill(height: (x: number, y: number) => number) {
    const g = grid(this.doc.size);
    this.doc.h = Int16Array.from({ length: g.cols * g.rows }, (_, i) =>
      Math.round(Math.max(-30, height((i % g.cols) * CELL, Math.floor(i / g.cols) * CELL)) * 10));
    this.say('');
    this.commit(false);
    void this.queue.then(() => this.warnStranded());
  }

  private factionPane(): Node[] {
    const d = this.doc;
    const designing = d.factions[this.flagOf];
    if (designing) {
      return flagDesigner(designing, () => this.commit(false), () => { this.flagOf = -1; this.build(); }, () => this.build());
    }
    const rows = d.factions.map((f, i) => el('div', { className: 'ed-card' },
      field('Name', input('text', f.name, (v) => { f.name = v; this.commit(false); }, { maxLength: 40 })),
      el('div', { className: 'ed-row' },
        input('color', f.color, (v) => { f.color = v; this.commit(false); }, { title: 'Colour' }),
        ...(f.design ? [] : [select(FLAGS.map((n) => [n, n] as [string, string]), f.flag, (v) => { f.flag = v; this.commit(false); })]),
        button(f.design ? 'Edit flag' : 'Make flag', () => { this.flagOf = i; this.build(); }),
        select<0 | 1>([[0, 'First side'], [1, 'Second side']], f.side, (v) => { f.side = v; this.commit(false); }),
        ...(d.factions.length > 1 ? [button('✕', () => {
          if (d.regiments.some((r) => r.faction === i)) { this.say('Remove this faction\'s regiments first.'); return; }
          d.factions.splice(i, 1);
          for (const r of d.regiments) if (r.faction > i) r.faction--;
          this.faction = 0;
          this.commit();
        })] : []))));
    return [...rows, ...(d.factions.length < 8 ? [button('+ Add faction', () => {
      d.factions.push({ name: `Faction ${d.factions.length + 1}`, color: '#c99a2e', flag: 'thebes', side: 1 });
      this.commit();
    })] : [])];
  }

  private unitPane(): Node[] {
    const d = this.doc, sel = d.regiments[this.selReg];
    const factions = d.factions.map((f, i) => [i, f.name] as [number, string]);
    const men = (type: string) => countLabel(UNIT_TYPES[type]);
    if (this.picking) {
      const target = sel ?? this.unit;
      return this.picker(target.unitType, (v) => {
        if (isGun(v) !== isGun(target.unitType)) target.men = isGun(v) ? 4 : 200;
        target.unitType = v;
        this.picking = false;
        if (sel) this.commit(); else this.build();
      });
    }
    const number = (v: number, min: number, max: number, set: (n: number) => void) =>
      input('number', v, (s) => { set(Math.round(Math.min(max, Math.max(min, +s || min)))); this.commit(); }, { min: String(min), max: String(max) });
    if (!sel) {
      return [
        el('div', { className: 'ed-hint', textContent: this.adding ? 'Now tap the map where the regiment should stand.' : 'Choose a regiment, then press Place. Tap a regiment on the map to edit it, drag to move it.' }),
        field('Faction', select(factions, this.faction, (v) => { this.faction = v; })),
        this.unitButton(this.unit.unitType),
        field(men(this.unit.unitType), input('number', this.unit.men, (v) => { this.unit.men = Math.round(Math.min(20000, Math.max(1, +v || 1))); }, { min: '1', max: '20000' })),
        button(this.adding ? 'Cancel' : '+ Place regiment', () => { this.adding = !this.adding; this.say(''); this.build(); }, this.adding ? 'on' : ''),
        el('div', { className: 'ed-hint', textContent: `${d.regiments.length} regiments on the map.` }),
      ];
    }
    return [
      field('Faction', select(factions, sel.faction, (v) => { sel.faction = v; this.faction = v; this.commit(); })),
      this.unitButton(sel.unitType),
      field(men(sel.unitType), number(sel.men, 1, 20000, (n) => { sel.men = n; })),
      field('Men in the front rank (circles)', number(sel.width, 1, 500, (n) => { sel.width = n; })),
      field('Facing (° , 0 = east, 90 = south)', number(sel.facing, -360, 360, (n) => { sel.facing = n; })),
      field('Formation', select(FORMATIONS.map((f) => [f, f] as [typeof f, string]), sel.formation, (v) => { sel.formation = v; this.commit(); })),
      field('Order', select(ORDERS_OFFERED.map((o) => [o, o] as [typeof o, string]), sel.order, (v) => { sel.order = v; this.commit(); })),
      field('Wait before moving (seconds)', number(sel.delay, 0, 3600, (n) => { sel.delay = n; })),
      field('Commander', input('text', sel.commander, (v) => { sel.commander = v; this.commit(false); }, { maxLength: 40, placeholder: 'none' })),
      field('Regiment name', input('text', sel.name, (v) => { sel.name = v; this.commit(false); }, { maxLength: 40, placeholder: UNIT_TYPES[sel.unitType].name })),
      el('div', { className: 'ed-row' },
        button('Done', () => { this.selReg = -1; this.build(); }),
        button('Duplicate', () => {
          d.regiments.push({ ...sel, commander: '', y: Math.min(grid(d.size).height, sel.y + 30) });
          this.selReg = d.regiments.length - 1;
          this.commit();
        }),
        button('Remove', () => { d.regiments.splice(this.selReg, 1); this.selReg = -1; this.commit(); })),
    ];
  }

  private unitButton(id: string) {
    const b = button('', () => { this.picking = true; this.build(); }, 'ed-unit');
    b.title = 'Choose another unit';
    b.append(unitPicture(id), el('span', { textContent: UNIT_TYPES[id].name }), el('i', { textContent: 'change' }));
    return b;
  }

  /** Every unit type with its picture, by era, with a search field. */
  private picker(current: string, choose: (id: string) => void): Node[] {
    const rows = el('div', { className: 'ed-units' });
    const fill = () => {
      const q = this.pickText.trim().toLowerCase();
      const found = CATALOG.filter((u) => (!this.pickEra || u.era === this.pickEra) && (!q || `${u.name} ${u.kind} ${u.era}`.toLowerCase().includes(q)));
      let era = '';
      rows.replaceChildren(...found.flatMap((u) => {
        const b = button('', () => choose(u.id), 'ed-unit' + (u.id === current ? ' on' : ''));
        b.append(unitPicture(u.id), el('span', {}, el('b', { textContent: u.name }), el('small', { textContent: u.kind }),
          el('small', { className: 'ed-stats' }, ...stats(u.unit).map(([k, v]) => el('span', {}, k + ' ', el('b', { textContent: '●'.repeat(v) + '○'.repeat(5 - v) }))))));
        const head = u.era !== era ? [el('div', { className: 'ed-head', textContent: u.era })] : [];
        era = u.era;
        return [...head, b];
      }), ...(found.length ? [] : [el('div', { className: 'ed-hint', textContent: 'No unit like that.' })]));
    };
    const search = el('input', { type: 'text', placeholder: 'Search, for example cavalry', value: this.pickText });
    search.oninput = () => { this.pickText = search.value; fill(); };
    fill();
    return [
      el('div', { className: 'ed-row' }, search, button('Back', () => { this.picking = false; this.build(); })),
      field('Era', select<Era | ''>([['', 'All eras'], ...ERAS.map((e) => [e, e] as [Era, string])], this.pickEra, (v) => { this.pickEra = v; fill(); })),
      rows,
    ];
  }

  private regionPane(): Node[] {
    const d = this.doc, p = d.provinces[this.selProv];
    const regions = d.regions.map((r, i) => [i, r.name + (r.water ? ' (water)' : '')] as [number, string]);
    const out: Node[] = [el('div', { className: 'ed-hint', textContent: this.adding
      ? 'Now tap the map in the middle of the new province.'
      : 'A province is the ground nearest to its point; its region name is written across the map. Drag a point to move it.' })];
    if (p) {
      out.push(el('div', { className: 'ed-card' },
        field('Province', input('text', p.name, (v) => { p.name = v; this.commit(false); }, { maxLength: 40 })),
        field('Region', select(regions, p.region, (v) => { p.region = v; this.region = v; this.commit(); })),
        el('div', { className: 'ed-row' },
          button('Done', () => { this.selProv = -1; this.build(); }),
          button('Remove', () => { d.provinces.splice(this.selProv, 1); this.selProv = -1; this.commit(); }))));
    }
    out.push(button(this.adding ? 'Cancel' : '+ Place province', () => { this.adding = !this.adding; this.selProv = -1; this.build(); }, this.adding ? 'on' : ''));
    out.push(el('div', { className: 'ed-head', textContent: 'Regions' }));
    d.regions.forEach((r, i) => out.push(el('div', { className: 'ed-row' },
      input('text', r.name, (v) => { r.name = v; this.commit(); }, { maxLength: 40 }),
      ...(r.water ? [el('span', { textContent: 'water' })] : []),
      button('✕', () => {
        if (d.provinces.some((v) => v.region === i)) { this.say('Remove or move its provinces first.'); return; }
        d.regions.splice(i, 1);
        for (const v of d.provinces) if (v.region > i) v.region--;
        this.region = 0;
        this.commit();
      }))));
    if (d.regions.length < 64) out.push(button('+ Add region', () => { this.region = d.regions.push({ name: 'New region', water: false }) - 1; this.commit(); }));
    return out;
  }
}
