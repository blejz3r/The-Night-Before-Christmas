import gsap from 'gsap';
import type { Spread } from './story';

const MAX_LINES = 6;

function rng(seed: number) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

/** the verse card for one spread: a torn cream card over the table (or below the book on phones) */
export class VerseCard {
  readonly el: HTMLElement;
  private blocks: HTMLElement[] = [];
  private shown = new Set<number>();

  /** every word span with its narration time, in reading order */
  private words: { el: HTMLElement; step: number; t0: number; t1: number }[] = [];
  private lit = -1;

  constructor(private def: Spread, private reduced: () => boolean, private single: () => boolean, times?: [number, number][][][]) {
    const r = rng(def.id);
    const card = document.createElement('div');
    card.className = `card pos-${def.textPosition}`;
    card.style.setProperty('--rot', `${(r() * 3 - 1.5).toFixed(2)}deg`);
    const pts: string[] = [];
    const jit = (m: number) => (r() * m).toFixed(2);
    for (let x = 0; x <= 100; x += 2.2) pts.push(`${x}% ${jit(1.6)}%`);
    for (let y = 0; y <= 100; y += 3.4) pts.push(`${(100 - Number(jit(1.0))).toFixed(2)}% ${y}%`);
    for (let x = 100; x >= 0; x -= 2.2) pts.push(`${x}% ${(100 - Number(jit(1.6))).toFixed(2)}%`);
    for (let y = 100; y >= 0; y -= 3.4) pts.push(`${jit(1.0)}% ${y}%`);
    card.innerHTML = `<div class="card-paper" style="clip-path:polygon(${pts.join(',')})"></div><div class="card-text" aria-hidden="true"></div>`;
    const text = card.querySelector('.card-text') as HTMLElement;
    def.steps.forEach((s, i) => {
      const p = document.createElement('p');
      p.className = 'stanza' + (s.finale ? ' finale' : '');
      p.style.display = 'none';
      s.lines.forEach((ln, k) => {
        const line = document.createElement('span');
        line.className = 'ln';
        ln.split(' ').forEach((word, w) => {
          const span = document.createElement('span');
          span.className = 'w';
          let html = word;
          if (i === 0 && k === 0 && w === 0) html = word.replace(/^([^A-Za-z]*[A-Za-z])/, '<span class="dropcap">$1</span>');
          span.innerHTML = html;
          line.appendChild(span);
          if (w < ln.split(' ').length - 1) line.appendChild(document.createTextNode(' '));
          const t = times?.[i]?.[k]?.[w];
          if (t) this.words.push({ el: span, step: i, t0: t[0], t1: t[1] });
        });
        p.appendChild(line);
      });
      text.appendChild(p);
      this.blocks.push(p);
    });
    this.el = card;
    gsap.set(card, { autoAlpha: 0 });
  }

  mount(desktopHost: HTMLElement, phoneHost: HTMLElement) {
    const host = this.single() ? phoneHost : desktopHost;
    this.el.classList.toggle('flow', this.single());
    if (this.el.parentElement !== host) host.appendChild(this.el);
  }

  show() {
    gsap.set(this.el, { autoAlpha: 1 });
    if (!this.reduced()) gsap.from(this.el, { y: 10, opacity: 0, duration: 0.6, ease: 'power2.out' });
  }

  hide(): Promise<void> {
    return new Promise((res) => gsap.to(this.el, { autoAlpha: 0, duration: 0.3, ease: 'power1.in', onComplete: () => res() }));
  }

  remove() {
    gsap.killTweensOf(this.el);
    this.el.remove();
  }

  private visibleFor(j: number) {
    const cap = this.single() ? 4 : MAX_LINES;
    const out: number[] = [];
    let total = 0;
    for (let k = j; k >= 0; k--) {
      const n = this.def.steps[k].lines.length;
      if (out.length && total + n > cap) break;
      out.unshift(k);
      total += n;
    }
    return out;
  }

  setStep(j: number, instant = false) {
    const vis = new Set(this.visibleFor(j));
    this.blocks.forEach((b, k) => {
      const should = vis.has(k), was = this.shown.has(k);
      if (should && !was) {
        gsap.killTweensOf(b);
        b.style.display = 'block';
        gsap.set(b, { opacity: 1 });
        const lines = b.querySelectorAll('.ln');
        if (instant && k !== j) gsap.set(lines, { opacity: 1, y: 0 });
        else if (this.reduced()) gsap.fromTo(lines, { opacity: 0 }, { opacity: 1, duration: 0.4 });
        else gsap.fromTo(lines, { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.14, ease: 'power1.out' });
        this.shown.add(k);
      } else if (!should && was) {
        gsap.killTweensOf(b);
        gsap.to(b, { opacity: 0, duration: 0.22, onComplete: () => { b.style.display = 'none'; } });
        this.shown.delete(k);
      }
    });
  }

  /** follow the narrator: light the word being read, mark the ones already read. null clears it. */
  highlight(t: number | null) {
    this.el.classList.toggle('following', t !== null);
    if (t === null) {
      if (this.lit >= 0) this.words.forEach((w) => w.el.classList.remove('reading', 'read'));
      this.lit = -1;
      return;
    }
    let idx = -1;
    for (let k = 0; k < this.words.length; k++) { if (this.words[k].t0 <= t) idx = k; else break; }
    if (idx === this.lit) return;
    this.lit = idx;
    this.words.forEach((w, k) => {
      w.el.classList.toggle('read', k < idx);
      w.el.classList.toggle('reading', k === idx && t < w.t1 + 0.6);
    });
  }

  verse(j: number) {
    return this.def.steps[j].lines.join(' ');
  }
}
