// latin only: every character the book prints is in that subset
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/im-fell-english/latin-400-italic.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import './style.css';
import gsap from 'gsap';
import * as THREE from 'three';
import { Sound } from './audio';
import { Backdrop } from './backdrop';
import { capOverflow, tearSlip, VerseCard } from './card';
import { SpreadLife } from './life';
import { NARRATION } from './narration';
import { WORD_TIMES } from './narration-words';
import { LABELS, story } from './story';
import { World } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const root = $('app');
const live = $('verse-live');
const below = $('below');
const cards = $('cards');
const slip = $('slip');
const slipText = $('slip-text');
tearSlip($('slip-paper'));
const loader = $('loader');
const strip = $('strip-fill');

// ---------------------------------------------------------------- environment

const sound = new Sound();
const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
const mqPhone = matchMedia('(max-width: 720px) and (orientation: portrait)');
let reducedFlag = mqReduced.matches;
mqReduced.addEventListener('change', () => { reducedFlag = mqReduced.matches; world.drift = !reducedFlag; });
const reduced = () => reducedFlag;
const single = () => mqPhone.matches;

const world = new World($('world') as unknown as HTMLCanvasElement);
world.drift = !reducedFlag;
// the room around the book (a component of its own: ?room=0 leaves the book on the plain table)
const room = new URLSearchParams(location.search).get('room') !== '0' ? new Backdrop(world, root) : null;
/** phones: a soft fade on whichever edge of the verse box has more verse beyond it */
function verseFades() {
  const over = below.scrollHeight - below.clientHeight;
  below.classList.toggle('more-above', below.scrollTop > 2);
  below.classList.toggle('more-below', over - below.scrollTop > 2);
}
below.addEventListener('scroll', verseFades, { passive: true });
// phones: as the slip lengthens (or the box changes size), keep the newest line in view
const followVerse = new ResizeObserver(() => {
  if (!single()) return;
  below.scrollTo({ top: below.scrollHeight - below.clientHeight, behavior: reduced() ? 'auto' : 'smooth' });
  verseFades();
});
followVerse.observe(slip);
followVerse.observe(below);
function layout() {
  root.classList.toggle('single', single());
  // the reading slip stays in one place: under the book on desktop, under the diorama on phones
  const host = single() ? below : cards;
  if (slip.parentElement !== host) host.appendChild(slip);
  slip.classList.toggle('flow', single());
  room?.hideProps(single());
  verseFades();
  fitSlip();
  VerseCard.remeasure();
  placeBook(false);
}

/**
 * The slip's size in ems for the widest and the longest page of verse, every stanza showing, measured
 * once the fonts are in. A verse line is never broken: the slip is made wide enough for the longest one.
 */
let slipEm: { w: number; h: number } | null = null;
function measureSlip() {
  const probe = document.createElement('div');
  probe.className = 'slip';
  probe.style.cssText = 'left:0;top:0;width:max-content;font-size:100px;visibility:hidden;transition:none';
  const text = document.createElement('div');
  text.className = 'slip-text';
  probe.appendChild(text);
  cards.appendChild(probe);
  let w = 0, h = 0;
  for (const sp of story) {
    const c = new VerseCard(sp, () => true);
    text.appendChild(c.el);
    c.el.querySelectorAll<HTMLElement>('.stanza').forEach((b) => { b.style.display = 'block'; });
    const r = probe.getBoundingClientRect();
    w = Math.max(w, (r.width + capOverflow(c.el)) / 100);
    h = Math.max(h, r.height / 100);
    c.remove();
  }
  probe.remove();
  return { w, h };
}
/**
 * Desktop: the verse is set as large as the slip's column allows (at most 41% of the width, so the book
 * keeps the larger share, and short enough to clear the page stars), between 16 and 22 px: about 20 px
 * at 1440 x 900, 18 at 1280 x 800 and 22 at 1920 x 1080.
 * Phones keep their own flowing slip.
 */
function fitSlip() {
  if (single()) { slip.style.fontSize = ''; slip.style.width = ''; return; }
  slipEm ??= measureSlip();
  const top = slip.getBoundingClientRect().top;
  const floor = $('stars').getBoundingClientRect().top || innerHeight - 70;
  const fs = Math.max(16, Math.min(22, (innerWidth * 0.41) / slipEm.w, (floor - top - 18) / slipEm.h));
  slip.style.fontSize = `${fs.toFixed(2)}px`;
  slip.style.width = `${Math.ceil(slipEm.w * fs + 2)}px`;
}
/**
 * Desktop: the slip has the left column, so the open book moves right and fits the rest of the width.
 * At the finale the slip steps aside and the book glides back to the middle of the table.
 */
let bookTo = { fit: 1, shiftX: 0 };
function placeBook(animate: boolean) {
  const centred = single() || root.classList.contains('finale');
  const space = centred ? 0 : slip.getBoundingClientRect().right + Math.max(20, innerWidth * 0.015);
  const to = { fit: single() ? 0.8 : (1.1 * innerWidth) / Math.max(320, innerWidth - space), shiftX: space / 2 };
  bookTo = to;
  gsap.killTweensOf(world, 'fit,shiftX');
  if (animate && !reduced()) gsap.to(world, { ...to, duration: 1.6, ease: 'power2.inOut', onUpdate: () => world.request() });
  else { Object.assign(world, to); world.request(); }
}
layout();
addEventListener('resize', () => layout());

// ---------------------------------------------------------------- motion

const last = story.length - 1;
const TURN = 2.1; // one page: slow enough to watch the pop-ups lie down and rise
/** reading aloud, a page starts turning this long before its last word ends (the hand moves on the last words) */
const TURN_LEAD = 1.6;
/** ...and the reader goes on this long before the new page lands */
const READ_EARLY = 0.15;
const COVER = 2.5;
const easeInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t); // gentle at both ends, like a hand turning paper

const rmFade = $('rm-fade');
function tweenWorld(vars: { pos?: number; closed?: number; roll?: number }, duration: number): Promise<void> {
  // reduced motion: no turning paper, but no hard cut either; the room dims, the book changes, it comes back
  if (reduced()) {
    if (duration <= 0) { gsap.set(world, vars); world.display(); return Promise.resolve(); }
    return new Promise((res) => {
      gsap.killTweensOf(rmFade);
      gsap.timeline({ onComplete: () => res() })
        .to(rmFade, { opacity: 1, duration: 0.2, ease: 'power1.in' })
        .add(() => { gsap.set(world, vars); world.display(); })
        .to(rmFade, { opacity: 0, duration: 0.25, ease: 'power1.out' }, '+=0.03');
    });
  }
  return new Promise((res) => {
    gsap.to(world, {
      ...vars, duration, ease: easeInOut,
      onUpdate: () => world.display(),
      onComplete: () => { world.display(); res(); },
    });
  });
}

// ---------------------------------------------------------------- state

/** index of each spread's first step in the whole poem (narration timings are poem-wide) */
const stepOffsets: number[] = [];
story.reduce((n, sp) => { stepOffsets.push(n); return n + sp.steps.length; }, 0);

/**
 * Keep a zoomed-in subject inside the free part of the canvas (right of the reading slip on desktop, above
 * the stars), with a margin of 4% of the canvas. If the planned focus would cut its box, the aim slides
 * toward the box's own middle and/or the zoom eases back, as little as needed: the subject stays the same.
 * `to` is where the book is headed (placeBook), so a glide that moves the book is framed where it lands.
 */
type Focus = { x: number; y: number; z: number; k: number };
function framed(want: Focus, box: THREE.Box3 | null, to: { fit: number; shiftX: number } = bookTo): Focus {
  if (!box || world.closed > 0.01) return want;
  const pts: THREE.Vector3[] = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  const r = $('world').getBoundingClientRect();
  const m = 0.04 * Math.min(r.width, r.height);
  const desk = !single() && !root.classList.contains('finale');
  const left = desk ? slip.getBoundingClientRect().right - r.left + m : m;
  const bottom = (single() ? r.height : ($('stars').getBoundingClientRect().top || r.bottom) - r.top) - m;
  const fits = (f: Focus) => {
    const b = world.framer(f, to.fit, to.shiftX)(pts);
    return b.x0 >= left && b.x1 <= b.vw - m && b.y0 >= m && b.y1 <= bottom;
  };
  if (fits(want)) return want;
  const c = box.getCenter(new THREE.Vector3());
  let best: Focus | null = null;
  for (const t of [0, 0.5, 1]) {
    const aim = { x: want.x + (c.x - want.x) * t, y: want.y, z: want.z + (c.z - want.z) * t };
    if (fits({ ...aim, k: want.k })) return { ...aim, k: want.k };
    // the closest zoom that still frames it, by halving
    let lo = 0, hi = want.k;
    if (!fits({ ...aim, k: lo })) continue;
    for (let n = 0; n < 9; n++) { const mid = (lo + hi) / 2; if (fits({ ...aim, k: mid })) lo = mid; else hi = mid; }
    if (!best || lo > best.k + 0.02) best = { ...aim, k: lo };
  }
  return best ?? { ...want, k: 0 };
}

/**
 * Desktop: a close-up can slide something else up under the reading slip (the narrator peeking over his
 * chair). Aim a little higher, which brings the scene down, until `keep` is out from under the paper
 * with the subject still in frame. The zoom stays; where raising is not enough (a very short screen,
 * where the paper fills the height) the close-up is left as it was.
 */
function clearOfSlip(want: Focus, keep: THREE.Box3 | null, subject: THREE.Box3 | null): Focus {
  if (!keep || !subject || single() || world.closed > 0.01) return want;
  const corners = (box: THREE.Box3) => [box.min.x, box.max.x].flatMap((x) => [box.min.y, box.max.y].flatMap((y) => [box.min.z, box.max.z].map((z) => new THREE.Vector3(x, y, z))));
  const kept = corners(keep), looked = corners(subject);
  const r = $('world').getBoundingClientRect(), s = slip.getBoundingClientRect();
  const m = 0.02 * Math.min(r.width, r.height);
  // the slip's height once this verse is on it (the paper itself may still be lengthening)
  const right = s.right - r.left + m, under = s.top + slipText.offsetHeight - r.top + m;
  const bottom = ($('stars').getBoundingClientRect().top || r.bottom) - r.top - m;
  for (let up = 0; up <= 1.6; up += 0.05) {
    const f = { ...want, y: want.y + up };
    const frame = world.framer(f, bookTo.fit, bookTo.shiftX);
    const a = frame(kept);
    if (a.x0 < right && a.y0 < under) continue;
    const b = frame(looked);
    if (b.x0 >= right && b.x1 <= b.vw - m && b.y1 <= bottom) return f;
  }
  return want;
}

/**
 * Desktop: a view of the whole book that comes as close as the table allows. The plain wide view keeps the
 * book entirely to the right of the reading slip; this one also uses the room under the paper, as long as
 * both pages stay on screen above the stars and neither the pop-ups nor the corners of the pages go under
 * the slip or the top buttons.
 */
function nearShot(a: Active): Focus {
  const wide = { x: 0, y: 1, z: 0, k: 0 };
  if (single() || world.closed > 0.01) return wide;
  const r = $('world').getBoundingClientRect();
  const m = 0.025 * Math.min(r.width, r.height);
  // (twice the margin at the foot: the boards reach below the pages, and the camera sways a little)
  const bottom = ($('stars').getBoundingClientRect().top || r.bottom) - r.top - 2 * m;
  const s = slip.getBoundingClientRect(), t = root.querySelector('.hud-top')!.getBoundingClientRect();
  const covered = [
    { x0: s.left - r.left - m, x1: s.right - r.left + m, y0: s.top - r.top - m, y1: s.top + slipText.offsetHeight - r.top + m },
    { x0: t.left - r.left - m, x1: t.right - r.left + m, y0: t.top - r.top - m, y1: t.bottom - r.top + m },
  ];
  const corners = (box: THREE.Box3) => [box.min.x, box.max.x].flatMap((x) => [box.min.y, box.max.y].flatMap((y) => [box.min.z, box.max.z].map((z) => new THREE.Vector3(x, y, z))));
  const pages = [-6.05, 6.05].flatMap((x) => [-3.33, 3.33].map((z) => new THREE.Vector3(x, 0, z)));
  const standing = [...a.life.set.pieces.keys()].map((id) => a.life.focusBox(id)).filter((box): box is THREE.Box3 => !!box && !box.isEmpty()).map(corners);
  const parts = [...standing, ...pages.map((p) => [p])], every = parts.flat();
  const view = (f: Focus) => world.framer(f, bookTo.fit, bookTo.shiftX);
  const fits = (frame: ReturnType<typeof view>) => parts.every((pts) => {
    const b = frame(pts);
    return b.x0 >= m && b.x1 <= b.vw - m && b.y0 >= m && b.y1 <= bottom && !covered.some((c) => b.x0 < c.x1 && b.x1 > c.x0 && b.y0 < c.y1 && b.y1 > c.y0);
  });
  /** at this zoom: of the aims that fit, the one that sets the book nearest the middle of the table */
  const aimAt = (k: number) => {
    let best: Focus | null = null, off = Infinity;
    for (let x = -2; x <= 9; x += 0.25) for (let y = 0; y <= 4; y += 0.25) {
      const f = { x, y, z: 0.2, k };
      const frame = view(f);
      if (!fits(frame)) continue;
      const b = frame(every);
      const d = Math.abs(b.x0 + b.x1 - b.vw) + Math.abs(b.y0 + b.y1 - bottom - m);
      if (d < off) { off = d; best = f; }
    }
    return best;
  };
  // the closest zoom that has such an aim, by halving
  let found: Focus | null = null;
  for (let n = 0, lo = 0, hi = 1.2; n < 7; n++) {
    const k = (lo + hi) / 2, f = aimAt(k);
    if (f) { found = f; lo = k; } else hi = k;
  }
  return found ?? wide;
}

/** lean the camera in on what this step is about (or back out to the whole spread) */
function focusStep() {
  if (state.kind !== 'spread' || !active) { gsap.to(world.focus, { k: 0, duration: 0.6, ease: 'power2.inOut' }); return; }
  const st = story[state.i].steps[state.step];
  const id = st.focus;
  const at = id ? active.life.focusPoint(id) : null;
  gsap.killTweensOf(world.focus);
  if (st.near) { gsap.to(world.focus, { ...nearShot(active), duration: reduced() ? 0 : 1.7, ease: 'power3.inOut' }); return; }
  if (!at) { gsap.to(world.focus, { k: 0, duration: reduced() ? 0 : 1.5, ease: 'power3.inOut' }); return; }
  // a marked point ('santa.face') is looked at where it is; a pop-up's middle is kept to a comfortable height
  const top = id?.includes('.') ? 2.6 : 1.9;
  const subject = active.life.focusBox(id!);
  let f = framed({ x: at.x, y: Math.max(0.85, Math.min(at.y, top)), z: at.z, k: st.zoom ?? 1 }, subject);
  if (st.clear) f = clearOfSlip(f, active.life.focusBox(st.clear), subject);
  gsap.to(world.focus, { ...f, duration: reduced() ? 0 : 1.7, ease: 'power3.inOut' });
}
function unfocus(): Promise<void> {
  gsap.killTweensOf(world.focus);
  return new Promise((r) => gsap.to(world.focus, { k: 0, duration: reduced() || world.focus.k === 0 ? 0 : 0.55, ease: 'power2.inOut', onComplete: () => r() }));
}

type State = { kind: 'cover' } | { kind: 'spread'; i: number; step: number } | { kind: 'end' };
let state: State = { kind: 'cover' };
interface Active { i: number; life: SpreadLife; card: VerseCard }
let active: Active | null = null;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const stars = Array.from(document.querySelectorAll<HTMLElement>('#stars button'));
stars.forEach((s, k) => s.setAttribute('aria-label', `Page ${k + 1}: ${story[k].title}`));
/** the spreads with a fireplace on them: the only ones where the fire is heard */
const HEARTH = new Set(story.map((sp, k) => (sp.ground === 'parlour' || sp.ground === 'hearth' ? k : -1)));
function hud() {
  sound.hearth(state.kind === 'spread' && HEARTH.has(state.i));
  const i = state.kind === 'spread' ? state.i : state.kind === 'end' ? story.length : -1;
  stars.forEach((s, k) => { s.classList.toggle('on', k === i); s.classList.toggle('done', k < i); s.setAttribute('aria-current', k === i ? 'page' : 'false'); });
  root.dataset.state = state.kind;
  $('again').closest('.endui')!.toggleAttribute('inert', state.kind !== 'end');
  if (state.kind !== 'spread' && root.classList.contains('finale')) { root.classList.remove('finale'); placeBook(false); }
}
function announce() {
  if (state.kind === 'cover') live.textContent = '’Twas the Night Before Christmas, by Clement Clarke Moore, 1823. A pop-up storybook. Press the right arrow, space, or tap to open. For the best experience, choose Read to me.' + (single() ? ` ${$('phone-note').textContent}` : '');
  else if (state.kind === 'end') live.textContent = 'The End. Press Read again to return to the cover.';
  else if (active) {
    const sp = story[state.i];
    live.textContent = (state.step === 0 ? `Page ${state.i + 1} of ${story.length}: ${sp.title}. ${sp.alt} ` : '') + active.card.verse(state.step);
  }
}

async function activate(i: number, prime = true, step = 0): Promise<Active> {
  const set = await world.prepare(i);
  const life = new SpreadLife(world, set, sound, reduced, step);
  const card = new VerseCard(story[i], reduced, WORD_TIMES.slice(stepOffsets[i], stepOffsets[i] + story[i].steps.length));
  card.mount(slipText);
  if (prime) life.prime();
  return { i, life, card };
}
function retire(a: Active | null) {
  if (!a) return;
  a.life.dispose();
  a.card.remove();
}
/**
 * Only the page being read and the pages either side of it are kept built (about a third of the graphics
 * memory of building them all); the neighbours are cut in small steps once the page has settled.
 */
let warmCall: gsap.core.Tween | null = null;
function keepNear(i: number) {
  world.keepOnly(i - 1, i + 1);
  warmCall?.kill();
  warmCall = gsap.delayedCall(1.2, () => {
    for (const j of [i + 1, i - 1]) if (j >= 0 && j <= last) world.prepare(j).catch(() => {});
  });
}

function arrive(a: Active, step: number, entrances = true, slipFrom?: number) {
  active = a;
  keepNear(a.i);
  if (root.classList.contains('finale')) { root.classList.remove('finale'); placeBook(true); }
  a.card.show();
  a.card.setStep(step, true, slipFrom);
  a.life.land(step, entrances);
  if (step === 0) scheduleMoments(a, a.i, 0);
  announce();
  focusStep();
}

/** the spread a cover is opening onto, until it lands (its verse may already be read aloud) */
let opening: Active | null = null;
async function openOnto(i: number, step: number, edge: 'front' | 'back') {
  const a = await activate(i, true, step);
  world.edge = edge;
  world.pos = i;
  world.closed = 1;
  world.display();
  state = { kind: 'spread', i, step };
  hud();
  sound.rustle();
  root.classList.remove('is-closed');
  // reading aloud, the voice starts a little before the cover lands: the verse comes onto the slip with
  // it, so the first word ("’Twas") is lit as it is said rather than once the book has opened
  opening = a;
  if (narrating) gsap.delayedCall(reduced() ? 0 : COVER - 0.6, () => {
    if (narrating && opening === a) { a.card.show(); a.card.setStep(step, true); }
    syncNarration();
  });
  await tweenWorld({ closed: 0 }, COVER);
  opening = null;
  arrive(a, step);
}

/**
 * While a page turns, the verse just read stays on the slip; it gives way as the new page lands.
 * Returns what to call on landing: it gives the slip's height so the new verse can grow from it.
 */
function holdVerse(A: Active, duration: number) {
  const call = gsap.delayedCall(Math.max(0, (reduced() ? 0 : duration) - 0.3), () => void A.card.hide());
  return () => { call.kill(); return slip.offsetHeight; };
}

async function openFirst() {
  void world.prepare(1);
  await openOnto(0, 0, 'front');
}

/** turn the page: the paper carries the old pop-ups down and raises the new ones */
async function changeSpread(dir: 1 | -1) {
  if (state.kind !== 'spread' || !active) return;
  const A = active, to = state.i + dir;
  const B = await activate(to, true, dir === 1 ? 0 : story[to].steps.length - 1);
  clearCues();
  await unfocus();
  A.life.leave();
  const landed = holdVerse(A, TURN);
  state = { kind: 'spread', i: to, step: dir === 1 ? 0 : story[to].steps.length - 1 };
  hud();
  sound.rustle();
  readOnAt(TURN - READ_EARLY);
  await tweenWorld({ pos: to }, TURN);
  const h0 = landed();
  retire(A);
  arrive(B, state.step, true, h0);
}

async function shut(edge: 'front' | 'back') {
  if (!active) return;
  const A = active;
  await unfocus();
  A.life.leave();
  void A.card.hide();
  world.edge = edge;
  sound.rustle();
  root.classList.add('is-closed');
  await tweenWorld({ closed: 1 }, COVER);
  retire(A);
  active = null;
}

async function closeBook() {
  await shut('back');
  world.keepOnly(last, last);
  state = { kind: 'end' };
  hud();
  announce();
  // focus moves here by itself, so show where it went even to a reader who has not pressed a key yet
  const again = $('again') as HTMLButtonElement;
  again.classList.add('ring');
  again.addEventListener('blur', () => again.classList.remove('ring'), { once: true });
  again.focus({ preventScroll: true });
}

async function toCover() {
  if (state.kind === 'spread') await shut('front');
  else if (state.kind === 'end') {
    // turn the closed book over, back cover to front
    sound.rustle();
    await tweenWorld({ roll: 1 }, 1.6);
    world.roll = 0;
  } else return;
  world.edge = 'front';
  world.pos = 0;
  world.closed = 1;
  world.keepOnly(0, 1);
  world.display();
  state = { kind: 'cover' };
  hud();
  announce();
}

// ---------------------------------------------------------------- moments held until their word is read

/**
 * Moments held for their word. Each knows the word's time in the narration. While the narration plays
 * they fire on the narrator's clock; otherwise they follow the same timing from the start of the step,
 * so a name is called out when it would be read aloud either way.
 */
interface Cue { a: Active; name: string; at: number; fired: boolean; call?: gsap.core.Tween }
let cues: Cue[] = [];
/** drop the moments still waiting for their word; with `flush` they happen at once instead (the reader moved on) */
function clearCues(flush = false) {
  for (const c of cues) {
    c.call?.kill();
    if (flush && !c.fired && active === c.a) { c.fired = true; c.a.life.fire(c.name, true); }
  }
  cues = [];
}
const letters = (w: string) => w.toLowerCase().replace(/[^a-z]/g, '');
const lastWordEnd = (g: number) => {
  const st = WORD_TIMES[g]; const ln = st?.[st.length - 1]; return ln?.[ln.length - 1]?.[1];
};
const firstWordStart = (g: number) => WORD_TIMES[g]?.[0]?.[0]?.[0];
function fireCue(c: Cue) {
  if (c.fired) return;
  c.fired = true;
  c.call?.kill();
  if (active === c.a) c.a.life.fire(c.name, false);
}
/** fire a step's moments; 'name@word' waits for that word ('name@word#2' for its second time in the step) */
function scheduleMoments(a: Active, i: number, step: number) {
  clearCues(true);
  const g = stepOffsets[i] + step;
  const st = story[i].steps[step];
  const words = st.lines.flatMap((ln, li) => ln.split(' ').map((w, wi) => ({ w, li, wi })));
  const t0 = firstWordStart(g) ?? stepTime(g);
  for (const name of st.actions ?? []) {
    const [, cueRaw] = name.split('@');
    let at = -Infinity;
    if (cueRaw && !reduced()) {
      const [cue, nth] = cueRaw.split('#');
      let seen = 0;
      const k = words.findIndex((x) => letters(x.w) === letters(cue) && ++seen === Number(nth || 1));
      if (k >= 0) at = WORD_TIMES[g]?.[words[k].li]?.[words[k].wi]?.[0] ?? t0 + 0.5 + k * 0.4;
    }
    const c: Cue = { a, name, at, fired: false };
    if (at === -Infinity) { fireCue(c); continue; }
    // not narrating: the same timing, counted from now (the lines ink in as the step begins)
    // narrating: the narrator's clock fires it (see the tick below); a late timer is only a safety net
    const delay = Math.max(0, at - t0) + 0.35 + (narrating ? 1.2 : 0);
    c.call = gsap.delayedCall(delay, () => fireCue(c));
    cues.push(c);
  }
}

async function doNext() {
  if (state.kind === 'cover') return openFirst();
  if (state.kind === 'end' || !active) return;
  if (state.step < story[state.i].steps.length - 1) {
    state.step++;
    active.card.setStep(state.step);
    scheduleMoments(active, state.i, state.step);
    announce();
    focusStep();
    await sleep(reduced() ? 80 : 320);
  } else if (state.i < last) await changeSpread(1);
  else await closeBook();
}

async function doPrev() {
  if (state.kind === 'cover') return;
  if (state.kind === 'end') return openOnto(last, story[last].steps.length - 1, 'back');
  if (!active) return;
  if (state.step > 0) {
    clearCues();
    active.life.reset(state.step);
    state.step--;
    active.card.setStep(state.step);
    announce();
    focusStep();
    await sleep(reduced() ? 80 : 280);
  } else if (state.i > 0) await changeSpread(-1);
  else await toCover();
}

// ---------------------------------------------------------------- input queue

const queue: Array<() => Promise<void>> = [];
let busy = false;
function enqueue(fn: () => Promise<void>) {
  if (root.classList.contains('is-loading') || queue.length >= 3) return;
  queue.push(fn);
  void pump();
}
async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const fn = queue.shift()!;
    try { await fn(); } catch (e) { console.error(e); }
    // a page stop that no turn picked up (the move went somewhere else): read on from where we are now
    pageStop = null;
    syncNarration();
  }
  busy = false;
}
const next = () => enqueue(doNext);
const prev = () => enqueue(doPrev);
const home = () => enqueue(toCover);

// ---------------------------------------------------------------- narration

const audio = new Audio();
audio.preload = 'none';
let narrating = false;
const globalStep = () => (state.kind === 'spread' ? stepOffsets[state.i] + state.step : -1);
const stepTime = (g: number) => NARRATION.steps[g] ?? NARRATION.end;

function setNarrating(on: boolean) {
  narrating = on;
  const b = $('btn-narrate');
  b.setAttribute('aria-pressed', String(on));
  (b.querySelector('span') as HTMLElement).textContent = on ? 'Pause reading' : 'Read to me';
  void sound.roomTone(on);
  if (!on) { pageStop = null; audio.pause(); return; }
  if (!audio.src) audio.src = NARRATION.src;
  if (state.kind === 'end') { home(); return; }
  if (state.kind === 'cover') {
    // the voice only starts once the cover is nearly open, and Safari refuses a play() that late unless
    // the same audio element was first played inside the click: claim it here, silently
    void audio.play().catch(() => {});
    audio.pause();
    next();
    return;
  }
  syncNarration();
}
function syncNarration() {
  if (!narrating) return;
  if (state.kind !== 'spread') { if (state.kind === 'end') setNarrating(false); return; }
  const g = globalStep(), t1 = stepTime(g + 1), t = audio.currentTime;
  // start just before the step's first word, skipping the silence between pages
  const start = Math.max(stepTime(g), (firstWordStart(g) ?? stepTime(g)) - 0.12);
  // (within a page the pause between stanzas is the reader's own, so it is kept)
  if ((state.step === 0 && t < start - 0.05) || t < stepTime(g) - 0.4 || t > t1) audio.currentTime = start;
  void audio.play().catch(() => setNarrating(false));
}
// the narrator's clock, every frame: cued moments fire on their words, and the step moves on when its
// last word has been said. At the end of a page the reading stops right after that word (no trailing
// breath that sounds like more is coming) and picks up again on the next page.
//
// A page is turned on its last words, the way a reader's hand moves while the line is still being said:
// the turn starts TURN_LEAD before the last word ends (never before the page's own moments have played),
// the reader still stops right after that word, and goes on with the new page just before it lands.
// That leaves about a second of quiet between pages instead of the whole turn.
let pageStop: { at: number; from: number } | null = null;
world.onTick(() => {
  if (!narrating || audio.paused || state.kind !== 'spread') return;
  const t = audio.currentTime;
  if (pageStop) { if (t >= pageStop.at) audio.pause(); return; }
  for (const c of cues) if (!c.fired && t >= c.at - 0.03) fireCue(c);
  if (busy || queue.length) return;
  const g = globalStep();
  const wordEnd = lastWordEnd(g) ?? stepTime(g + 1) - 0.3;
  const end = wordEnd + 0.18;
  const pageEnd = state.step === story[state.i].steps.length - 1;
  if (pageEnd && state.i < last) {
    // a moment cued late in the line (Santa going up the chimney) is seen through before the page goes
    const moments = Math.max(0, ...cues.map((c) => c.at + 1.2));
    const turnAt = reduced() ? end : Math.max(wordEnd - TURN_LEAD, moments);
    if (t < Math.min(turnAt, end, stepTime(g + 1))) return;
    pageStop = { at: Math.min(end, stepTime(g + 1)), from: Math.max(stepTime(g + 1), (firstWordStart(g + 1) ?? stepTime(g + 1)) - 0.12) };
    next();
    return;
  }
  if (t < Math.min(end, stepTime(g + 1))) return;
  if (pageEnd) audio.pause();
  next();
});
/** the page being turned on the narrator's last words: go on reading `delay` seconds from now */
function readOnAt(delay: number) {
  const stop = pageStop;
  if (!stop) return;
  gsap.delayedCall(Math.max(0, reduced() ? 0 : delay), () => {
    if (pageStop !== stop) return;
    pageStop = null;
    if (!narrating || state.kind !== 'spread') return;
    audio.currentTime = stop.from;
    void audio.play().catch(() => setNarrating(false));
  });
}
// the closing words are written on the book itself: the card steps aside (and comes back if you go back)
addEventListener('book:finale', (e) => {
  if (!active) return;
  const on = (e as CustomEvent).detail as boolean;
  root.classList.toggle('finale', on);
  placeBook(true);
  // the camera settles on the last page, where the closing words are written
  gsap.killTweensOf(world.focus);
  // (framing the closing words and every pop-up standing on the last page, so nothing is cut at the edge)
  if (on) gsap.to(world.focus, { ...framed({ x: 3.05, y: 0.75, z: 0.35, k: 0.62 }, finaleBox()), duration: reduced() ? 0 : 2.4, delay: reduced() ? 0 : 0.8, ease: 'power3.inOut' });
  else focusStep();
});

/** the last page at the finale: the cards still standing on it (the sleigh has flown) */
function finaleBox() {
  if (!active) return null;
  const ids = [...active.life.set.pieces.values()].filter((p) => !p.pop.on && p.acts.every((a) => a.visible)).map((p) => p.pop.id);
  return ids.length ? active.life.focusBox(ids.join('+')) : null;
}

// a name called out (the reindeer): the camera glides to it, and after the last one settles back
addEventListener('book:look', (e) => {
  if (state.kind !== 'spread' || !active || reduced()) return;
  const d = (e as CustomEvent).detail as { x: number; y: number; z: number; last: boolean; hold?: number; k?: number; top?: number; glide?: number };
  gsap.killTweensOf(world.focus);
  const glide = d.glide ?? 0.65;
  // (the glide keeps what it looks at in frame too: a region around the point, like a marked point's)
  const around = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(d.x, d.y, d.z), new THREE.Vector3(1.0, 1.0, 0.3));
  gsap.to(world.focus, { ...framed({ x: d.x, y: Math.min(d.y, d.top ?? 2.4), z: d.z, k: d.k ?? 0.92 }, around), duration: glide, ease: 'power2.inOut' });
  if (d.last) {
    const at = { i: state.i, step: state.step };
    gsap.delayedCall(d.hold ? glide + d.hold : 1.5, () => { if (state.kind === 'spread' && state.i === at.i && state.step === at.step) focusStep(); });
  }
});

// light each word as it is read
world.onTick(() => {
  const a = active ?? opening;
  if (!a) return;
  a.card.highlight(narrating && !audio.paused ? audio.currentTime : null);
});
audio.addEventListener('ended', () => { if (narrating && state.kind === 'spread') next(); });

// ---------------------------------------------------------------- controls

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const onButton = (e.target as HTMLElement)?.closest?.('button, a, input, select, textarea');
  switch (e.key) {
    case 'ArrowRight': case 'PageDown': next(); e.preventDefault(); break;
    case ' ': case 'Enter': if (onButton) return; next(); e.preventDefault(); break;
    case 'ArrowLeft': case 'PageUp': prev(); e.preventDefault(); break;
    case 'Home': home(); e.preventDefault(); break;
    // the letter shortcuts stay quiet while a control has focus, so typing or dictating there never fires them
    case 'm': case 'M': if (!onButton) toggleSound(); break;
    case 'r': case 'R': if (!onButton) setNarrating(!narrating); break;
  }
});
// ---------------------------------------------------------------- turning pages by hand
// Drag the paper: one page-width of drag turns one page, and the pop-ups fold with it. Let go past
// about an eighth of a page and it finishes turning; otherwise it settles back. Drag the table to look around.
// (Mapping after the salsa book's world.js: pos = start - dx / (width * 0.49), commit past 0.12.)

const canvas = $('world');
interface Drag { x: number; y: number; dx: number; p0: number; onBook: boolean; moved: boolean; scrubbing: boolean; yaw0: number; pitch0: number }
let drag: Drag | null = null;
let suppressClick = false;
let lookYaw = 0, lookPitch = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  suppressClick = false;
  drag = { x: e.clientX, y: e.clientY, dx: 0, p0: world.pos, onBook: world.hitsBook(e.clientX, e.clientY), moved: false, scrubbing: false, yaw0: lookYaw, pitch0: lookPitch };
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already-released pointer */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 8) return;
  drag.moved = true;
  drag.dx = dx;
  suppressClick = true;
  canvas.style.cursor = 'grabbing';
  const width = canvas.clientWidth;
  if (drag.onBook && state.kind === 'spread' && active && !busy && !queue.length) {
    if (!drag.scrubbing) {
      drag.scrubbing = true;
      // the paper is heard as soon as the hand lifts it, not only once the turn is let go
      sound.rustle();
      clearCues();
      gsap.killTweensOf(world.focus);
      world.focus.k = 0;
      active.life.leave();
      world.prepare(state.i - 1).then(() => world.display(), () => {});
      world.prepare(state.i + 1).then(() => world.display(), () => {});
      if (narrating) audio.pause();
    }
    const i = state.i;
    world.pos = Math.max(Math.max(0, i - 1), Math.min(Math.min(last, i + 1), drag.p0 - dx / (width * 0.49)));
    world.display();
  } else if (!drag.onBook) {
    lookYaw = Math.max(-0.6, Math.min(0.6, drag.yaw0 - (dx / width) * 2.2));
    lookPitch = Math.max(-0.15, Math.min(0.3, drag.pitch0 + (dy / canvas.clientHeight) * 0.8));
  }
});
function endDrag() {
  const d = drag;
  drag = null;
  canvas.style.cursor = '';
  if (!d || !d.scrubbing || state.kind !== 'spread' || !active) return;
  const i = state.i, diff = world.pos - d.p0;
  // the pointer's own travel: pos is clamped at the first/last page, so it can't tell a push past the ends
  const width = canvas.clientWidth, dx = d.dx;
  const target = Math.abs(diff) > 0.12 ? i + Math.sign(diff) : i;
  if (target === i && i === 0 && dx > width * 0.11) return enqueue(async () => { world.pos = 0; await toCover(); });
  if (i === last && dx < -width * 0.04 && state.step < story[last].steps.length - 1) {
    // the last page still has verse to read (the sleigh, the closing words): read on instead of closing
    return enqueue(async () => { await tweenWorld({ pos: last }, 0.5); active?.life.resume(); active?.card.show(); await doNext(); });
  }
  if (target === i && i === last && dx < -width * 0.11) return enqueue(async () => { world.pos = last; await closeBook(); });
  enqueue(() => settle(target));
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

/** finish a hand turn (or let the page fall back) */
async function settle(target: number) {
  if (state.kind !== 'spread' || !active) return;
  const A = active, from = state.i;
  const remaining = Math.abs(target - world.pos);
  if (target === from) {
    await tweenWorld({ pos: from }, 0.35 + remaining * 1.2);
    A.life.resume();
    A.card.show();
    focusStep();
    return;
  }
  const B = await activate(target, false, target > from ? 0 : story[target].steps.length - 1);
  state = { kind: 'spread', i: target, step: target > from ? 0 : story[target].steps.length - 1 };
  hud();
  const t = 0.35 + remaining * 1.6;
  const landed = holdVerse(A, t);
  await tweenWorld({ pos: target }, t);
  const h0 = landed();
  retire(A);
  arrive(B, state.step, false, h0);
}

// the stars: jump straight to any page (the paper flips through the pages between)
async function jumpTo(k: number) {
  if (state.kind === 'spread' && state.i === k) return;
  clearCues();
  if (state.kind !== 'spread' || !active) {
    if (state.kind === 'end') {
      sound.rustle();
      await tweenWorld({ roll: 1 }, 1.6);
      world.roll = 0; world.edge = 'front'; world.closed = 1;
    }
    await openOnto(k, 0, 'front');
    return;
  }
  const A = active, from = state.i;
  await unfocus();
  A.life.leave();
  // the page it lands on is cut while the pages flip by (the pages between are only riffled past, as
  // printed paper, unless they happen to be built already)
  const ready = activate(k);
  state = { kind: 'spread', i: k, step: 0 };
  hud();
  sound.rustle();
  const t = Math.min(3.4, 1.0 + 0.6 * Math.abs(k - from));
  const landed = holdVerse(A, t);
  await tweenWorld({ pos: k }, t);
  const B = await ready;
  const h0 = landed();
  retire(A);
  arrive(B, 0, true, h0);
}
stars.forEach((s, k) => s.addEventListener('click', (e) => { e.stopPropagation(); enqueue(() => jumpTo(k)); }));

// ---------------------------------------------------------------- pointing at the pop-ups
// Point at a pop-up and its name appears on a little paper tag; click it and it hops with a twinkle.
// Clicking anywhere else carries the story on.

const tag = document.createElement('div');
tag.className = 'tag';
tag.setAttribute('aria-hidden', 'true');
root.appendChild(tag);
const labelOf = (id: string) => active?.life.set.pieces.get(id)?.pop.label ?? LABELS[id];
let hovered: string | null = null;
let pickAt: { x: number; y: number } | null = null;
let mouseAt: { x: number; y: number } | null = null;
let pickFrame = 0;
function pickable() { return state.kind === 'spread' && !!active && !busy && !queue.length && !drag; }
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  pickAt = mouseAt = { x: e.clientX, y: e.clientY };
});
document.documentElement.addEventListener('pointerleave', () => { mouseAt = pickAt = null; tag.classList.remove('on'); });
world.onTick(() => {
  // follow the pointer, and look again now and then: the scene moves under a still pointer too
  if (!pickAt && !(mouseAt && ++pickFrame % 8 === 0)) return;
  const at = pickAt ?? mouseAt!;
  pickAt = null;
  const id = pickable() && (document.elementFromPoint(at.x, at.y) === canvas) ? world.pick(at.x, at.y, active!.life.set) : null;
  const label = id ? labelOf(id) : undefined;
  hovered = label ? id : null;
  canvas.classList.toggle('over-pop', !!hovered);
  if (label) {
    if (tag.textContent !== label) tag.textContent = label;
    tag.style.translate = `${at.x}px ${at.y}px`;
  }
  tag.classList.toggle('on', !!label);
});

root.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button, a, .hud, .endui')) return;
  if (suppressClick) { suppressClick = false; return; }
  enableTilt();
  // a click on a pop-up plays with it; anywhere else turns to the next verse
  const id = pickable() ? world.pick(e.clientX, e.clientY, active!.life.set) : null;
  if (id && labelOf(id)) { active!.life.poke(id); return; }
  next();
});
$('btn-next').addEventListener('click', () => next());
$('btn-prev').addEventListener('click', () => prev());
$('btn-home').addEventListener('click', () => { setNarrating(false); home(); });
$('again').addEventListener('click', () => home());
$('btn-narrate').addEventListener('click', () => setNarrating(!narrating));
function toggleSound() {
  const on = !sound.enabled;
  void sound.setEnabled(on);
  const b = $('btn-sound');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Sound effects on. Switch off' : 'Sound effects off. Switch on');
  root.classList.toggle('sound-on', on);
}
$('btn-sound').addEventListener('click', toggleSound);

// a little look-around with the pointer / device tilt
let tx = 0, ty = 0;
world.onTick((dt) => {
  if (reduced()) return;
  world.yaw += (lookYaw + tx * 0.045 - world.yaw) * Math.min(1, dt * 3);
  world.pitch += (lookPitch - ty * 0.025 - world.pitch) * Math.min(1, dt * 3);
});
let idleT = 0;
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  tx = (e.clientX / innerWidth - 0.5) * 2;
  ty = (e.clientY / innerHeight - 0.5) * 2;
  root.classList.add('pointer-active');
  clearTimeout(idleT);
  idleT = window.setTimeout(() => root.classList.remove('pointer-active'), 2400);
});
let tiltOn = false;
function enableTilt() {
  if (tiltOn || !('ontouchstart' in window)) return;
  tiltOn = true;
  const start = () => addEventListener('deviceorientation', (e) => {
    if (e.gamma == null || e.beta == null) return;
    tx = Math.max(-1, Math.min(1, e.gamma / 22));
    ty = Math.max(-1, Math.min(1, (e.beta - 50) / 22));
  });
  const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (DOE?.requestPermission) DOE.requestPermission().then((r) => { if (r === 'granted') start(); }).catch(() => {});
  else start();
}

// ---------------------------------------------------------------- boot

async function boot() {
  const fonts = Promise.all([
    document.fonts.load('24px "IM Fell English"'),
    document.fonts.load('italic 24px "IM Fell English"'),
    document.fonts.load('italic 600 24px "Cormorant Garamond"'),
    document.fonts.load('700 24px "Cormorant Garamond"'),
    document.fonts.load('500 24px "Cormorant Garamond"'),
  ]).catch(() => undefined);
  world.preload(0);
  strip.style.transform = 'scaleX(.25)';
  await fonts;
  slipEm = null; // measured again with the book's own faces
  layout();
  await world.paintCovers();
  strip.style.transform = 'scaleX(.5)';
  await world.prepare(0);
  strip.style.transform = 'scaleX(1)';
  world.edge = 'front'; world.pos = 0; world.closed = 1;
  world.display();
  hud();
  announce();
  root.classList.remove('is-loading');
  gsap.to(loader, { opacity: 0, duration: 0.7, onComplete: () => loader.remove() });
  // the first page after the cover is cut while the reader looks at the cover; the rest as they come near
  await sleep(1500);
  world.prepare(1).catch(() => {});
}
void boot();

// debugging / QA handle (dev builds only)
async function skipTo(i: number, step: number) {
  const was = reducedFlag;
  reducedFlag = true;
  const done = () => state.kind === 'spread' && (state.i > i || (state.i === i && state.step >= step));
  while (!done() && state.kind !== 'end') await doNext();
  reducedFlag = was;
}
if (import.meta.env.DEV) {
  // the types catch a misspelt moment; this catches what they can't: a pop-up id that isn't on the
  // spread, or a cue word that isn't in the step's lines (either one would silently do nothing)
  story.forEach((sp, i) => sp.steps.forEach((st, k) => {
    const ids = new Set(sp.pops.map((p) => p.id));
    const words = st.lines.flatMap((ln) => ln.split(' ')).map(letters);
    for (const name of st.actions ?? []) {
      const [act, cue] = name.split('@');
      const [kind, id] = act.split(':');
      if (id && kind !== 'face' && kind !== 'tag' && !ids.has(id)) console.warn(`story: spread ${i + 1} step ${k + 1}: no pop-up "${id}" for "${name}"`);
      const [w, nth] = (cue ?? '').split('#');
      if (cue && words.filter((x) => x === letters(w)).length < Number(nth || 1)) console.warn(`story: spread ${i + 1} step ${k + 1}: cue word "${cue}" is not in the lines`);
    }
  }));
  (window as unknown as { __book: unknown }).__book = {
    next, prev, home, skipTo, gsap, audio, sound, world, room, life: () => active?.life,
    setReduced: (v: boolean) => { reducedFlag = v; },
    get state() { return state; },
  };
}
