/** All battles as cards with a picture, by era. The pictures are public/art/battles/<id>.jpg. */
import { tr } from '../i18n';
import type { BattleEntry } from '../scenarios';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (string | Node)[]) => {
  const e = document.createElement(tag); e.className = cls; e.append(...kids); return e;
};

export function battleCards(list: BattleEntry[], mine: { id: string; title: string }[], now: string, choose: (id: string) => void, close: () => void): HTMLElement[] {
  const card = (id: string, title: string, date: string, info: string, picture: boolean) => {
    const pic = el('span', 'pic');
    if (picture) pic.style.backgroundImage = `url(${import.meta.env.BASE_URL}art/battles/${id}.jpg)`;
    const b = el('button', 'b-card' + (id === now ? ' now' : ''), pic, el('span', 'txt', ...(date ? [el('small', 'date', date)] : []), el('b', '', title), ...(info ? [el('small', '', info)] : [])));
    b.type = 'button'; b.onclick = () => choose(id);
    return b;
  };
  const x = el('button', '', '✕'); x.title = tr('Close'); x.onclick = close;
  const out: HTMLElement[] = [el('div', 'top', el('h1', '', tr('Choose a battle')), x)];
  for (const era of new Set(list.map((b) => b.era))) {
    out.push(el('h2', '', tr(era)), el('div', 'grid', ...list.filter((b) => b.era === era).map((b) => {
      const [date, ...rest] = tr(b.title).split(' · ');
      return card(b.id, rest.join(' · '), date, tr('{0} · about {1} minutes', tr(b.place), b.minutes), true);
    })));
  }
  if (mine.length) out.push(el('h2', '', tr('My battles')), el('div', 'grid', ...mine.map((d) => card(d.id, d.title, '', '', false))));
  return out;
}
