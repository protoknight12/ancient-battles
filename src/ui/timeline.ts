/** The bar along the bottom: where the battle is, its key moments (Scenario.events), and jumps to any of them. */
import { tr } from '../i18n';
import type { Scenario } from '../sim/types';

export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class Timeline {
  private bar = document.createElement('div');
  private fill = document.createElement('div');
  private ticks = document.createElement('div');
  private tip = document.createElement('div');
  private events: { at: number; text: string }[] = [];
  private length = 1;
  private time = 0;
  /** Set while a jump is running: how far it has got. */
  private target: number | null = null;

  /** `go(time, event)`: event is the index of the key moment chosen, or -1 for a plain time. */
  constructor(root: HTMLElement, private go: (time: number, event: number) => void) {
    this.bar.className = 'tl-bar'; this.fill.className = 'tl-fill'; this.ticks.className = 'tl-ticks'; this.tip.className = 'tl-tip hidden';
    this.bar.append(this.fill, this.ticks);
    const btn = (id: string, text: string, title: string, dir: number) => {
      const b = document.createElement('button');
      b.id = id; b.textContent = text; b.title = title; b.setAttribute('aria-label', tr(title));
      b.onclick = () => this.step(dir);
      return b;
    };
    root.append(btn('tlPrev', '⏮', 'Previous key moment', -1), this.bar, btn('tlNext', '⏭', 'Next key moment', 1), this.tip);
    this.bar.addEventListener('pointermove', (e) => this.hover(e.clientX));
    this.bar.addEventListener('pointerleave', () => { if (this.target === null) this.tip.classList.add('hidden'); });
    this.bar.addEventListener('pointerup', (e) => {
      const p = this.pick(e.clientX);
      this.go(p.time, p.event);
      if (e.pointerType !== 'mouse') this.tip.classList.add('hidden');
    });
  }

  load(sc: Scenario) {
    this.events = sc.events ?? [];
    this.length = Math.max(60, sc.timeLimit?.seconds ?? (this.events.length ? this.events[this.events.length - 1].at + 150 : 300));
    this.time = 0; this.target = null;
    this.tip.classList.add('hidden');
    this.draw();
  }

  private draw() {
    this.ticks.replaceChildren(...this.events.map((e) => {
      const t = document.createElement('i');
      t.style.left = `${(e.at / this.length) * 100}%`;
      return t;
    }));
  }

  update(time: number) {
    this.time = time;
    // A battle without a time limit grows its bar as it goes on.
    if (time > this.length) { this.length = time + 60; this.draw(); }
    this.fill.style.width = `${(time / this.length) * 100}%`;
    [...this.ticks.children].forEach((t, i) => t.classList.toggle('past', this.events[i].at <= time));
  }

  /** Shows how far a jump has got; null when it has arrived. */
  progress(target: number | null, now = 0) {
    this.target = target;
    this.bar.classList.toggle('busy', target !== null);
    if (target === null) { this.tip.classList.add('hidden'); return; }
    this.show(target, tr('Going to {0}… {1}', clock(target), clock(now)));
  }

  private step(dir: number) {
    const from = this.target ?? this.time;
    const i = dir > 0 ? this.events.findIndex((e) => e.at > from + 0.5) : this.events.filter((e) => e.at < from - 3).length - 1;
    if (i >= 0) this.go(this.events[i].at, i);
    else if (dir < 0) this.go(0, -1);
  }

  private pick(cx: number) {
    const b = this.bar.getBoundingClientRect();
    const px = Math.min(b.width, Math.max(0, cx - b.left));
    let event = -1, best = 14;
    this.events.forEach((e, i) => { const d = Math.abs((e.at / this.length) * b.width - px); if (d < best) { best = d; event = i; } });
    return { event, time: event >= 0 ? this.events[event].at : (px / b.width) * this.length };
  }

  private hover(cx: number) {
    if (this.target !== null) return;
    const p = this.pick(cx);
    this.show(p.time, clock(p.time) + (p.event >= 0 ? ' · ' + this.events[p.event].text : ''));
  }

  private show(time: number, text: string) {
    this.tip.textContent = text;
    this.tip.classList.remove('hidden');
    const b = this.bar.getBoundingClientRect(), w = this.tip.offsetWidth, root = this.bar.parentElement!.getBoundingClientRect().left;
    this.tip.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, b.left + (time / this.length) * b.width - w / 2)) - root}px`;
  }
}
