import gsap from 'gsap';
import * as THREE from 'three';
import type { Sound } from './audio';
import type { Piece, SceneSet, World } from './world';

/**
 * What happens on a spread once its pages have landed: special entrances, the named actions
 * from story.ts, idle life (sway / bob / breathe) and effects (snow, soot, sparkle trails, fire glow).
 */

function dot(color: string, soft = true) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, color); grd.addColorStop(soft ? 0.45 : 0.8, color); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function starTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffe9a6';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, r = i % 2 ? 8 : 30;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let SNOW: THREE.Texture, STAR: THREE.Texture;

interface Particle { s: THREE.Sprite | THREE.Mesh; v: THREE.Vector3; life: number; max: number; spin: number }

export class SpreadLife {
  private idleStop?: () => void;
  private fxStop: (() => void)[] = [];
  private particles: Particle[] = [];
  private particleStop?: () => void;
  private group = new THREE.Group();

  /** the steps whose moments were put in place when the page was set up (before it turned in) */
  private preset = 0;

  constructor(private world: World, readonly set: SceneSet, private sound: Sound, private reduced: () => boolean, step = 0) {
    SNOW ??= dot('rgba(255,255,255,1)');
    STAR ??= starTex();
    world.scene.add(this.group);
    // a page always opens as it first was: a spread is built once and kept, so undo whatever an earlier
    // visit left behind (Santa gone up the chimney, the sleigh flown away, the name tags out)
    for (const p of set.pieces.values()) {
      for (const a of p.acts) {
        gsap.killTweensOf(a.position); gsap.killTweensOf(a.scale); gsap.killTweensOf(a.rotation);
        a.position.set(0, 0, 0); a.scale.set(1, 1, 1); a.rotation.set(0, 0, 0);
        a.visible = true;
      }
      for (const m of p.mats) { gsap.killTweensOf(m); m.opacity = 1; m.transparent = false; m.depthWrite = true; }
    }
    for (const t of set.tags) { gsap.killTweensOf(t.scale); t.scale.setScalar(0.001); }
    // pop-ups that 'appear:' or 'drop:' later in the verse wait off the page until their word
    for (const st of set.spread.steps) for (const name of st.actions ?? []) {
      const [kind, id] = name.split('@')[0].split(':');
      const p = kind === 'appear' || kind === 'drop' ? set.pieces.get(id) : undefined;
      if (p) this.fade(p, 0);
    }
    // landing on a later step (turning back): its earlier moments are already done, so the page turns
    // in looking as it should rather than changing after it lands. The closing words wait for land().
    if (step > 0) {
      for (let k = 0; k <= step; k++) for (const name of set.spread.steps[k]?.actions ?? []) {
        if (!name.startsWith('finale-script')) this.fire(name, true);
      }
      this.preset = step;
    }
  }

  p(id: string): Piece {
    const p = this.set.pieces.get(id);
    if (!p) throw new Error(`no pop-up "${id}" on spread ${this.set.spread.id}`);
    return p;
  }

  /** fade a pop-up; fully faded pop-ups stop rendering (so they cast no shadow either) */
  private fade(p: Piece, to: number, duration = 0, delay = 0) {
    for (const m of p.mats) { m.transparent = true; m.depthWrite = to > 0.99; }
    if (to > 0) p.acts.forEach((a) => { a.visible = true; });
    const hideIfGone = () => { if (to === 0) p.acts.forEach((a) => { a.visible = false; }); };
    if (!duration && !delay) { p.mats.forEach((m) => { m.opacity = to; }); hideIfGone(); return; }
    return gsap.to(p.mats, { opacity: to, duration, delay, ease: 'none', onComplete: hideIfGone });
  }

  /** hide actors that make their own entrance, before the page opens */
  prime() {
    for (const p of this.set.pieces.values()) {
      const e = p.pop.enter ?? 'popup';
      if (e === 'flyInRight' || e === 'dropDown' || e === 'pop') this.fade(p, 0);
    }
  }

  /** the page has landed */
  land(step: number, entrances = true) {
    // after a hand turn the actors were already on the page while it moved: no second entrance
    const instant = this.reduced() || step > 0 || !entrances;
    for (const p of this.set.pieces.values()) {
      const e = p.pop.enter ?? 'popup';
      if (e === 'popup') continue;
      if (instant) { this.fade(p, 1); continue; }
      if (e === 'flyInRight') {
        this.fade(p, 1, 0.6);
        p.acts.forEach((a) => {
          gsap.fromTo(a.position, { x: 2.6 }, { x: 0, duration: 1.7, ease: 'power2.out' });
          gsap.fromTo(a.position, { y: -0.4 }, { y: 0.45, duration: 0.8, ease: 'sine.out', yoyo: true, repeat: 1 });
        });
        this.trail(p, 1.9, 1);
        this.sound.bells();
      } else if (e === 'dropDown') {
        this.fade(p, 1, 0.12);
        p.acts.forEach((a) => gsap.fromTo(a.position, { y: 2.6 }, { y: 0, duration: 0.75, ease: 'bounce.out' }));
        gsap.delayedCall(0.4, () => { this.soot(p); this.sound.thump(); });
      } else if (e === 'pop') {
        this.fade(p, 1, 0.3);
        p.acts.forEach((a) => gsap.fromTo(a.scale, { x: 0.6, y: 0.6, z: 0.6 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(2.2)' }));
      }
    }
    // earlier steps are already read: their moments are simply in place. The first step's moments
    // are cued to their words by the caller (main.ts scheduleMoments), like every later step's
    if (step > 0) {
      for (let k = 0; k <= step; k++) for (const name of this.set.spread.steps[k]?.actions ?? []) {
        if (this.preset < step || name.startsWith('finale-script')) this.fire(name, true);
      }
    }
    this.startIdles();
    this.startFx();
  }

  /** before the paper moves */
  leave() {
    if (this.finale) gsap.to(this.finale.material as THREE.MeshBasicMaterial, { opacity: 0, duration: 0.4 });
    this.idleStop?.();
    this.fxStop.forEach((f) => f());
    this.fxStop = [];
  }

  dispose() {
    this.leave();
    this.particleStop?.();
    this.particles.forEach((q) => this.group.remove(q.s));
    this.world.scene.remove(this.group);
  }

  // ---------------- idle life

  private startIdles() {
    if (this.reduced()) return;
    const items: { p: Piece; phase: number }[] = [];
    for (const p of this.set.pieces.values()) if (p.pop.idle) items.push({ p, phase: Math.random() * 6 });
    const tags = this.set.tags;
    this.idleStop = this.world.onTick((_, t) => {
      for (const { p, phase } of items) {
        for (const n of p.idles) {
          if (p.pop.idle === 'sway') n.rotation.z = 0.02 * Math.sin((t * 2 * Math.PI) / 4.2 + phase);
          else if (p.pop.idle === 'bob') n.position.y = 0.06 * Math.sin((t * 2 * Math.PI) / 2.8 + phase);
          else if (p.pop.idle === 'breathe') n.scale.y = 1 + 0.016 * Math.sin((t * 2 * Math.PI) / 3.6 + phase);
        }
      }
      tags.forEach((g, i) => { if (g.scale.x > 0.5) g.rotation.z = 0.06 * Math.sin(t * 3 + i); });
    });
  }

  // ---------------- effects

  private startFx() {
    const fx = this.set.spread.fx ?? [];
    if (this.set.light) {
      const light = this.set.light;
      const stop = this.world.onTick((_, t) => {
        light.intensity = 1.6 + 0.5 * Math.sin(t * 13) * Math.sin(t * 7.3) + (this.reduced() ? 0 : 0.25 * Math.sin(t * 29));
      });
      this.fxStop.push(() => { stop(); gsap.to(light, { intensity: 0, duration: 0.3 }); });
    }
    if (fx.includes('snow') && !this.reduced()) this.snow();
  }

  private snow() {
    const flakes: THREE.Sprite[] = [];
    const mat = new THREE.SpriteMaterial({ map: SNOW, transparent: true, depthWrite: false, opacity: 0.95 });
    for (let i = 0; i < 70; i++) {
      const s = new THREE.Sprite(mat);
      const k = 0.06 + Math.random() * 0.08;
      s.scale.set(k, k, k);
      s.position.set(-6 + Math.random() * 12, Math.random() * 6, -3 + Math.random() * 6.4);
      s.userData.v = 0.35 + Math.random() * 0.45;
      s.userData.ph = Math.random() * 6;
      this.group.add(s);
      flakes.push(s);
    }
    const stop = this.world.onTick((dt, t) => {
      for (const s of flakes) {
        s.position.y -= s.userData.v * dt;
        s.position.x += Math.sin(t + s.userData.ph) * 0.12 * dt;
        if (s.position.y < 0.05) s.position.y = 5.5 + Math.random();
      }
    });
    this.fxStop.push(() => {
      stop();
      gsap.to(mat, { opacity: 0, duration: 0.3, onComplete: () => flakes.forEach((f) => this.group.remove(f)) });
    });
  }

  private ensureParticles() {
    if (this.particleStop) return;
    this.particleStop = this.world.onTick((dt) => {
      for (const q of this.particles) {
        q.life += dt;
        q.v.y -= (q.s instanceof THREE.Mesh ? 2.4 : 0.15) * dt;
        q.s.position.addScaledVector(q.v, dt);
        if (q.s instanceof THREE.Mesh) {
          q.s.rotation.z += q.spin * dt;
          if (q.s.position.y < 0.02) { q.s.position.y = 0.02; q.v.set(q.v.x * 0.8, 0, q.v.z * 0.8); }
        }
        const a = 1 - q.life / q.max;
        (q.s.material as THREE.Material & { opacity: number }).opacity = Math.max(0, a);
      }
      this.particles = this.particles.filter((q) => {
        if (q.life < q.max) return true;
        this.group.remove(q.s);
        return false;
      });
    });
  }

  /** a puff of grey paper-scrap soot from a pop-up's foot */
  soot(p: Piece) {
    if (this.reduced()) return;
    this.ensureParticles();
    const at = new THREE.Vector3();
    p.parts[0].hinge.getWorldPosition(at);
    at.z += 0.35;
    const greys = ['#3e3c40', '#58565a', '#78767a', '#2e2c30', '#969498'];
    for (let i = 0; i < 34; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06 + Math.random() * 0.09, 0.04 + Math.random() * 0.06),
        new THREE.MeshBasicMaterial({ color: greys[i % greys.length], transparent: true, side: THREE.DoubleSide }),
      );
      m.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.15 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3));
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * (0.6 + Math.random() * 1.4), 1.2 + Math.random() * 1.6, Math.sin(a) * 0.8 + 0.6);
      this.group.add(m);
      this.particles.push({ s: m, v, life: 0, max: 1.4 + Math.random() * 1.2, spin: -6 + Math.random() * 12 });
    }
  }

  /** sleigh-bell sparkles behind a moving pop-up */
  trail(p: Piece, seconds: number, dir: 1 | -1) {
    if (this.reduced()) return;
    this.ensureParticles();
    const mat = new THREE.SpriteMaterial({ map: STAR, transparent: true, depthWrite: false });
    let acc = 0;
    const at = new THREE.Vector3();
    const stop = this.world.onTick((dt) => {
      acc += dt * 40;
      while (acc >= 1) {
        acc -= 1;
        p.marker.getWorldPosition(at);
        const s = new THREE.Sprite(mat.clone());
        const k = 0.08 + Math.random() * 0.14;
        s.scale.set(k, k, k);
        s.position.copy(at).add(new THREE.Vector3(dir * 0.3 + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.25, 0.1));
        this.group.add(s);
        this.particles.push({ s, v: new THREE.Vector3(dir * (0.2 + Math.random() * 0.4), 0.05, 0), life: 0, max: dir === 1 ? 1.6 : 2.6, spin: 0 });
      }
    });
    gsap.delayedCall(seconds, stop);
  }

  // ---------------- named actions (story.ts)

  /** every moment of a step, at once (arriving at a step, or skipping) */
  run(step: number, instant: boolean) {
    for (const name of this.set.spread.steps[step]?.actions ?? []) this.fire(name, instant);
  }
  reset(step: number) {
    for (const name of this.set.spread.steps[step]?.actions ?? []) {
      try { this.act(name.split('@')[0], false, true); } catch (e) { console.warn(e); }
    }
  }
  /** one moment ('santa-rise', 'nudge:gifts'; any '@word' cue is ignored here) */
  fire(name: string, instant: boolean) {
    try { this.act(name.split('@')[0], instant, false); } catch (e) { console.warn(e); }
  }

  /** the reader clicked a pop-up: it hops on its hinge with a twinkle (only while it is up and shown) */
  poke(id: string) {
    const p = this.set.pieces.get(id);
    if (!p || p.acts.some((a) => !a.visible) || p.acts.some((a) => gsap.isTweening(a.position))) return;
    this.act(`nudge:${id}`, false, false);
  }

  /** the reader let go of a page without turning it: bring the scene back to life */
  resume() {
    this.startIdles();
    this.startFx();
  }

  // ---------------- the last words, written across the book in gold ink

  private finale?: THREE.Mesh;
  /**
   * The closing words, set on the right-hand page like the last page of a printed book: a small
   * ornament, the two lines in gold, a rule and "The End". Written in, line by line, as if by a pen.
   */
  writeFinale(instant: boolean) {
    if (this.finale) return;
    const c = document.createElement('canvas');
    c.width = 1800; c.height = 1080;
    const g = c.getContext('2d')!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // the right page is 6.05 wide; leave it a margin all round
    const W = 5.0, H = (W * c.height) / c.width;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(3.05, 0.012, 0.75);
    plane.renderOrder = 2;
    this.group.add(plane);
    this.finale = plane;

    const cx = c.width / 2;
    const lines = [
      { text: 'Happy Christmas to all,', y: 430 },
      { text: 'and to all a good-night!', y: 610 },
    ];
    const ink = g.createLinearGradient(0, 300, 0, 700);
    [['#9a6418', 0], ['#e6bd5a', 0.35], ['#fbe7a6', 0.5], ['#d29a35', 0.66], ['#8f5c16', 1]]
      .forEach(([col, t]) => ink.addColorStop(t as number, col as string));
    const star = (x: number, y: number, r: number) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    };
    const rule = (y: number, half: number, gapHalf = 0) => {
      g.fillStyle = 'rgba(150,100,30,.75)';
      g.fillRect(cx - half, y - 1.5, half - gapHalf, 3);
      g.fillRect(cx + gapHalf, y - 1.5, half - gapHalf, 3);
    };
    const draw = (p: number) => {
      g.clearRect(0, 0, c.width, c.height);
      // head ornament: a star between two short rules
      const head = Math.min(1, p * 4);
      g.globalAlpha = head;
      rule(250, 210, 52);
      g.fillStyle = ink; star(cx, 250, 34);
      g.globalAlpha = 1;
      lines.forEach((ln, i) => {
        // each line is "written" left to right, the second after the first
        const lp = Math.max(0, Math.min(1, (p - 0.1) * 2.6 - i));
        if (lp <= 0) return;
        g.save();
        g.font = 'italic 600 156px "Cormorant Garamond", Georgia, serif';
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        const w = g.measureText(ln.text).width;
        const x0 = cx - w / 2 - 20;
        g.beginPath(); g.rect(x0, 0, (w + 40) * lp, c.height); g.clip();
        // pressed into the paper: a faint dark rim below, a light edge above
        g.fillStyle = 'rgba(90,50,10,.35)'; g.fillText(ln.text, cx + 1.5, ln.y + 3);
        g.fillStyle = 'rgba(255,248,225,.55)'; g.fillText(ln.text, cx - 1, ln.y - 1.5);
        g.fillStyle = ink; g.fillText(ln.text, cx, ln.y);
        if (lp < 1) {
          const nx = x0 + (w + 40) * lp;
          const r = g.createRadialGradient(nx, ln.y - 40, 0, nx, ln.y - 40, 80);
          r.addColorStop(0, 'rgba(255,236,170,.85)'); r.addColorStop(1, 'rgba(255,236,170,0)');
          g.fillStyle = r; g.fillRect(nx - 80, ln.y - 120, 160, 160);
        }
        g.restore();
      });
      // the rule and "The End" settle in last
      const tail = Math.max(0, Math.min(1, (p - 0.86) / 0.14));
      if (tail > 0) {
        g.globalAlpha = tail;
        rule(735, 150);
        g.font = '600 46px "Cormorant Garamond", Georgia, serif';
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.fillStyle = 'rgba(120,52,30,.85)';
        (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '14px';
        g.fillText('THE END', cx + 7, 830);
        g.globalAlpha = 1;
      }
      tex.needsUpdate = true;
    };
    // clear the stage for the closing words: the front pop-ups bow out, the verse slip steps aside
    for (const id of ['tree', 'border-bottom']) { const p = this.set.pieces.get(id); if (p) this.fade(p, 0, instant ? 0 : 0.9); }
    window.dispatchEvent(new CustomEvent('book:finale', { detail: true }));
    if (instant || this.reduced()) { draw(1); return; }
    const o = { p: 0 };
    gsap.to(o, { p: 1, duration: 5, ease: 'power1.inOut', onUpdate: () => draw(o.p) });
    this.sound.bells(4);
  }

  /** world-space centre of a pop-up, for the camera to lean in on */
  focusPoint(id: string) {
    // 'a+b' frames the point between two pop-ups (the village halves, Santa and the narrator)
    const ps = id.split('+').map((k) => this.set.pieces.get(k)).filter((p): p is Piece => !!p);
    if (!ps.length) return null;
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (const p of ps) { p.marker.getWorldPosition(w); v.add(w); }
    return v.divideScalar(ps.length);
  }

  /** a few little paper stars bursting from a point */
  private sparkAt(at: THREE.Vector3, n: number) {
    if (this.reduced()) return;
    this.ensureParticles();
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: STAR, transparent: true, depthWrite: false }));
      const k = 0.06 + Math.random() * 0.08;
      sp.scale.set(k, k, k);
      const a = (i / n) * Math.PI * 2;
      sp.position.copy(at).add(new THREE.Vector3(Math.cos(a) * 0.22, Math.sin(a) * 0.14, 0.12));
      this.group.add(sp);
      this.particles.push({ s: sp, v: new THREE.Vector3(Math.cos(a) * 0.45, Math.sin(a) * 0.35 + 0.25, 0.05), life: 0, max: 0.8 + Math.random() * 0.4, spin: 0 });
    }
  }

  /** a ring of little paper stars around a pop-up */
  private twinkle(p: Piece) {
    if (this.reduced()) return;
    this.ensureParticles();
    const at = new THREE.Vector3();
    p.marker.getWorldPosition(at);
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: STAR, transparent: true, depthWrite: false }));
      const k = 0.1 + Math.random() * 0.12;
      s.scale.set(k, k, k);
      const a = (i / 18) * Math.PI * 2;
      s.position.copy(at).add(new THREE.Vector3(Math.cos(a) * 0.5, Math.sin(a) * 0.6, 0.25));
      this.group.add(s);
      this.particles.push({ s, v: new THREE.Vector3(Math.cos(a) * 0.5, Math.sin(a) * 0.5 + 0.3, 0.1), life: 0, max: 1.1 + Math.random() * 0.5, spin: 0 });
    }
  }

  private act(name: string, instant: boolean, undo: boolean) {
    const done = <T extends gsap.core.Animation>(a: T) => { if (instant) a.progress(1); return a; };
    const [kind, id] = name.split(':');
    if (kind === 'tag') {
      // a reindeer's name is called: its tag springs up and glows gold, and the camera looks at it
      const holder = this.set.tags[Number(id)];
      if (!holder || undo || instant || this.reduced()) return;
      const tag = holder.children[1] as THREE.Mesh | undefined;
      gsap.killTweensOf(holder.scale);
      gsap.fromTo(holder.scale, { x: 1, y: 1, z: 1 }, { x: 1.75, y: 1.75, z: 1.75, duration: 0.24, ease: 'power2.out', yoyo: true, repeat: 1 });
      gsap.fromTo(holder.position, { y: holder.position.y }, { y: holder.position.y + 0.12, duration: 0.22, ease: 'power2.out', yoyo: true, repeat: 1 });
      const mat = tag?.material as THREE.MeshLambertMaterial | undefined;
      if (mat) {
        mat.emissive.set('#ffc34d');
        gsap.fromTo(mat, { emissiveIntensity: 0.9 }, { emissiveIntensity: 0, duration: 1.3, ease: 'power2.out' });
      }
      const at = new THREE.Vector3();
      (tag ?? holder).getWorldPosition(at);
      this.sparkAt(at, 10);
      this.sound.bells(1);
      window.dispatchEvent(new CustomEvent('book:look', { detail: { x: at.x, y: at.y, z: at.z, last: Number(id) === this.set.tags.length - 1 } }));
      return;
    }
    if (kind === 'drop') {
      // down the chimney he comes with a bound: out of nowhere, dropping in with a puff of soot
      const p = this.set.pieces.get(id);
      if (!p) return;
      for (const a of p.acts) gsap.killTweensOf(a.position);
      if (undo) { this.fade(p, 0, 0.25); return; }
      if (instant || this.reduced()) { this.fade(p, 1); p.acts.forEach((a) => a.position.set(0, 0, 0)); return; }
      this.fade(p, 1, 0.12);
      p.acts.forEach((a) => gsap.fromTo(a.position, { y: 2.6 }, { y: 0, duration: 0.8, ease: 'bounce.out' }));
      gsap.delayedCall(0.38, () => { this.soot(p); this.sound.thump(); });
      return;
    }
    if (kind === 'giggle') {
      // someone laughs in spite of himself: a few quick shaking hops
      const p = this.set.pieces.get(id);
      if (!p || undo || instant || this.reduced()) return;
      for (const a of p.acts) {
        gsap.killTweensOf(a.position); gsap.killTweensOf(a.rotation); gsap.killTweensOf(a.scale);
        const tl = gsap.timeline();
        for (let i = 0; i < 4; i++) {
          tl.to(a.position, { y: 0.16, duration: 0.13, ease: 'power2.out' }).to(a.position, { y: 0, duration: 0.17, ease: 'power2.in' });
        }
        gsap.timeline().to(a.rotation, { z: 0.09, duration: 0.15, ease: 'sine.inOut', yoyo: true, repeat: 7 }).to(a.rotation, { z: 0, duration: 0.2 });
        gsap.fromTo(a.scale, { x: 1.06, y: 0.94 }, { x: 1, y: 1, duration: 1.2, ease: 'elastic.out(1.1,0.3)' });
      }
      this.twinkle(p);
      this.sound.fwip();
      return;
    }
    if (kind === 'appear') {
      // a pop-up joins the scene on its word: it springs up off the page with a twinkle
      const p = this.set.pieces.get(id);
      if (!p) return;
      for (const a of p.acts) { gsap.killTweensOf(a.scale); gsap.killTweensOf(a.rotation); }
      if (undo) { this.fade(p, 0, 0.3); return; }
      if (instant || this.reduced()) { this.fade(p, 1); p.acts.forEach((a) => { a.scale.set(1, 1, 1); a.rotation.x = 0; }); return; }
      this.fade(p, 1, 0.25);
      for (const a of p.acts) {
        gsap.fromTo(a.rotation, { x: -1.2 }, { x: 0, duration: 0.85, ease: 'back.out(1.8)' });
        gsap.fromTo(a.scale, { x: 0.7, y: 0.7, z: 0.7 }, { x: 1, y: 1, z: 1, duration: 0.7, ease: 'back.out(2)' });
      }
      gsap.delayedCall(0.35, () => this.twinkle(p));
      this.sound.fwip();
      return;
    }
    if (id) {
      // generic paper moments: only when the step is first revealed
      if (undo || instant || !this.set.pieces.has(id)) return;
      const p = this.p(id);
      if (kind === 'nudge') {
        for (const a of p.acts) {
          gsap.timeline().to(a.position, { y: 0.22, duration: 0.18, ease: 'power2.out' }).to(a.position, { y: 0, duration: 0.5, ease: 'bounce.out' });
          gsap.fromTo(a.rotation, { z: 0 }, { z: 0.05, duration: 0.12, yoyo: true, repeat: 3, ease: 'sine.inOut' });
        }
        this.twinkle(p);
        this.sound.fwip();
      } else if (kind === 'jiggle') {
        for (const a of p.acts) gsap.fromTo(a.scale, { x: 1.06, y: 0.94 }, { x: 1, y: 1, duration: 1.1, ease: 'elastic.out(1.2,0.25)' });
        this.sound.fwip();
      } else if (kind === 'soot') {
        this.soot(p);
        for (const a of p.acts) gsap.fromTo(a.position, { y: 0 }, { y: 0.15, duration: 0.15, yoyo: true, repeat: 1 });
        this.sound.thump();
      } else if (kind === 'dash') {
        for (const a of p.acts) gsap.timeline().to(a.position, { x: -1.1, y: 0.35, duration: 0.55, ease: 'power2.in' }).to(a.position, { x: 0, y: 0, duration: 0.9, ease: 'power3.out' });
        this.trail(p, 1.1, 1);
        this.sound.bells(6);
      }
      return;
    }
    switch (name) {
      case 'father-lean': {
        // Tore open the shutters: he leans out of the window, toward us
        const p = this.p('father');
        for (const a of p.acts) done(gsap.to(a.position, { z: undo ? 0 : 0.3, y: undo ? 0 : -0.06, duration: undo ? 0.4 : 0.7, ease: undo ? 'power2.out' : 'back.out(2.6)' }));
        for (const a of p.acts) done(gsap.to(a.scale, { x: undo ? 1 : 1.08, y: undo ? 1 : 1.08, duration: 0.6 }));
        break;
      }
      case 'reindeer-tags': {
        if (undo) break;
        const tl = gsap.timeline();
        this.set.tags.forEach((g, i) => tl.to(g.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(2.6)' }, i * 0.07));
        done(tl);
        if (!instant) this.sound.bells(5);
        break;
      }
      case 'reindeer-hop': {
        if (undo || instant) break;
        const p = this.p('reindeer');
        for (const a of p.acts) gsap.to(a.position, { y: 0.13, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 5 });
        this.sound.bells();
        break;
      }
      case 'finale-script': {
        if (undo) {
          if (this.finale) { this.group.remove(this.finale); this.finale = undefined; }
          for (const id of ['tree', 'border-bottom']) { const p = this.set.pieces.get(id); if (p) this.fade(p, 1, 0.5); }
          window.dispatchEvent(new CustomEvent('book:finale', { detail: false }));
          break;
        }
        // let the sleigh clear the moon first
        if (instant) this.writeFinale(true);
        else gsap.delayedCall(1.2, () => this.writeFinale(false));
        break;
      }
      case 'stockings-fill': {
        if (undo) break;
        const p = this.p('mantel');
        for (const a of p.acts) done(gsap.fromTo(a.scale, { y: 1.1 }, { y: 1, duration: 0.6, ease: 'elastic.out(1,0.45)' }));
        break;
      }
      case 'santa-rise': {
        // up the chimney he rose
        const p = this.p('santa');
        if (undo) {
          for (const a of p.acts) gsap.to(a.position, { y: 0, duration: 0.45, ease: 'power2.out' });
          this.fade(p, 1, 0.3);
          break;
        }
        for (const a of p.acts) done(gsap.to(a.position, { y: 2.4, duration: 0.9, ease: 'power2.in' }));
        if (instant) this.fade(p, 0);
        else this.fade(p, 0, 0.35, 0.55);
        break;
      }
      case 'sleigh-fly-away': {
        const p = this.p('sleigh');
        if (undo) {
          for (const a of p.acts) { gsap.killTweensOf(a.position); gsap.killTweensOf(a.scale); gsap.to(a.position, { x: 0, y: 0, duration: 0.7 }); gsap.to(a.scale, { x: 1, y: 1, z: 1, duration: 0.7 }); }
          this.fade(p, 1, 0.4);
          break;
        }
        for (const a of p.acts) {
          done(gsap.to(a.position, { x: 5.2, y: 1.9, duration: 2.3, ease: 'power2.in' }));
          done(gsap.to(a.scale, { x: 0.3, y: 0.3, z: 0.3, duration: 2.3, ease: 'power2.in' }));
        }
        if (instant) this.fade(p, 0);
        else {
          gsap.delayedCall(1.8, () => this.fade(p, 0, 0.5));
          this.trail(p, 2.4, -1);
          this.sound.bells(9);
        }
        break;
      }
    }
  }
}
