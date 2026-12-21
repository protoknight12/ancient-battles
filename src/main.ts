import { Renderer, type Camera } from './gpu/renderer';
import { LocalSim, WorkerSim, type Sim } from './sim/remote';
import type { WorldView } from './sim/view';
import { SCENARIOS } from './scenarios';
import type { Scenario } from './sim/types';
import { BattleAudio } from './audio/audio';
import { Music, parseYouTube } from './audio/music';
import { Provinces } from './map/provinces';
import { drawRegionLabels } from './map/labels';
import { State } from './sim/world';
import { OrderOfBattle } from './ui/oob';
import { DETAIL, withMenPerCircle } from './scenarios/scale';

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

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
  labelCanvas.width = canvas.width;
  labelCanvas.height = canvas.height;
}

function showCaption(text: string, seconds = 9) {
  caption.textContent = text;
  caption.classList.remove('hidden');
  captionTimer = seconds;
}

function showBriefing() {
  $('bTitle').textContent = scenario.title;
  $('bDate').textContent = scenario.date;
  $('bDesc').textContent = scenario.description;
  const ul = $('bNotes');
  ul.replaceChildren(...(scenario.notes ?? []).map((n) => { const li = document.createElement('li'); li.textContent = n; return li; }));
  const cmds = oob.briefingList();
  $('bCmds').replaceChildren(...(cmds ? [cmds] : []));
  $('briefing').classList.remove('hidden');
}

async function loadScenario(id: string) {
  setRunning(false);
  $('loading').classList.remove('hidden');
  const entry = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  scenario = await entry.make();
  // Men per circle: the player's saved choice for this battle, else the battle's default (never coarser than authored).
  const authored = Math.max(...scenario.regiments.filter((r) => r.unitType !== 'krupp-gun' && r.unitType !== 'la-hitte-gun').map((r) => r.menPerUnit ?? 1), 1);
  const dt = DETAIL[entry.id] ?? { def: authored, ok: [authored] };
  const levels = [...new Set([...dt.ok, ...(dt.rough ?? [])])].filter((c) => c <= authored).sort((a, b) => a - b);
  const saved = parseFloat(prefs.get('per:' + entry.id, '0'));
  const per = levels.includes(saved) ? saved : Math.min(dt.def, authored);
  detailSel.replaceChildren(...levels.map((c) => {
    const o = document.createElement('option');
    o.value = String(c);
    o.textContent = `${c === 1 ? '1 (every man)' : c}${c === authored ? ' (as authored)' : ''}${dt.rough?.includes(c) ? ' (losses unbalanced)' : ''}`;
    return o;
  }));
  detailSel.value = String(per);
  detailSel.disabled = levels.length < 2;
  scenario = withMenPerCircle(scenario, per);
  sim?.dispose();
  sim = null;
  if (useWorker) {
    try { sim = await WorkerSim.start(scenario, entry.id, per); } catch (err) { console.warn('Simulation worker unavailable, running on the main thread:', err); }
  }
  sim ??= new LocalSim(scenario);
  world = sim.view;
  provinces = scenario.provinces ? new Provinces(scenario.provinces, world.terrain) : null;
  renderer.hoverProvince = -1;
  await renderer.load(world, provinces);
  oob.setScenario(scenario, world);
  const t = scenario.terrain;
  const dpr = canvas.width / canvas.clientWidth;
  cam.x = scenario.camera?.x ?? t.width / 2;
  cam.y = scenario.camera?.y ?? t.height / 2;
  cam.zoom = (scenario.camera?.zoom ?? Math.min(canvas.clientWidth / t.width, canvas.clientHeight / t.height)) * dpr;
  eventIdx = 0;
  banner.classList.add('hidden');
  caption.classList.add('hidden');
  ytInput.value = prefs.get('yt:' + scenario.id, '');
  ytInput.classList.remove('bad');
  await music.set(scenario.music, ytInput.value || null);
  audio.setAmbience(scenario.ambience);
  prefs.set('scenario', scenario.id);
  scenarioSel.value = scenario.id;
  $('loading').classList.add('hidden');
  showBriefing();
}

function setRunning(on: boolean) {
  running = on;
  playBtn.textContent = on ? '⏸ Pause' : '▶ Play';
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
    head.textContent = side === 0 ? 'First side' : 'Second side';
    if (scenario.sideNames) head.textContent = scenario.sideNames[side] ?? head.textContent;
    else if (sides.length === 2) head.textContent = side === 0 ? scenario.factions.find((f) => f.side === 0)!.name.split(' ')[0] + ' side' : scenario.factions.find((f) => f.side === 1)!.name.split(' ')[0] + ' side';
    forcesEl.appendChild(head);
    if (scenario.divisions?.length) {
      // The order of battle below lists the divisions; here just the side's total.
      let men = 0, alive = 0;
      for (const st of stats) if (st.faction.side === side) { men += st.men; alive += st.menAlive; }
      head.classList.add('total');
      const count = document.createElement('span'); count.className = 'count';
      count.textContent = `${alive.toLocaleString()} / ${men.toLocaleString()}`;
      head.appendChild(count);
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
  }
  const m = Math.floor(world.time / 60), s = Math.floor(world.time % 60);
  $('clock').textContent = `${m}:${String(s).padStart(2, '0')}`;
  if (world.winner !== null && banner.classList.contains('hidden')) {
    const names = world.factions.filter((f) => f.side === world.winner).map((f) => f.name);
    banner.replaceChildren(world.winner === -1 ? 'Mutual destruction' : `Victory: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`);
    const small = document.createElement('small');
    small.textContent = world.winText || `after ${m}:${String(s).padStart(2, '0')} of battle`;
    banner.appendChild(small);
    banner.classList.remove('hidden');
  }
}

// Scripted captions and the simulation's own announcements.
function updateCaptions(dt: number) {
  const evs = scenario.events ?? [];
  while (eventIdx < evs.length && evs[eventIdx].at <= world.time) {
    const e = evs[eventIdx++];
    showCaption(e.text);
    if (e.sound === 'horn') audio.horn(0, 0.35);
    else if (e.sound === 'trumpet') audio.trumpet(0, 0.3);
    else if (e.sound === 'cry') audio.cry(0, 0.4, 14);
  }
  while (world.messages.length) showCaption(world.messages.shift()!, 7);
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
  if (!men.size) { const none = document.createElement('div'); none.className = 'none'; none.textContent = 'No troops here'; rows.push(none); }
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
canvas.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); });
const endPtr = (e: PointerEvent) => { ptrs.delete(e.pointerId); };
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('pointermove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  hoverDirty = true;
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  const dpr = canvas.width / canvas.clientWidth;
  if (ptrs.size === 2) {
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
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
}, { passive: false });
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
  keys.add(e.key.toLowerCase());
  if (e.key === ' ') { e.preventDefault(); $('briefing').classList.add('hidden'); setRunning(!running); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

playBtn.onclick = () => { $('briefing').classList.add('hidden'); setRunning(!running); };
$('bGo').onclick = () => { $('briefing').classList.add('hidden'); setRunning(true); };
$('info').onclick = () => showBriefing();
$('restart').onclick = () => { music.stop(); void loadScenario(scenario.id); };
speedSel.onchange = () => { speed = parseFloat(speedSel.value); };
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
$<HTMLInputElement>('contours').onchange = (e) => { renderer.showContours = (e.target as HTMLInputElement).checked; };
detailSel.onchange = () => { prefs.set('per:' + scenario.id, detailSel.value); music.stop(); void loadScenario(scenario.id); };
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
  prefs.set('yt:' + scenario.id, v);
  await music.set(scenario.music, v || null);
  if (running) void music.play();
};

async function start() {
  try {
    await renderer.init();
  } catch (err) {
    const el = $('error');
    el.textContent = String((err as Error).message ?? err);
    el.classList.remove('hidden');
    $('loading').classList.add('hidden');
    return;
  }
  for (const s of SCENARIOS) {
    const o = document.createElement('option');
    o.value = s.id; o.textContent = s.title;
    scenarioSel.appendChild(o);
  }
  resize();
  window.addEventListener('resize', resize);
  await loadScenario(prefs.get('scenario', SCENARIOS[0].id));

  let last = performance.now();
  let acc = 0, hudT = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pan = (600 / cam.zoom) * dt;
    if (keys.has('a') || keys.has('arrowleft')) cam.x -= pan;
    if (keys.has('d') || keys.has('arrowright')) cam.x += pan;
    if (keys.has('w') || keys.has('arrowup')) cam.y -= pan;
    if (keys.has('s') || keys.has('arrowdown')) cam.y += pan;
    if (running) {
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
    hudT += dt;
    oob.updateMarkers(cam, canvas);
    if (hudT > 0.25) { hudT = 0; updateHud(); oob.update(); hoverDirty = true; }
    if (hoverDirty) { hoverDirty = false; updateProvinceHover(); }
    requestAnimationFrame(frame);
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
    w.__app = { cam, oob, get world() { return world; }, get sim() { return sim; }, get provinces() { return provinces; }, setRunning, loadScenario,
      hover: (x: number, y: number) => { mouse = { x, y }; updateProvinceHover(); } };
    w.__labels = () => labelCanvas.toDataURL('image/png');
  }
}

start();
