import { BUILDINGS, type BuildingDef, type FactionDef, type UnitType } from '../sim/types';
import { flagSvg } from '../scenarios/flagDesign';

/**
 * Builds the sprite atlas from the SVG art in public/art. Units are drawn in
 * metres facing +x (see public/art/units). Elements with class="tint" are
 * written to a separate mask so the renderer can paint them in the faction
 * colour. Flags (public/art/flags) are drawn on a pole.
 */

export const CELL_PX = 256;
/** World metres covered by one unit cell (matches the SVG viewBox). */
export const CELL_M = 6;
const COLS = 8;
const INK = '#2a1f17';

export interface Atlas {
  color: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  cols: number;
  rows: number;
  unitCell: Map<string, number>;
  /** Turret sprites of turreted vehicles, by unit id. */
  turretCell: Map<string, number>;
  muzzleCell: number;
  tankShellCell: number;
  bombCell: number;
  rocketCell: number;
  tracerCell: number;
  flagCell: Map<string, number>;
  arrowCell: number;
  javelinCell: number;
  stoneCell: number;
  wallCell: number;
  bulletCell: number;
  shellCell: number;
  smokeCell: number;
  blastCell: number;
  trenchCell: number;
  wireCell: number;
  gasCell: number;
  /** Ships: two frames of the oar stroke, snapped oars, the wake, a man in the water and a wave crest. */
  oarCells: [number, number, number];
  wakeCell: number;
  swimmerCell: number;
  swellCell: number;
  /** Fortification tiles (public/art/works). */
  workCells: Record<'wall' | 'palisade' | 'gate' | 'rubble' | 'bridge' | 'sandbags', number>;
  buildingCells: Record<BuildingDef['kind'], number>;
}

const base = () => `${import.meta.env.BASE_URL}art/`;
const textCache = new Map<string, Promise<string | null>>();

function fetchText(url: string): Promise<string | null> {
  if (!textCache.has(url)) textCache.set(url, fetch(url).then((r) => (r.ok ? r.text() : null)).catch(() => null));
  return textCache.get(url)!;
}

function svgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bad SVG'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { console.warn('Could not load', url); resolve(null); };
    img.src = url;
  });
}

/** Width/height of an SVG from its viewBox (or width/height attributes). */
function svgAspect(svg: string): number | null {
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
  if (vb) return +vb[1] / +vb[2];
  const w = /\swidth\s*=\s*["']([\d.]+)/.exec(svg), h = /\sheight\s*=\s*["']([\d.]+)/.exec(svg);
  return w && h ? +w[1] / +h[1] : null;
}

/** Turns an SVG into its tint mask: tinted shapes white, everything else black. */
function maskSvg(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  doc.querySelectorAll('*').forEach((el) => {
    if (el.tagName.toLowerCase() === 'svg') return;
    const tint = el.classList.contains('tint');
    const fill = el.getAttribute('fill');
    const stroke = el.getAttribute('stroke');
    if (fill !== 'none') el.setAttribute('fill', tint ? '#ffffff' : '#000000');
    if (stroke && stroke !== 'none') el.setAttribute('stroke', '#000000');
  });
  return new XMLSerializer().serializeToString(doc);
}

function fallbackUnit(c: CanvasRenderingContext2D) {
  c.beginPath(); c.arc(CELL_PX / 2, CELL_PX / 2, 20, 0, Math.PI * 2);
  c.fillStyle = '#f6f2e6'; c.strokeStyle = INK; c.lineWidth = 9; c.stroke(); c.fill();
}

export async function buildAtlas(types: UnitType[], factions: FactionDef[]): Promise<Atlas> {
  const flags = [...new Map(factions.map((f) => [flagKey(f), f])).values()];
  const total = types.length + types.filter((t) => t.turret).length + flags.length + 28 + BUILDINGS.length;
  const rows = Math.ceil(total / COLS);
  const mk = () => {
    const cv = document.createElement('canvas');
    cv.width = COLS * CELL_PX; cv.height = rows * CELL_PX;
    return cv;
  };
  const color = mk(), maskL = mk();
  const c = color.getContext('2d')!, m = maskL.getContext('2d', { willReadFrequently: true })!;
  m.fillStyle = '#000'; m.fillRect(0, 0, maskL.width, maskL.height);
  const pos = (i: number) => [(i % COLS) * CELL_PX, Math.floor(i / COLS) * CELL_PX] as const;
  let cell = 0;

  const drawSvgCell = async (i: number, file: string) => {
    const svg = await fetchText(base() + file);
    const [x, y] = pos(i);
    if (!svg) { c.save(); c.translate(x, y); fallbackUnit(c); c.restore(); return; }
    const [img, mimg] = await Promise.all([svgImage(svg), svgImage(maskSvg(svg))]);
    c.drawImage(img, x, y, CELL_PX, CELL_PX);
    m.drawImage(mimg, x, y, CELL_PX, CELL_PX);
  };

  const unitCell = new Map<string, number>();
  const jobs: Promise<void>[] = [];
  for (const t of types) { unitCell.set(t.id, cell); jobs.push(drawSvgCell(cell++, `units/${t.id}.svg`)); }

  const turretCell = new Map<string, number>();
  for (const t of types) if (t.turret) { turretCell.set(t.id, cell); jobs.push(drawSvgCell(cell++, `units/${t.id}-turret.svg`)); }
  const muzzleCell = cell++;
  jobs.push(drawSvgCell(muzzleCell, 'units/muzzle-flash.svg'));
  const tankShellCell = cell++, bombCell = cell++, rocketCell = cell++, tracerCell = cell++;
  jobs.push(drawSvgCell(tankShellCell, 'units/tank-shell.svg'), drawSvgCell(bombCell, 'units/bomb.svg'), drawSvgCell(rocketCell, 'units/rocket.svg'), drawSvgCell(tracerCell, 'units/tracer.svg'));

  const flagCell = new Map<string, number>();
  for (const f of flags) {
    const key = flagKey(f), i = cell++;
    flagCell.set(key, i);
    jobs.push((async () => {
      const file = f.flag, col = f.color, tint = f.design || f.flagTint;
      // A flag is flags/<name>.svg, or a picture if the faction names one with its extension (e.g. 'sparta.png').
      const picture = !f.design && /\.(png|jpe?g|webp|gif)$/i.test(file);
      let svg = f.design ? flagSvg(f.design) : picture ? null : await fetchText(base() + `flags/${file.replace(/\.svg$/i, '')}.svg`);
      const pic = picture ? await loadImage(base() + `flags/${file}`) : null;
      const [x, y] = pos(i);
      const S = CELL_PX;
      // Pole with a gilded finial.
      c.lineCap = 'round';
      c.beginPath(); c.moveTo(x + 0.08 * S, y + 0.05 * S); c.lineTo(x + 0.08 * S, y + 0.98 * S);
      c.lineWidth = 0.035 * S + 12; c.strokeStyle = INK; c.stroke();
      c.lineWidth = 0.035 * S; c.strokeStyle = '#8a5a30'; c.stroke();
      c.beginPath(); c.arc(x + 0.08 * S, y + 0.045 * S, 0.03 * S, 0, Math.PI * 2);
      c.fillStyle = '#e9b949'; c.lineWidth = 6; c.strokeStyle = INK; c.stroke(); c.fill();
      if (!svg && !pic) { c.fillStyle = col; c.fillRect(x + 0.1 * S, y + 0.07 * S, 0.82 * S, 0.54 * S); return; }
      if (svg && tint) svg = svg.split('#7d1f5a').join(col);
      const img = pic ?? (await svgImage(svg!));
      // Keep the flag's own proportions, hanging from the top of the pole.
      const aspect = (svg ? svgAspect(svg) : null) ?? (img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1.5);
      const boxW = 0.84 * S, boxH = 0.56 * S;
      const w = Math.min(boxW, boxH * aspect), h = w / aspect;
      c.drawImage(img, x + 0.095 * S, y + 0.07 * S, w, h);
    })());
  }
  const arrowCell = cell++, javelinCell = cell++, stoneCell = cell++, wallCell = cell++;
  const bulletCell = cell++, shellCell = cell++, smokeCell = cell++, trenchCell = cell++;
  const blastCell = cell++;
  jobs.push(drawSvgCell(blastCell, 'units/blast.svg'));
  jobs.push(drawSvgCell(arrowCell, 'units/arrow.svg'), drawSvgCell(javelinCell, 'units/javelin.svg'), drawSvgCell(stoneCell, 'units/stone.svg'));
  jobs.push(drawSvgCell(bulletCell, 'units/bullet.svg'), drawSvgCell(shellCell, 'units/shell.svg'), drawSvgCell(smokeCell, 'units/smoke.svg'));
  const wireCell = cell++, gasCell = cell++;
  jobs.push(drawSvgCell(wireCell, 'units/wire.svg'), drawSvgCell(gasCell, 'units/gas.svg'));
  const oarCells: [number, number, number] = [cell++, cell++, cell++];
  const wakeCell = cell++, swimmerCell = cell++, swellCell = cell++;
  jobs.push(drawSvgCell(oarCells[0], 'units/oars-1.svg'), drawSvgCell(oarCells[1], 'units/oars-2.svg'), drawSvgCell(oarCells[2], 'units/oars-broken.svg'));
  jobs.push(drawSvgCell(wakeCell, 'units/wake.svg'), drawSvgCell(swimmerCell, 'units/swimmer.svg'), drawSvgCell(swellCell, 'units/swell.svg'));
  const workCells = {} as Atlas['workCells'];
  for (const name of ['wall', 'palisade', 'gate', 'rubble', 'bridge', 'sandbags'] as const) {
    workCells[name] = cell++;
    jobs.push(drawSvgCell(workCells[name], `works/${name}.svg`));
  }
  const buildingCells = {} as Atlas['buildingCells'];
  for (const name of BUILDINGS) { buildingCells[name] = cell++; jobs.push(drawSvgCell(buildingCells[name], `works/${name}.svg`)); }
  {
    // Field trench: a dark ditch with a parapet of thrown-up earth on the enemy side (the top edge).
    const [x, y] = pos(trenchCell);
    c.fillStyle = INK; c.fillRect(x, y + 40, CELL_PX, CELL_PX - 80);
    c.fillStyle = '#a88a5c'; c.fillRect(x, y + 52, CELL_PX, 62);
    c.fillStyle = '#5b4630'; c.fillRect(x, y + 124, CELL_PX, 80);
    c.strokeStyle = '#8c7048'; c.lineWidth = 6;
    for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(x + k * 44 + 10, y + 70); c.lineTo(x + k * 44 + 30, y + 96); c.stroke(); }
  }
  {
    const [x, y] = pos(wallCell);
    c.fillStyle = INK; c.fillRect(x, y, CELL_PX, CELL_PX);
    c.fillStyle = '#b9ab90'; c.fillRect(x + 14, y + 14, CELL_PX - 28, CELL_PX - 28);
    c.strokeStyle = '#8c7e63'; c.lineWidth = 8;
    for (let k = 1; k < 5; k++) { c.beginPath(); c.moveTo(x + (CELL_PX * k) / 5, y + 14); c.lineTo(x + (CELL_PX * k) / 5, y + CELL_PX - 14); c.stroke(); }
  }
  await Promise.all(jobs);

  // Mask luminance -> alpha.
  const mask = mk();
  const id = m.getImageData(0, 0, maskL.width, maskL.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) { const a = d[i]; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a; }
  mask.getContext('2d')!.putImageData(id, 0, 0);

  return { color, mask, cols: COLS, rows, unitCell, turretCell, muzzleCell, tankShellCell, bombCell, rocketCell, tracerCell, flagCell, arrowCell, javelinCell, stoneCell, wallCell, bulletCell, shellCell, smokeCell, blastCell, trenchCell, wireCell, gasCell, workCells, buildingCells, oarCells, wakeCell, swimmerCell, swellCell };
}

export function flagKey(f: FactionDef) {
  return `${f.flag}|${f.color}|${f.flagTint ? 1 : 0}|${f.design ? JSON.stringify(f.design) : ''}`;
}
