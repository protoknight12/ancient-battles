/** The flag creator: a pane of the battle creator that edits one faction's flag design, with a live preview. */
import { tr } from '../i18n';
import { EMBLEMS, LAYOUTS, MAX_EMBLEMS, TINT, flagSvg, newDesign, newEmblem, type FlagDesign } from '../scenarios/flagDesign';

type Faction = { name: string; color: string; design?: FlagDesign };

// Plain helpers: the generic createElement signature is too big a union for the type checker here.
const make = (tag: string, props: object = {}, ...kids: (Node | string)[]): HTMLElement => {
  const e = document.createElement(tag) as HTMLElement;
  Object.assign(e, props);
  if ('textContent' in props) e.textContent = tr(String(props.textContent));
  e.append(...kids.map((c) => (typeof c === 'string' ? tr(c) : c)));
  return e;
};
const input = (props: Partial<HTMLInputElement>) => make('input', props) as HTMLInputElement;
const button = (text: string, onclick: () => void) => make('button', { type: 'button', textContent: text, onclick });
const label = (text: string, control: HTMLElement): HTMLElement => make('label', {}, make('span', { textContent: text }), control);
const row = (...kids: (Node | string)[]): HTMLElement => make('div', { className: 'ed-row' }, ...kids);
const choose = <T extends string>(all: readonly T[], value: T, onChange: (v: T) => void) => {
  const s = make('select', {}, ...all.map((v) => make('option', { value: v, textContent: v.replace('-h', ' (across)').replace('-v', ' (down)') }))) as HTMLSelectElement;
  s.value = value;
  s.onchange = () => onChange(s.value as T);
  return s;
};

/**
 * @param changed the design was edited (save and redraw)
 * @param done leave the creator
 * @param rebuild the pane's controls changed
 */
export function flagDesigner(f: Faction, changed: () => void, done: () => void, rebuild: () => void): Node[] {
  const d = f.design ?? newDesign();
  const preview = make('img', { alt: `Flag of ${f.name}`, className: 'ed-flag' }) as HTMLImageElement;
  const svg = () => flagSvg(d).split('#7d1f5a').join(f.color);
  const show = () => { preview.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg()); };
  show();
  // `input` previews while dragging; `change` saves.
  const set = () => { f.design = d; show(); changed(); };
  const colour = (value: string, onChange: (v: string) => void) => {
    const picker = input({ type: 'color', value: value === TINT ? f.color : value });
    const own = input({ type: 'checkbox', checked: value === TINT });
    picker.oninput = () => { own.checked = false; onChange(picker.value); show(); };
    picker.onchange = () => { onChange(picker.value); set(); };
    own.onchange = () => { onChange(own.checked ? TINT : picker.value); set(); };
    const tick = make('label', { className: 'ed-check' }, own, 'faction colour');
    return row(picker, tick);
  };
  const slider = (text: string, value: number, min: number, max: number, onChange: (v: number) => void) => {
    const i = input({ type: 'range', min: String(min), max: String(max), value: String(value) });
    i.oninput = () => { onChange(+i.value); show(); };
    i.onchange = set;
    return label(text, i);
  };

  const stripes = d.layout === 'plain' ? 1 : d.layout.startsWith('tricolour') ? 3 : 2;
  const out: Node[] = [
    preview,
    label('Layout', choose(LAYOUTS, d.layout, (v) => { d.layout = v; set(); rebuild(); })),
    ...Array.from({ length: stripes }, (_, k) => label(`Colour ${k + 1}`, colour(d.colors[k], (v) => { d.colors[k] = v; }))),
    ...d.emblems.map((e, k) => make('div', { className: 'ed-card' },
      label(`Emblem ${k + 1}`, choose(EMBLEMS, e.shape, (v) => { e.shape = v; set(); rebuild(); })),
      ...(e.shape === 'letters' ? [label('Letters', (() => {
        const t = input({ type: 'text', value: e.text, maxLength: 4 });
        t.oninput = () => { e.text = t.value; show(); };
        t.onchange = set;
        return t;
      })())] : []),
      colour(e.color, (v) => { e.color = v; }),
      slider('Left / right', e.x, 0, 150, (v) => { e.x = v; }),
      slider('Up / down', e.y, 0, 100, (v) => { e.y = v; }),
      slider('Size', e.size, 4, 140, (v) => { e.size = v; }),
      slider('Turn', e.rot, -180, 180, (v) => { e.rot = v; }),
      row(
        // Later emblems are drawn on top.
        button('To front', () => { d.emblems.push(...d.emblems.splice(k, 1)); set(); rebuild(); }),
        button('Copy', () => { if (d.emblems.length < MAX_EMBLEMS) d.emblems.push({ ...e, x: Math.min(150, e.x + 12) }); set(); rebuild(); }),
        button('Remove', () => { d.emblems.splice(k, 1); set(); rebuild(); })))),
    ...(d.emblems.length < MAX_EMBLEMS ? [button('+ Add emblem', () => { d.emblems.push(newEmblem(d.emblems)); set(); rebuild(); })] : []),
    row(
      button('Done', () => { if (!f.design) set(); done(); }),
      button('Download SVG', () => {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([flagSvg(d)], { type: 'image/svg+xml' })), download: (f.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'flag') + '.svg' });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }),
      ...(f.design ? [button('Use a ready-made flag', () => { delete f.design; changed(); done(); })] : [])),
  ];
  return out;
}
