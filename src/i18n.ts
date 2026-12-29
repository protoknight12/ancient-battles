/**
 * The interface in more than one language. English text is the key: `tr('Play')` gives the translation, or the English
 * when there is none. `{0}`, `{1}` stand for the values that follow. The Bulgarian texts are in src/lang/.
 */
import type { Scenario } from './sim/types';

export type Lang = 'en' | 'bg';
let lang: Lang = 'en';
let dict = new Map<string, string>();
/** Entries with values in them, for texts that arrive already filled in (the simulation's messages). */
let patterns: { re: RegExp; to: string; order: number[] }[] = [];

export const language = () => lang;

const fill = (s: string, args: unknown[]) => s.replace(/\{(\d)\}/g, (_, k) => String(args[+k] ?? ''));

/** The translation of an English text, or the text itself. */
export function tr(text: string, ...args: unknown[]): string {
  if (lang === 'en') return args.length ? fill(text, args) : text;
  const hit = dict.get(text);
  if (hit !== undefined) return fill(hit, args);
  if (args.length) return fill(text, args);
  for (const p of patterns) {
    const m = p.re.exec(text);
    if (m) { const got: string[] = []; p.order.forEach((k, i) => { got[k] = tr(m[i + 1]); }); return fill(p.to, got); }
  }
  return text;
}

export async function setLanguage(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
  if (l === 'en') { dict = new Map(); patterns = []; return; }
  const all = (await import('./lang/bg')).BG;
  dict = new Map(Object.entries(all));
  // `{men}` in a battle's notes is filled in before the translation ("One circle stands for 50 men").
  const entries = Object.entries(all).map(([k, to]) => [k.replace('{men}', '{0}'), to.replace('{men}', '{0}')]);
  patterns = entries.filter(([k]) => /\{\d\}/.test(k)).map(([k, to]) => ({
    to, order: [...k.matchAll(/\{(\d)\}/g)].map((m) => +m[1]),
    re: new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+?)') + '$'),
  })).sort((a, b) => b.re.source.length - a.re.source.length);
}

/** Translates the fixed texts of index.html: what stands between the tags, titles and placeholders. */
export function translatePage(root: ParentNode) {
  const walk = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text & { en?: string } | null; n; n = walk.nextNode() as Text & { en?: string } | null) {
    n.en ??= n.data;
    const t = n.en.trim();
    if (t && !['SCRIPT', 'STYLE'].includes(n.parentElement?.tagName ?? '')) n.data = n.en.replace(t, tr(t));
  }
  for (const e of root.querySelectorAll<HTMLElement>('[title], [placeholder]')) for (const a of ['title', 'placeholder']) {
    const v = e.dataset['en' + a] ?? e.getAttribute(a);
    if (v) { e.dataset['en' + a] = v; e.setAttribute(a, tr(v)); }
  }
}

/** A premade battle with its texts and names translated. The simulation itself keeps the English names. */
export function localize(sc: Scenario): Scenario {
  if (lang === 'en') return sc;
  const t = <T extends string | undefined>(s: T) => (s === undefined ? s : tr(s)) as T;
  const a = sc.aftermath;
  return {
    ...sc, title: t(sc.title), date: t(sc.date), description: t(sc.description), notes: sc.notes?.map((n) => t(n)),
    sideNames: sc.sideNames && (sc.sideNames.map((n) => t(n)) as [string, string]),
    factions: sc.factions.map((f) => ({ ...f, name: t(f.name) })),
    regiments: sc.regiments.map((r) => ({ ...r, key: r.key ?? r.name, name: t(r.name), commander: t(r.commander), follow: t(r.follow), orders: r.orders?.map((o) => ({ ...o, target: t(o.target) })) })),
    divisions: sc.divisions?.map((d) => ({ ...d, name: t(d.name), commander: t(d.commander), commanderTitle: t(d.commanderTitle), note: t(d.note) })),
    commanders: sc.commanders?.map((c) => ({ name: t(c.name), title: t(c.title), life: t(c.life), bio: t(c.bio), fate: t(c.fate) })),
    armies: sc.armies?.map((v) => ({ ...v, name: t(v.name), commander: t(v.commander) })),
    events: sc.events?.map((e) => ({ ...e, text: t(e.text) })),
    goals: sc.goals?.map((g) => ({ ...g, name: t(g.name) })),
    timeLimit: sc.timeLimit && { ...sc.timeLimit, text: t(sc.timeLimit.text) },
    provinces: sc.provinces && { ...sc.provinces, regions: sc.provinces.regions.map((r) => ({ ...r, name: t(r.name) })), provinces: sc.provinces.provinces.map((p) => ({ ...p, name: t(p.name) })) },
    aftermath: a && { losses: a.losses.map((v) => t(v)) as [string, string], after: a.after.map((v) => t(v)), differs: a.differs?.map((v) => t(v)), sources: t(a.sources) },
  };
}
