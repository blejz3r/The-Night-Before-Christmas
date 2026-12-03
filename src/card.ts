import gsap from 'gsap';
import { story, type Spread } from './story';


/**
 * The verse of one spread, set on the reading slip. The slip itself (the torn paper) belongs to the
 * page and never moves; each spread only brings its own lines, which are inked onto the slip
 * left to right as they come, like the gold lettering at the end of the book.
 */
export class VerseCard {
  /** the verses set on the slip, to be measured again when the slip changes size */
  private static mounted = new Set<VerseCard>();
  static remeasure() { VerseCard.mounted.forEach((c) => c.measure()); }

  readonly el: HTMLElement;
  private blocks: HTMLElement[] = [];
  private shown = new Set<number>();

  /** every word span with its narration time, in reading order */
  private words: { el: HTMLElement; step: number; t0: number; t1: number }[] = [];
  private lit = -1;

  constructor(private def: Spread, private reduced: () => boolean, times?: [number, number][][][]) {
    const text = document.createElement('div');
    text.className = 'verse';
    text.setAttribute('aria-hidden', 'true');
    // a small running head, as on a printed page: which page this is and what it is called
    const head = document.createElement('div');
    head.className = 'slip-head';
    head.innerHTML = `<span>Page ${def.id} of ${story.length}</span><i></i><span>${def.title}</span>`;
    text.appendChild(head);
    def.steps.forEach((s, i) => {
      const p = document.createElement('p');
      p.className = 'stanza' + (s.finale ? ' finale' : '');
      p.style.display = 'none';
      s.lines.forEach((ln, k) => {
        const line = document.createElement('span');
        line.className = 'ln';
        const words = ln.split(' ');
        words.forEach((word, w) => {
          const span = document.createElement('span');
          span.className = 'w';
          // the spread's first letter is a drop cap two lines tall, set into the text with the rest of its word
          // tight against it. It lives inside the word's own span, so "’Twas" is one word to the narrator's
          // highlight (it used to light late, as "was")
          let cap: HTMLElement | null = null;
          if (i === 0 && k === 0 && w === 0) {
            const m = word.match(/^([^A-Za-z]*[A-Za-z])(.*)$/);
            if (m) {
              cap = document.createElement('span');
              cap.className = 'dropcap';
              // an opening quote or apostrophe stands small beside the capital, as in old printed books
              const lead = m[1].slice(0, -1);
              if (lead) { const q = document.createElement('i'); q.textContent = lead; cap.appendChild(q); }
              cap.appendChild(document.createTextNode(m[1].slice(-1)));
              word = m[2];
              line.classList.add('capped');
            }
          }
          if (cap) span.append(cap, word);
          else span.textContent = word;
          line.appendChild(span);
          if (w < words.length - 1) line.appendChild(document.createTextNode(' '));
          const t = times?.[i]?.[k]?.[w];
          if (t) this.words.push({ el: span, step: i, t0: t[0], t1: t[1] });
        });
        p.appendChild(line);
      });
      text.appendChild(p);
      this.blocks.push(p);
    });
    this.el = text;
    gsap.set(text, { autoAlpha: 0 });
  }

  mount(host: HTMLElement) {
    if (this.el.parentElement !== host) host.appendChild(this.el);
    VerseCard.mounted.add(this);
    this.measure();
  }

  private measure() {
    // the verse block is as wide as the spread's longest line and sits centred on the slip, so the
    // lines keep the same left edge on every step of a spread. On a phone the screen caps that width, so it
    // is taken again on every resize: kept, the narrow width would cut lines short in the wide layout
    const was = this.blocks.map((b) => b.style.display);
    this.blocks.forEach((b) => { b.style.display = 'block'; });
    this.el.style.width = 'max-content';
    const px = this.el.getBoundingClientRect().width + capOverflow(this.el);
    const fs = parseFloat(getComputedStyle(this.el).fontSize) || 16;
    this.blocks.forEach((b, k) => { b.style.display = was[k]; });
    this.el.style.width = px > 0 ? `${(px / fs + 0.1).toFixed(2)}em` : '';
  }

  show() {
    gsap.killTweensOf(this.el);
    gsap.to(this.el, { autoAlpha: 1, duration: this.reduced() ? 0 : 0.35, ease: 'power1.out' });
  }

  hide(): Promise<void> {
    gsap.killTweensOf(this.el);
    return new Promise((res) => gsap.to(this.el, { autoAlpha: 0, duration: 0.3, ease: 'power1.in', onComplete: () => res() }));
  }

  remove() {
    VerseCard.mounted.delete(this);
    gsap.killTweensOf(this.el);
    this.el.remove();
  }

  /** every stanza of this page read so far: the slip grows down as the verse goes on */
  private visibleFor(j: number) {
    return Array.from({ length: j + 1 }, (_, k) => k);
  }

  /** `from`: the slip's height before this verse arrived (the last page's verse, already taken away) */
  setStep(j: number, instant = false, from?: number) {
    const vis = new Set(this.visibleFor(j));
    const slip = this.el.closest<HTMLElement>('.slip');
    const h0 = from ?? slip?.offsetHeight ?? 0;
    // the stanzas leaving the slip go at once, so the new lines are written in the same place every time
    this.blocks.forEach((b, k) => {
      if (!vis.has(k) && this.shown.has(k)) {
        gsap.killTweensOf(b);
        gsap.killTweensOf(b.querySelectorAll('.ln'));
        b.style.display = 'none';
        this.shown.delete(k);
      }
    });
    this.blocks.forEach((b, k) => {
      if (!vis.has(k) || this.shown.has(k)) return;
      gsap.killTweensOf(b);
      b.style.display = 'block';
      gsap.set(b, { opacity: 1 });
      const lines = b.querySelectorAll<HTMLElement>('.ln');
      gsap.killTweensOf(lines);
      if ((instant && k !== j) || this.reduced()) gsap.set(lines, { clipPath: 'inset(-1em -2% -2em -3.4em)', opacity: 1 });
      else {
        // inked left to right, a line at a time
        gsap.fromTo(lines,
          { clipPath: 'inset(-1em 100% -2em -3.4em)', opacity: 0.35 },
          { clipPath: 'inset(-1em -2% -2em -3.4em)', opacity: 1, duration: 1.05, stagger: 0.45, ease: 'power1.inOut', delay: instant ? 0.15 : 0 });
      }
      this.shown.add(k);
    });
    // the paper lengthens smoothly to take the new lines
    const h1 = slip?.offsetHeight ?? 0;
    if (slip && !instant && !this.reduced() && h0 > 0 && Math.abs(h1 - h0) > 1) {
      gsap.fromTo(slip, { height: h0 }, { height: h1, duration: 0.55, ease: 'power2.out', clearProps: 'height' });
    }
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

/**
 * How far the line beside the drop cap reaches past the verse block: a max-content width leaves out the
 * cap, which the second line also runs beside, so a long second line would hang over the block's edge.
 */
export function capOverflow(verse: HTMLElement) {
  let over = 0;
  verse.querySelectorAll<HTMLElement>('.ln.capped, .ln.capped + .ln').forEach((ln) => { over = Math.max(over, ln.scrollWidth - ln.clientWidth); });
  return over;
}

/** the torn edge of the slip: drawn once, the same paper for the whole story */
export function tearSlip(paper: HTMLElement) {
  let s = 7 * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts: string[] = [];
  const jit = (m: number) => (r() * m).toFixed(2);
  for (let x = 0; x <= 100; x += 1.6) pts.push(`${x}% ${jit(2.2)}%`);
  for (let y = 0; y <= 100; y += 4) pts.push(`${(100 - Number(jit(0.5))).toFixed(2)}% ${y}%`);
  for (let x = 100; x >= 0; x -= 1.6) pts.push(`${x}% ${(100 - Number(jit(2.2))).toFixed(2)}%`);
  for (let y = 100; y >= 0; y -= 4) pts.push(`${jit(0.5)}% ${y}%`);
  paper.style.clipPath = `polygon(${pts.join(',')})`;
}
