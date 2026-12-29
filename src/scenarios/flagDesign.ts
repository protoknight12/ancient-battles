/**
 * Flags made in the flag creator. A design is plain data (so it is safe to load from a shared link); `flagSvg` turns it
 * into an SVG in the same shape as public/art/flags, with faction-coloured parts marked class="tint".
 */
export const LAYOUTS = ['plain', 'bicolour-h', 'bicolour-v', 'tricolour-h', 'tricolour-v', 'cross', 'nordic-cross', 'saltire', 'canton', 'border', 'diagonal', 'triangle'] as const;
export const EMBLEMS = ['star', 'star-8', 'crescent', 'cross', 'maltese-cross', 'eagle', 'sun', 'circle', 'ring', 'square', 'triangle', 'diamond', 'lambda', 'letters'] as const;
/** As a colour: paint this part in the faction's colour. */
export const TINT = 'tint';
export const MAX_EMBLEMS = 12;

export interface Emblem {
  shape: (typeof EMBLEMS)[number];
  /** Used by 'letters' only. */
  text: string;
  /** Position and size in flag units (the flag is 150 x 100), rotation in degrees. */
  x: number; y: number; size: number; rot: number;
  color: string;
}
export interface FlagDesign { layout: (typeof LAYOUTS)[number]; colors: string[]; emblems: Emblem[] }

export const newDesign = (): FlagDesign => ({ layout: 'plain', colors: [TINT, '#f6f2e6', '#2a1f17'], emblems: [] });
/** A new emblem in the middle, or in the first free spot beside the others. */
export function newEmblem(others: Emblem[] = []): Emblem {
  const spots = [[75, 50], [30, 50], [120, 50], [30, 25], [120, 25], [30, 75], [120, 75], [75, 22], [75, 78], [52, 50], [98, 50], [75, 36]];
  const free = spots.find(([x, y]) => others.every((o) => Math.hypot(o.x - x, o.y - y) > 14)) ?? spots[0];
  return { shape: 'star', text: 'A', x: free[0], y: free[1], size: others.length ? 28 : 40, rot: 0, color: '#f0c040' };
}

const INK = '#2a1f17', TINT_HEX = '#7d1f5a';
const paint = (c: string) => (c === TINT ? `class="tint" fill="${TINT_HEX}"` : `fill="${c}"`);
const rect = (x: number, y: number, w: number, h: number, c: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${paint(c)}/>`;
const path = (d: string, c: string) => `<path d="${d}" ${paint(c)}/>`;

/** A star with `n` points, outer radius 1. */
const star = (n: number, inner: number) => 'M' + Array.from({ length: n * 2 }, (_, i) => {
  const a = (i * Math.PI) / n - Math.PI / 2, r = i % 2 ? inner : 1;
  return `${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
}).join('L') + 'Z';

/** Emblem outlines within a circle of radius 1. */
const SHAPES: Record<string, string> = {
  star: star(5, 0.4),
  'star-8': star(8, 0.5),
  crescent: 'M.5 -.8A1 1 0 1 0 .5 .8A.8 .8 0 1 1 .5 -.8Z',
  cross: 'M-.3 -1H.3V-.3H1V.3H.3V1H-.3V.3H-1V-.3H-.3Z',
  'maltese-cross': 'M0 0L-.5 -1L0 -.75L.5 -1L0 0L1 -.5L.75 0L1 .5L0 0L.5 1L0 .75L-.5 1L0 0L-1 .5L-.75 0L-1 -.5Z',
  eagle: 'M0 -.9L.18 -.65L.1 -.5L.25 -.3L1 -.75L.92 -.2L.75 -.25L.78 .1L.58 0L.6 .35L.22 .25L.2 .5L.45 .9L0 .7L-.45 .9L-.2 .5L-.22 .25L-.6 .35L-.58 0L-.78 .1L-.75 -.25L-.92 -.2L-1 -.75L-.25 -.3L-.1 -.5L-.18 -.55L-.35 -.55L-.18 -.75Z',
  sun: star(16, 0.62),
  circle: 'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0Z',
  ring: 'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0ZM-.65 0A.65 .65 0 1 1 .65 0A.65 .65 0 1 1 -.65 0Z',
  square: 'M-.8 -.8H.8V.8H-.8Z',
  triangle: 'M0 -1L.87 .5H-.87Z',
  diamond: 'M0 -1L.7 0L0 1L-.7 0Z',
  lambda: 'M-.85 1L0 -1L.85 1H.45L0 -.1L-.45 1Z',
};

function field(layout: FlagDesign['layout'], [a, b, c]: string[]): string {
  const base = rect(3, 3, 144, 94, a);
  switch (layout) {
    case 'bicolour-h': return base + rect(3, 50, 144, 47, b);
    case 'bicolour-v': return base + rect(75, 3, 72, 94, b);
    case 'tricolour-h': return base + rect(3, 34.3, 144, 31.4, b) + rect(3, 65.7, 144, 31.3, c);
    case 'tricolour-v': return base + rect(51, 3, 48, 94, b) + rect(99, 3, 48, 94, c);
    case 'cross': return base + rect(62, 3, 26, 94, b) + rect(3, 37, 144, 26, b);
    case 'nordic-cross': return base + rect(42, 3, 22, 94, b) + rect(3, 39, 144, 22, b);
    case 'saltire': return base + path('M3 3H24L75 37L126 3H147V17L99 50L147 83V97H126L75 63L24 97H3V83L51 50L3 17Z', b);
    case 'canton': return base + rect(3, 3, 72, 47, b);
    case 'border': return rect(3, 3, 144, 94, b) + rect(17, 17, 116, 66, a);
    case 'diagonal': return base + path('M147 3V97H3Z', b);
    case 'triangle': return base + path('M3 3L66 50L3 97Z', b);
    default: return base;
  }
}

function emblem(e: Emblem): string {
  const r = e.size / 2;
  const at = `translate(${e.x} ${e.y}) rotate(${e.rot})`;
  if (e.shape === 'letters') {
    const text = e.text.replace(/[<>&"']/g, '');
    return `<text transform="${at}" ${paint(e.color)} stroke="${INK}" stroke-width="${(r / 14).toFixed(2)}" font-family="Georgia, serif" font-weight="bold" font-size="${e.size}" text-anchor="middle" dominant-baseline="central">${text}</text>`;
  }
  return `<path transform="${at} scale(${r})" d="${SHAPES[e.shape]}" ${paint(e.color)} fill-rule="evenodd" stroke="${INK}" stroke-width="${(1.6 / r).toFixed(4)}" stroke-linejoin="round"/>`;
}

export function flagSvg(d: FlagDesign): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 100" width="300" height="200">${field(d.layout, d.colors)}${d.emblems.map(emblem).join('')}`
    + `<rect x="3" y="3" width="144" height="94" rx="3" fill="none" stroke="${INK}" stroke-width="5"/></svg>`;
}
