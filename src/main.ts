import { Renderer, type Camera } from './gpu/renderer';
import { LocalSim, WorkerSim, type Sim } from './sim/remote';
import type { WorldView } from './sim/view';
import { SCENARIOS } from './scenarios';
import type { Scenario } from './sim/types';
import { BattleAudio } from './audio/audio';
import { Music, parseYouTube } from './audio/music';
import { Provinces } from './map/provinces';
import { drawRegionLabels } from './map/labels';
import { STALEMATE, State } from './sim/world';
import { OrderOfBattle, roomy } from './ui/oob';
import { listMen, survivors, withSurvivors, type Survivors } from './scenarios/carry';
import { lossesText, newTally } from './sim/view';
import { DETAIL, authoredMen, withMenPerCircle } from './scenarios/scale';
import { decode, encode, newDoc, newId, toScenario, type BattleDoc } from './scenarios/custom';
import { Editor } from './ui/editor';
import { codes, saveCode } from './ui/store';
import { buildReport, sideName } from './ui/report';
import { Timeline, clock } from './ui/timeline';
import { MapAids, Marches, type ArrowMode } from './map/aids';
import { drawGoals, drawWeather } from './map/weather';
import { Director } from './map/director';
import { RegimentCard } from './ui/regCard';
import { battleCards } from './ui/battleCards';
import { VARIANTS, withVariants } from './scenarios/variants';
import { language, localize, setLanguage, tr, translatePage, type Lang } from './i18n';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const playBtn = $<HTMLButtonElement>('play');
const speedSel = $<HTMLSelectElement>('speed');
const scenarioSel = $<HTMLSelectElement>('scenario');
const forcesEl = $('forces');
const banner = $('banner');
const caption = $('caption');
const ytInput = $<HTMLInputElement>('youtube');
const labelCanvas = $<HTMLCanvasElement>('labels');
const labelCtx = labelCanvas.getContext('2d')!;
const provTip = $('provTip');
const detailSel = $<HTMLSelectElement>('detail');

const renderer = new Renderer(canvas);
const audio = new BattleAudio();
const music = new Music($('ytbox'));
let world: WorldView;
let sim: Sim | null = null;
/** ?noworker runs the simulation on the main thread (for debugging). */
const useWorker = typeof Worker !== 'undefined' && !new URLSearchParams(location.search).has('noworker');
let scenario: Scenario;
let running = false;
let speed = 1;
let eventIdx = 0;
let captionTimer = 0;
let provinces: Provinces | null = null;
let showProvinces = true;
/** Last mouse position over the map (CSS px), or null when it is elsewhere. */
let mouse: { x: number; y: number } | null = null;
const cam: Camera = { x: 0, y: 0, zoom: 2 };

const prefs = {
  get: (k: string, d: string) => localStorage.getItem('abd:' + k) ?? d,
  set: (k: string, v: string) => localStorage.setItem('abd:' + k, v),
};
const oob = new OrderOfBattle($('oob'), $('cmdLayer'), $('cmdCard'), (x, y) => {
  cam.x = x; cam.y = y;
  const dpr = canvas.width / canvas.clientWidth;
  cam.zoom = Math.max(cam.zoom, 2.5 * dpr);
}, prefs);

const aids = new MapAids($('aids'), (x, y) => { letGo(); cam.x = x; cam.y = y; });
const marches = new Marches();
const director = new Director();
const regCard = new RegimentCard($('regCard'));
/** The person takes the camera: it stops moving by itself. */
function letGo() {
  regCard.follow = false;
  if (director.on) { director.on = false; $('director').classList.remove('on'); }
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
  labelCanvas.width = canvas.width;
  labelCanvas.height = canvas.height;
}

/** `kind` says how sure the caption is: see ScenarioEvent.kind. 'sim' is something that happened in the game only. */
function showCaption(text: string, seconds = 9, kind?: 'source' | 'legend' | 'sim') {
  caption.replaceChildren(text);
  if (kind) {
    const tag = document.createElement('span');
    tag.className = 'tag ' + kind;
    tag.textContent = tr({ source: 'As the sources tell it', legend: 'Legend', sim: 'In this simulation' }[kind]);
    caption.prepend(tag);
  }
  caption.classList.remove('hidden');
  captionTimer = seconds;
}

/** What was open before the briefing: whether closing it should start the battle again. */
let resume = false;

function showBriefing() {
  resume = running;
  if (running) setRunning(false);
  $('bGo').textContent = tr(world.time > 0 ? 'Back to the battle' : 'Begin');
  showWhatIf();
  $('bTitle').textContent = scenario.title;
  $('bDate').textContent = scenario.date;
  if (scenario.whatIf) $('bDate').textContent += ' · ' + tr('What if...');
  $('bDesc').textContent = scenario.description;
  const ul = $('bNotes');
  ul.replaceChildren(...(scenario.notes ?? []).map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));
  const cmds = oob.briefingList();
  $('bCmds').replaceChildren(...(cmds ? [cmds] : []));
  $('briefing').classList.remove('hidden');
}

/** The what-if switches chosen for the battle on the screen. */
let chosen: string[] = [];

function showWhatIf() {
  const list = customs.has(scenario.id) ? [] : VARIANTS[scenario.id] ?? [];
  const head = document.createElement('div');
  head.className = 'side-head'; head.textContent = tr('What if...');
  $('bWhat').replaceChildren(head, ...list.map((v) => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.type = 'checkbox'; i.checked = chosen.includes(v.id);
    i.onchange = () => { void loadScenario(scenario.id, i.checked ? [...chosen, v.id] : chosen.filter((c) => c !== v.id)); };
    l.append(i, tr(v.label));
    return l;
  }));
  $('bWhat').classList.toggle('hidden', !list.length);
}

/** The player's own battles, by id. */
const customs = new Map<string, BattleDoc>();

const editor = new Editor($('editor'), {
  renderer, cam,
  async preview(sc, fit) {
    scenario = sc;
    sim?.dispose();
    sim = new LocalSim(sc);
    await show();
    if (fit) {
      fitCamera();
      // On phones the panel covers the bottom half, so centre the map in what is left.
      if (window.innerWidth <= 760) cam.y += canvas.height / 4 / cam.zoom;
    }
  },
  play(doc) { closeEditor(); void loadScenario(doc.id); },
  hideUi() { document.body.classList.add('noui'); },
  close() {
    const id = editor.doc.id;
    closeEditor();
    void loadScenario(customs.has(id) ? id : SCENARIOS[0].id);
  },
  listChanged(doc, removed) {
    if (doc) customs.set(doc.id, structuredClone(doc));
    if (removed) customs.delete(removed);
    fillScenarioList();
  },
});

function fillScenarioList() {
  const option = (value: string, text: string) => Object.assign(document.createElement('option'), { value, textContent: text });
  const mine = document.createElement('optgroup');
  mine.label = tr('My battles');
  mine.append(...[...customs.values()].map((d) => option(d.id, d.title)));
  const eras = [...new Set(SCENARIOS.map((s) => s.era))].map((era) => {
    const g = document.createElement('optgroup');
    g.label = tr(era);
    g.append(...SCENARIOS.filter((s) => s.era === era).map((s) => option(s.id, tr(s.title))));
    return g;
  });
  scenarioSel.replaceChildren(...eras, ...(customs.size ? [mine] : []));
  if (scenario) scenarioSel.value = scenario.id;
}

function openEditor(doc: BattleDoc) {
  setRunning(false);
  letGo(); regCard.show(-1);
  music.stop();
  for (const id of ['hud', 'briefing', 'banner', 'caption', 'timeline', 'reportBox']) $(id).classList.add('hidden');
  void editor.open(doc);
}

function closeEditor() {
  editor.hide();
  $('hud').classList.remove('hidden');
  $('timeline').classList.remove('hidden');
}

/** Builds what draws the battle from the current scenario and sim. */
async function show() {
  world = sim!.view;
  provinces = scenario.provinces ? new Provinces(scenario.provinces, world.terrain) : null;
  renderer.hoverProvince = -1;
  await renderer.load(world, provinces);
  oob.setScenario(scenario, world);
  aids.load(scenario, renderer.tint);
  marches.load(scenario, world);
  regCard.show(-1);
}

/** Frames `span` metres round (x, y) in the part of the screen the panels leave free, no closer than `maxZoom` (CSS px per metre). */
function frameView(x: number, y: number, span: [number, number], maxZoom = Infinity) {
  const W = canvas.clientWidth, H = canvas.clientHeight, dpr = canvas.width / W;
  const hidden = $('hud').classList.contains('hidden') || document.body.classList.contains('noui');
  const [left, right] = [...document.querySelectorAll('#hud .col')].map((c) => c.getBoundingClientRect());
  // Free below the panels, or beside the right-hand one: whichever shows the ground larger. The captions run along the bottom.
  const bottom = H - Math.min(80, H * 0.12);
  const areas = hidden ? [{ x1: W, y0: 0 }] : [{ x1: W, y0: Math.max(left.bottom, right.bottom) }];
  if (!hidden && right.left > W * 0.4) areas.push({ x1: right.left, y0: left.bottom });
  const zoomIn = (a: { x1: number; y0: number }) => Math.min(a.x1 / span[0], (bottom - a.y0) / span[1]);
  const a = areas.reduce((p, q) => (zoomIn(q) > zoomIn(p) ? q : p));
  const zoom = Math.max(0.02, Math.min(maxZoom, zoomIn(a)));
  cam.zoom = zoom * dpr;
  cam.x = x + (W / 2 - a.x1 / 2) / zoom;
  cam.y = y + (H / 2 - (a.y0 + bottom) / 2) / zoom;
}

function fitCamera() {
  const t = scenario.terrain, c = scenario.camera;
  if (c) frameView(c.x, c.y, c.span ?? [900 / c.zoom, 540 / c.zoom], c.zoom);
  else frameView(t.width / 2, t.height / 2, [t.width, t.height]);
}

/** Survivors of the battle before this one, saved when it ended (Scenario.carryTo). */
function savedSurvivors(id: string): Survivors | undefined {
  try { return JSON.parse(prefs.get('carry:' + id, 'null')) ?? undefined; } catch { return undefined; }
}

async function loadScenario(id: string, what: string[] = []) {
  chosen = what;
  letGo();
  setRunning(false);
  $('loading').classList.remove('hidden');
  const custom = customs.get(id);
  const entry = custom ? { id, make: async () => toScenario(custom) } : SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  scenario = withVariants(await entry.make(), entry.id, what);
  // Men per circle: the player's saved choice for this battle, else the battle's default (never coarser than authored).
  const authored = authoredMen(scenario);
  const dt = DETAIL[entry.id] ?? { def: authored, ok: [authored] };
  const levels = [...new Set([...dt.ok, ...(dt.rough ?? [])])].filter((c) => c <= authored).sort((a, b) => a - b);
  const saved = parseFloat(prefs.get('per:' + entry.id, '0'));
  const per = levels.includes(saved) ? saved : Math.min(dt.def, authored);
  detailSel.replaceChildren(...levels.map((c) => {
    const o = document.createElement('option');
    o.value = String(c);
    o.textContent = `${c === 1 ? tr('1 (every man)') : c}${dt.rough?.includes(c) ? ' ' + tr('(losses less accurate)') : ''}`;
    return o;
  }));
  detailSel.value = String(per);
  detailSel.disabled = levels.length < 2;
  const carried = custom || what.length ? undefined : savedSurvivors(entry.id);
  scenario = localize(withSurvivors(withMenPerCircle(scenario, per), carried));
  if (carried) scenario.notes = [tr('These are the men who came through the battle before this one, as you last watched it: {0}.', listMen(carried)), ...(scenario.notes ?? [])];
  sim?.dispose();
  sim = null;
  if (useWorker) {
    try { sim = await WorkerSim.start(scenario, entry.id, per, custom, carried, what); } catch (err) { console.warn('Simulation worker unavailable, running on the main thread:', err); }
  }
  sim ??= new LocalSim(scenario);
  await show();
  ended = false;
  timeline.load(scenario);
  $('reportBox').classList.add('hidden');
  $('report').classList.add('hidden');
  updateHud();
  fitCamera();
  // Player-made battles have no authored camera: frame the armies rather than the whole map.
  if (custom?.regiments.length) {
    const xs = custom.regiments.map((r) => r.x), ys = custom.regiments.map((r) => r.y);
    const x0 = Math.min(...xs) - 80, x1 = Math.max(...xs) + 80, y0 = Math.min(...ys) - 80, y1 = Math.max(...ys) + 80;
    frameView((x0 + x1) / 2, (y0 + y1) / 2, [x1 - x0, y1 - y0]);
  }
  eventIdx = 0;
  banner.classList.add('hidden');
  caption.classList.add('hidden');
  ytInput.value = custom ? custom.youtube : prefs.get('yt:' + scenario.id, '');
  ytInput.classList.remove('bad');
  await music.set(scenario.music, ytInput.value || null);
  audio.setAmbience(scenario.ambience);
  prefs.set('scenario', scenario.id);
  // The campaign is about the marches, so its arrows are on from the start.
  arrowSel.value = marches.mode = prefs.get('arrows:' + scenario.id, scenario.id === 'campaign1885' ? 'both' : 'off') as ArrowMode;
  scenarioSel.value = scenario.id;
  $('loading').classList.add('hidden');
  showBriefing();
}

/** The battle's end has been announced. */
let ended = false;
let reportTimer = 0;

function openReport() {
  const w = world.winner;
  const headline = w === null ? tr('at {0}, still being fought', clock(world.time)) : w === STALEMATE ? tr('no decision') : w === -1 ? tr('both armies destroyed') : tr('{0} won', sideName(scenario, w));
  const next = SCENARIOS.find((s) => s.id === scenario.carryTo?.battle);
  clearTimeout(reportTimer);
  setRunning(false);
  banner.classList.add('hidden');
  $('reportBox').replaceChildren(buildReport(scenario, world, headline, {
    again: () => { music.stop(); void loadScenario(scenario.id); },
    close: () => $('reportBox').classList.add('hidden'),
    next: next && w !== null ? { title: tr(next.title).replace(/^.*· /, ''), go: () => { music.stop(); void loadScenario(next.id); } } : undefined,
  }));
  $('reportBox').classList.remove('hidden');
}

/** Jumps to a moment of the battle (event: the key moment's index, or -1). */
async function jump(time: number, event: number) {
  const s = sim;
  if (!s || editor.active) return;
  const from = world.time;
  const was = jumping ? jumping.was : running;
  const mine = jumping = { was };
  setRunning(false);
  $('briefing').classList.add('hidden');
  $('reportBox').classList.add('hidden');
  timeline.progress(time, from);
  const ok = await s.seek(time, (t) => { if (jumping === mine) timeline.progress(time, t); });
  if (jumping === mine) { jumping = null; timeline.progress(null); }
  if (!ok || s !== sim) return;
  const evs = scenario.events ?? [];
  eventIdx = evs.findIndex((e) => e.at > world.time);
  if (eventIdx < 0) eventIdx = evs.length;
  if (world.winner === null) { ended = false; clearTimeout(reportTimer); banner.classList.add('hidden'); $('report').classList.add('hidden'); }
  caption.classList.add('hidden');
  updateHud(); oob.update();
  if (event >= 0) { eventIdx = event + 1; showCaption(evs[event].text, 9, evs[event].kind); }
  setRunning(was && !(event >= 0 && pauseChk.checked));
}
let jumping: { was: boolean } | null = null;
const timeline = new Timeline($('timeline'), (t, e) => void jump(t, e));
const pauseChk = $<HTMLInputElement>('pauseAt');
pauseChk.checked = prefs.get('pauseAt', '0') === '1';
pauseChk.onchange = () => prefs.set('pauseAt', pauseChk.checked ? '1' : '0');

function setRunning(on: boolean) {
  running = on;
  playBtn.textContent = on ? `⏸ ${tr('Pause')}` : `▶ ${tr('Play')}`;
  if (on) {
    audio.start();
    audio.setAmbience(scenario.ambience);
    void music.play();
  } else music.pause();
}

function updateHud() {
  const stats = world.factionStats();
  forcesEl.replaceChildren();
  const title = document.createElement('div');
  title.style.fontWeight = '600';
  title.textContent = scenario.title;
  forcesEl.appendChild(title);
  const sides = [...new Set(scenario.factions.map((f) => f.side))];
  for (const side of sides) {
    const head = document.createElement('div');
    head.className = 'side-head';
    head.textContent = tr(side === 0 ? 'First side' : 'Second side');
    if (scenario.sideNames) head.textContent = scenario.sideNames[side] ?? head.textContent;
    else if (sides.length === 2) head.textContent = side === 0 ? scenario.factions.find((f) => f.side === 0)!.name : scenario.factions.find((f) => f.side === 1)!.name;
    forcesEl.appendChild(head);
    const total = newTally();
    for (const st of stats) if (st.faction.side === side) for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += st[k];
    // Under the strengths: what became of the men who are gone.
    const losses = document.createElement('div');
    losses.className = 'losses';
    losses.textContent = lossesText(total, !!scenario.naval);
    if (scenario.divisions?.length) {
      // The order of battle below lists the divisions; here just the side's total.
      const { men, menAlive: alive } = total;
      head.classList.add('total');
      const count = document.createElement('span'); count.className = 'count';
      count.textContent = `${alive.toLocaleString()} / ${men.toLocaleString()}${scenario.naval ? ' ' + tr('ships') : ''}`;
      head.appendChild(count);
      forcesEl.appendChild(losses);
      continue;
    }
    for (const s of stats.filter((st) => st.faction.side === side)) {
      const row = document.createElement('div');
      row.className = 'force';
      const sw = document.createElement('span');
      sw.className = 'swatch'; sw.style.background = s.faction.color;
      const name = document.createElement('span'); name.textContent = s.faction.name;
      const count = document.createElement('span'); count.className = 'count';
      count.textContent = `${s.menAlive.toLocaleString()} / ${s.men.toLocaleString()}`;
      row.append(sw, name, count);
      forcesEl.appendChild(row);
    }
    forcesEl.appendChild(losses);
  }
  $('clock').textContent = clock(world.time);
  if (!jumping) timeline.update(world.time);
  if (world.winner !== null && !ended && !editor.active) {
    ended = true;
    const names = world.factions.filter((f) => f.side === world.winner).map((f) => f.name);
    banner.replaceChildren(world.winner === STALEMATE ? tr('No decision') : world.winner === -1 ? tr('Both armies are destroyed') : tr('Victory: {0}', names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '')));
    const small = document.createElement('small');
    small.textContent = tr(world.winText) || tr('after {0} of battle', clock(world.time));
    banner.appendChild(small);
    const next = scenario.carryTo;
    if (next) {
      const left = survivors(world);
      prefs.set('carry:' + next.battle, JSON.stringify(left));
      const more = document.createElement('small');
      more.textContent = tr('{0} fight on in "{1}".', listMen(left), tr(SCENARIOS.find((s) => s.id === next.battle)?.title ?? ''));
      banner.appendChild(more);
    }
    banner.classList.remove('hidden');
    $('report').classList.remove('hidden');
    clearTimeout(reportTimer);
    reportTimer = window.setTimeout(() => { if (ended && !editor.active) openReport(); }, 4500);
  }
}

// Scripted captions and the simulation's own announcements.
function updateCaptions(dt: number) {
  const evs = scenario.events ?? [];
  while (eventIdx < evs.length && evs[eventIdx].at <= world.time) {
    const e = evs[eventIdx++];
    showCaption(e.text, 9, e.kind);
    if (pauseChk.checked && e.at > 0) setRunning(false);
    if (e.sound === 'horn') audio.horn(0, 0.35);
    else if (e.sound === 'trumpet') audio.trumpet(0, 0.3);
    else if (e.sound === 'cry') audio.cry(0, 0.4, 14);
  }
  while (world.messages.length) showCaption(tr(world.messages.shift()!), 7, 'sim');
  if (captionTimer > 0) { captionTimer -= dt; if (captionTimer <= 0) caption.classList.add('hidden'); }
}

// Province under the mouse: brightened on the map, with a card naming it and the troops in it.
function updateProvinceHover() {
  let p = -1;
  if (provinces && showProvinces && mouse && !ptrs.size) {
    const dpr = canvas.width / canvas.clientWidth;
    const wx = (mouse.x * dpr - canvas.width / 2) / cam.zoom + cam.x;
    const wy = (mouse.y * dpr - canvas.height / 2) / cam.zoom + cam.y;
    p = provinces.at(wx, wy);
  }
  renderer.hoverProvince = p;
  if (p < 0 || !provinces || !mouse) { provTip.classList.add('hidden'); return; }
  const men = new Map<number, number>();
  for (const r of world.regiments) {
    const per = r.def.menPerUnit ?? 1;
    for (const u of r.units) {
      const st = world.state[u];
      if (st !== State.Active && st !== State.Routing && st !== State.Surrendered) continue;
      if (provinces.at(world.x[u], world.y[u]) === p) men.set(r.faction, (men.get(r.faction) ?? 0) + per);
    }
  }
  const name = document.createElement('div'); name.className = 'pname'; name.textContent = provinces.name(p);
  const region = document.createElement('div'); region.className = 'rname'; region.textContent = provinces.regionName(p);
  const rows: HTMLElement[] = [name, region];
  for (const [fi, n] of [...men].sort((a, b) => b[1] - a[1])) {
    const f = world.factions[fi];
    const row = document.createElement('div'); row.className = 'force';
    const sw = document.createElement('span'); sw.className = 'swatch'; sw.style.background = f.color;
    const nm = document.createElement('span'); nm.textContent = f.name;
    const ct = document.createElement('span'); ct.className = 'count'; ct.textContent = n.toLocaleString();
    row.append(sw, nm, ct);
    rows.push(row);
  }
  if (!men.size) { const none = document.createElement('div'); none.className = 'none'; none.textContent = tr('No troops here'); rows.push(none); }
  provTip.replaceChildren(...rows);
  provTip.classList.remove('hidden');
  const tw = provTip.offsetWidth, th = provTip.offsetHeight;
  provTip.style.left = `${Math.min(mouse.x + 16, window.innerWidth - tw - 8)}px`;
  provTip.style.top = `${Math.min(mouse.y + 18, window.innerHeight - th - 8)}px`;
}

// Camera controls: drag to pan, wheel to zoom around the cursor, WASD/arrows.
let hoverDirty = false;
const zoomAt = (cx: number, cy: number, factor: number) => {
  const dpr = canvas.width / canvas.clientWidth;
  const mx = (cx * dpr - canvas.width / 2) / cam.zoom + cam.x;
  const my = (cy * dpr - canvas.height / 2) / cam.zoom + cam.y;
  const z = Math.min(60, Math.max(0.05, cam.zoom * factor));
  cam.x = mx - (cx * dpr - canvas.width / 2) / z;
  cam.y = my - (cy * dpr - canvas.height / 2) / z;
  cam.zoom = z;
};
// Pointer events cover mouse and touch: one pointer pans, two pinch-zoom (and pan).
const ptrs = new Map<number, { x: number; y: number }>();
const pinch = () => { const [a, b] = [...ptrs.values()]; return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { mouse = null; hoverDirty = true; } });
const toWorld = (cx: number, cy: number): [number, number] => {
  const dpr = canvas.width / canvas.clientWidth;
  return [(cx * dpr - canvas.width / 2) / cam.zoom + cam.x, (cy * dpr - canvas.height / 2) / cam.zoom + cam.y];
};
/** The current gesture, for the battle creator: where it started, and whether the editor or the camera has it. */
let press = { x: 0, y: 0, used: false, tap: false };
canvas.addEventListener('pointerdown', (e) => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (!editor.active) { press = { x: e.clientX, y: e.clientY, used: false, tap: ptrs.size === 1 && e.button === 0 }; return; }
  // Any other button than the left moves the map, whatever the editor's tool.
  if (ptrs.size === 1 && e.button !== 0) press = { x: e.clientX, y: e.clientY, used: false, tap: false };
  else if (ptrs.size === 1) press = { x: e.clientX, y: e.clientY, used: editor.down(...toWorld(e.clientX, e.clientY)), tap: e.button === 0 };
  else { editor.cancel(); press.used = press.tap = false; }
});
const endPtr = (e: PointerEvent) => {
  if (!ptrs.delete(e.pointerId) || ptrs.size) return;
  if (!editor.active) {
    if (!press.tap || e.type !== 'pointerup' || !world) return;
    // A click on the men opens their card; on empty ground it closes it.
    const dpr = canvas.width / canvas.clientWidth;
    regCard.show(RegimentCard.at(world, ...toWorld(e.clientX, e.clientY), ((e.pointerType === 'mouse' ? 14 : 26) * dpr) / cam.zoom));
    regCard.update(world);
    return;
  }
  if (e.type === 'pointerup') editor.up(...toWorld(e.clientX, e.clientY), press.tap, press.used);
  else editor.cancel();
};
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('pointermove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  hoverDirty = true;
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press.tap = false;
  if (editor.active && press.used && ptrs.size === 1) {
    p.x = e.clientX; p.y = e.clientY;
    if (!press.tap) editor.move(...toWorld(e.clientX, e.clientY));
    return;
  }
  if (!press.tap) letGo();
  const dpr = canvas.width / canvas.clientWidth;
  if (ptrs.size === 2) {
    letGo();
    const before = pinch();
    p.x = e.clientX; p.y = e.clientY;
    const after = pinch();
    cam.x -= ((after.cx - before.cx) * dpr) / cam.zoom;
    cam.y -= ((after.cy - before.cy) * dpr) / cam.zoom;
    zoomAt(after.cx, after.cy, after.d / before.d);
    return;
  }
  cam.x -= ((e.clientX - p.x) * dpr) / cam.zoom;
  cam.y -= ((e.clientY - p.y) * dpr) / cam.zoom;
  p.x = e.clientX; p.y = e.clientY;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (director.on) letGo();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
}, { passive: false });
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) setUiHidden(!document.body.classList.contains('noui'));
  if (e.key === 'Escape') { setUiHidden(false); regCard.show(-1); if (!cardsEl.classList.contains('hidden')) cardsEl.classList.add('hidden'); }
  keys.add(e.key.toLowerCase());
  if (e.key === ' ' && !editor.active) { e.preventDefault(); $('briefing').classList.add('hidden'); setRunning(!running); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

playBtn.onclick = () => { $('briefing').classList.add('hidden'); setRunning(!running); };
$('bGo').onclick = () => { $('briefing').classList.add('hidden'); setRunning(world.time === 0 || resume); };
$('report').onclick = openReport;
$('info').onclick = () => { if ($('briefing').classList.contains('hidden')) showBriefing(); else $('bGo').click(); };
$('edit').onclick = () => openEditor(structuredClone(customs.get(scenario.id) ?? newDoc()));
$('restart').onclick = () => { music.stop(); void loadScenario(scenario.id, chosen); };
$('director').onclick = () => {
  if (director.on) { letGo(); return; }
  regCard.follow = false;
  director.start(); $('director').classList.add('on');
};
const cardsEl = $('cards');
$('battles').onclick = () => {
  const was = running;
  setRunning(false);
  cardsEl.replaceChildren(...battleCards(SCENARIOS, [...customs.values()], scenario.id,
    (id) => { cardsEl.classList.add('hidden'); music.stop(); void loadScenario(id); },
    () => { cardsEl.classList.add('hidden'); setRunning(was); }));
  cardsEl.classList.remove('hidden');
};
speedSel.onchange = () => { speed = parseFloat(speedSel.value); };
// Settings row: open by default on a computer, folded away on a phone.
const settingsBar = $('settingsBar');
const showSettings = (on: boolean) => { settingsBar.classList.toggle('hidden', !on); $('settings').classList.toggle('on', on); };
showSettings(prefs.get('settings', roomy() ? '1' : '0') === '1');
$('settings').onclick = () => {
  const on = settingsBar.classList.contains('hidden');
  showSettings(on);
  prefs.set('settings', on ? '1' : '0');
};
// Hide UI leaves only the map (and a button to bring the rest back).
const setUiHidden = (on: boolean) => { document.body.classList.toggle('noui', on); hoverDirty = true; };
$<HTMLSelectElement>('language').onchange = async (e) => {
  const l = (e.target as HTMLSelectElement).value as Lang;
  prefs.set('lang', l);
  await setLanguage(l);
  translatePage(document.body);
  fillScenarioList();
  music.stop();
  void loadScenario(scenario.id, chosen);
};
$('hideUi').onclick = () => setUiHidden(true);
$('showUi').onclick = () => setUiHidden(false);
forcesEl.onclick = () => forcesEl.classList.toggle('mini');
forcesEl.classList.toggle('mini', window.innerWidth <= 760 || window.innerHeight <= 500);
const provChk = $<HTMLInputElement>('provinces');
provChk.checked = prefs.get('provinces', '1') === '1';
showProvinces = renderer.showProvinces = provChk.checked;
provChk.onchange = () => {
  showProvinces = renderer.showProvinces = provChk.checked;
  prefs.set('provinces', provChk.checked ? '1' : '0');
  hoverDirty = true;
};
const cmdChk = $<HTMLInputElement>('commanders');
cmdChk.checked = prefs.get('commanders', '1') === '1';
oob.showMarkers = cmdChk.checked;
cmdChk.onchange = () => { oob.showMarkers = cmdChk.checked; prefs.set('commanders', cmdChk.checked ? '1' : '0'); };
const aidsChk = $<HTMLInputElement>('mapAids');
aidsChk.checked = prefs.get('aids', '1') === '1';
aids.on = aidsChk.checked;
aidsChk.onchange = () => { aids.on = aidsChk.checked; prefs.set('aids', aidsChk.checked ? '1' : '0'); };
const arrowSel = $<HTMLSelectElement>('arrows');
arrowSel.onchange = () => { marches.mode = arrowSel.value as ArrowMode; prefs.set('arrows:' + scenario.id, arrowSel.value); hoverDirty = true; };
$<HTMLInputElement>('contours').onchange = (e) => { renderer.showContours = (e.target as HTMLInputElement).checked; };
detailSel.onchange = () => { prefs.set('per:' + scenario.id, detailSel.value); music.stop(); void loadScenario(scenario.id, chosen); };
scenarioSel.onchange = () => { music.stop(); void loadScenario(scenarioSel.value); };

const soundChk = $<HTMLInputElement>('sound'), volume = $<HTMLInputElement>('volume');
const musicChk = $<HTMLInputElement>('music'), musicVol = $<HTMLInputElement>('musicVolume');
soundChk.checked = prefs.get('sound', '1') === '1';
volume.value = prefs.get('volume', '0.7');
musicChk.checked = prefs.get('music', '1') === '1';
musicVol.value = prefs.get('musicVolume', '0.6');
const applySound = () => {
  audio.setVolume(parseFloat(volume.value), !soundChk.checked);
  prefs.set('sound', soundChk.checked ? '1' : '0'); prefs.set('volume', volume.value);
};
const applyMusic = () => {
  music.setEnabled(musicChk.checked); music.setVolume(parseFloat(musicVol.value));
  prefs.set('music', musicChk.checked ? '1' : '0'); prefs.set('musicVolume', musicVol.value);
};
soundChk.onchange = applySound; volume.oninput = applySound;
musicChk.onchange = applyMusic; musicVol.oninput = applyMusic;
applySound(); applyMusic();
ytInput.onchange = async () => {
  const v = ytInput.value.trim();
  if (v && !parseYouTube(v)) { ytInput.classList.add('bad'); return; }
  ytInput.classList.remove('bad');
  const custom = customs.get(scenario.id);
  if (custom) { custom.youtube = v; saveCode(custom.id, await encode(custom)); }
  else prefs.set('yt:' + scenario.id, v);
  await music.set(scenario.music, v || null);
  if (running) void music.play();
};

/** A shared battle link (#b=...) is added to the player's battles. Returns its id. */
async function openSharedLink(): Promise<string | null> {
  if (!location.hash.startsWith('#b=')) return null;
  const code = location.hash.slice(3);
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const d = await decode(code);
    const mine = customs.get(d.id);
    // Never overwrite a saved battle with a different one of the same id.
    if (mine && (await encode(mine)) !== (await encode(d))) d.id = newId();
    customs.set(d.id, d);
    saveCode(d.id, await encode(d));
    return d.id;
  } catch (err) {
    console.error(err);
    window.alert(tr('That battle link is damaged or incomplete.'));
    return null;
  }
}

/** A message over the whole screen, with a way on. */
function showFailure(text: string) {
  const reload = document.createElement('button');
  reload.textContent = tr('Reload the page');
  reload.onclick = () => location.reload();
  const p = document.createElement('p');
  p.textContent = tr(text);
  $('error').replaceChildren(p, reload);
  $('error').classList.remove('hidden');
  $('loading').classList.add('hidden');
}

/** When the graphics last crashed (ms), so that a second crash soon after isn't tried again. */
let lostAt = -Infinity;
let drawing = true;
renderer.onLost = async (_message, again) => {
  drawing = false;
  const now = performance.now(), first = now - lostAt > 60_000;
  lostAt = now;
  setRunning(false);
  if (first) {
    try { await again(); drawing = true; showCaption(tr('The graphics stopped for a moment. Press Play to go on.'), 8); return; } catch (err) { console.error(err); }
  }
  showFailure('The graphics of this device have stopped working, so the map can\'t be drawn. Reload the page to go on. If it happens again, choose more men per circle in the settings, or close other tabs.');
};

async function start() {
  await setLanguage(prefs.get('lang', navigator.language.startsWith('bg') ? 'bg' : 'en') as Lang).catch(console.error);
  $<HTMLSelectElement>('language').value = language();
  translatePage(document.body);
  try {
    await renderer.init();
  } catch (err) {
    const el = $('error');
    el.textContent = String((err as Error).message ?? err);
    el.classList.remove('hidden');
    $('loading').classList.add('hidden');
    return;
  }
  for (const code of Object.values(codes())) {
    try { const d = await decode(code); customs.set(d.id, d); } catch (err) { console.warn(err); }
  }
  const shared = await openSharedLink();
  fillScenarioList();
  resize();
  window.addEventListener('resize', () => {
    resize();
    // Turning a phone before the battle starts frames it again.
    if (scenario && world && world.time === 0 && !editor.active) fitCamera();
  });
  await loadScenario(shared ?? prefs.get('scenario', SCENARIOS[0].id));
  window.addEventListener('hashchange', async () => {
    const id = await openSharedLink();
    if (id) { closeEditor(); fillScenarioList(); void loadScenario(id); }
  });

  let last = performance.now();
  let acc = 0, hudT = 0, faults = 0;
  // The camera that follows a regiment, or finds the fighting by itself.
  const steerCamera = (dt: number) => {
    if (editor.active) return;
    if (regCard.follow) {
      const c = regCard.centre(world), k = 1 - Math.exp(-dt * 3);
      if (c) { cam.x += (c.x - cam.x) * k; cam.y += (c.y - cam.y) * k; } else regCard.follow = false;
    } else if (director.on && running) {
      const s = director.next(world, dt);
      if (!s) return;
      const dpr = canvas.width / canvas.clientWidth, k = 1 - Math.exp(-dt * 0.9);
      const zoom = Math.min(12 * dpr, Math.max(0.03, Math.min((canvas.width * 0.8) / s.span[0], (canvas.height * 0.7) / s.span[1])));
      cam.zoom *= (zoom / cam.zoom) ** k;
      cam.x += (s.x - cam.x) * k; cam.y += (s.y - cam.y) * k;
    }
  };
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (!drawing) { last = now; return; }
    // While nothing moves, a slower picture saves power.
    if (!running && !jumping && !ptrs.size && !keys.size && !hoverDirty && !editor.active && !regCard.follow && now - last < 45) return;
    try { tick(now); faults = 0; } catch (err) {
      console.error(err);
      if (++faults > 5) { drawing = false; showFailure('Something went wrong while drawing the battle.'); }
    }
  };
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pan = (600 / cam.zoom) * dt;
    if (['a', 'd', 'w', 's', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].some((k) => keys.has(k))) letGo();
    steerCamera(dt);
    if (keys.has('a') || keys.has('arrowleft')) cam.x -= pan;
    if (keys.has('d') || keys.has('arrowright')) cam.x += pan;
    if (keys.has('w') || keys.has('arrowup')) cam.y -= pan;
    if (keys.has('s') || keys.has('arrowdown')) cam.y += pan;
    if (running && !jumping) {
      acc += dt * speed;
      // Never let the simulation fall more than a few steps behind: if it can't keep up, the battle slows down.
      acc = Math.min(acc, 12 / 30);
      const steps = Math.floor(acc * 30);
      acc -= steps / 30;
      if (sim && sim.pending < 12) sim.advance(steps);
      updateCaptions(dt);
    } else world.evCount = 0;
    audio.update(world, cam, canvas.width, canvas.height, dt, running);
    renderer.render(cam, now / 1000);
    drawRegionLabels(labelCtx, provinces, cam, showProvinces);
    if (!editor.active) { marches.draw(labelCtx, world, cam); drawGoals(labelCtx, world, cam); }
    if (scenario.weather?.length) drawWeather(labelCtx, scenario, world.time, now / 1000, cam);
    editor.overlay(labelCtx);
    hudT += dt;
    oob.updateMarkers(cam, canvas);
    if (hudT > 0.25) { hudT = 0; updateHud(); oob.update(); hoverDirty = true; if (!jumping) marches.note(world); regCard.update(world); aids.update(world, cam, canvas, editor.active); }
    if (hoverDirty) { hoverDirty = false; updateProvinceHover(); }
  };
  requestAnimationFrame(frame);
  if (import.meta.env.DEV) {
    // Debug hooks for automated screenshots.
    const w = window as unknown as Record<string, unknown>;
    w.__snap = async (t: number) => {
      renderer.render(cam, t);
      const { width, height, bgra, data } = await renderer.capture();
      if (bgra) for (let i = 0; i < data.length; i += 4) { const r = data[i]; data[i] = data[i + 2]; data[i + 2] = r; }
      const cv = document.createElement('canvas');
      cv.width = width; cv.height = height;
      cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer), width, height), 0, 0);
      return cv.toDataURL('image/jpeg', 0.85);
    };
    w.__app = { cam, oob, renderer, editor, get world() { return world; }, get sim() { return sim; }, get provinces() { return provinces; }, setRunning, loadScenario,
      hover: (x: number, y: number) => { mouse = { x, y }; updateProvinceHover(); } };
    w.__labels = () => labelCanvas.toDataURL('image/png');
  }
}

start();
