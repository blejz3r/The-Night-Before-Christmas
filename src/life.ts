import gsap from 'gsap';
import * as THREE from 'three';
import type { Sound } from './audio';
import { pointOn, type Piece, type SceneSet, type World } from './world';

/** a clipping plane's normal while it is switched off (pushed far away, it cuts nothing) */
const OFF = new THREE.Vector3(0, -1, 0);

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
/** a long thin four-pointed glint, the kind that flashes in a twinkling eye */
function glintTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const halo = g.createRadialGradient(64, 64, 0, 64, 64, 30);
  halo.addColorStop(0, 'rgba(255,250,230,1)'); halo.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fffbe9';
  for (const [dx, dy, len, wid] of [[1, 0, 62, 5], [0, 1, 62, 5], [0.707, 0.707, 26, 3], [0.707, -0.707, 26, 3]]) {
    g.beginPath();
    g.moveTo(64 + dx * len, 64 + dy * len);
    g.lineTo(64 - dy * wid, 64 + dx * wid);
    g.lineTo(64 - dx * len, 64 - dy * len);
    g.lineTo(64 + dy * wid, 64 - dx * wid);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** a little cut-paper pipe (the picture of St. Nick has none): stem to the left, bowl up on the right */
function pipeTex() {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 200;
  const g = c.getContext('2d')!;
  const shape = (ctx: CanvasRenderingContext2D) => {
    ctx.beginPath();
    // stem: from the mouth end (left) curving gently down to the bowl
    ctx.moveTo(14, 70); ctx.quadraticCurveTo(120, 96, 196, 120);
    ctx.lineTo(196, 140); ctx.quadraticCurveTo(116, 118, 12, 86); ctx.closePath();
    ctx.moveTo(176, 72); // bowl
    ctx.lineTo(276, 72); ctx.quadraticCurveTo(282, 176, 228, 180); ctx.quadraticCurveTo(178, 178, 176, 72); ctx.closePath();
  };
  // the cream die-cut edge, then the paper itself
  g.save(); g.strokeStyle = '#f4ead3'; g.lineWidth = 16; g.lineJoin = 'round'; shape(g); g.stroke(); g.fillStyle = '#f4ead3'; g.fill(); g.restore();
  const wood = g.createLinearGradient(0, 70, 0, 180);
  wood.addColorStop(0, '#8a5530'); wood.addColorStop(0.6, '#6b3d1f'); wood.addColorStop(1, '#4a2914');
  g.fillStyle = wood; shape(g); g.fill();
  // a dark mouthpiece, the rim of the bowl and the ember inside it
  g.fillStyle = '#2a1a10'; g.beginPath(); g.moveTo(12, 70); g.lineTo(38, 75); g.lineTo(37, 92); g.lineTo(11, 86); g.closePath(); g.fill();
  g.fillStyle = '#3a2112'; g.fillRect(176, 70, 100, 12);
  g.fillStyle = '#ff8a2a'; g.beginPath(); g.ellipse(226, 74, 40, 6, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,220,150,.9)'; g.beginPath(); g.ellipse(220, 73, 18, 3, 0, 0, Math.PI * 2); g.fill();
  // a soft highlight along the top of the stem and bowl, like light on felt
  g.strokeStyle = 'rgba(255,214,170,.35)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(40, 76); g.quadraticCurveTo(120, 98, 190, 120); g.stroke();
  g.beginPath(); g.moveTo(186, 90); g.quadraticCurveTo(190, 160, 222, 170); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let SNOW: THREE.Texture, STAR: THREE.Texture, GLINT: THREE.Texture, PIPE: THREE.Texture;
const GLOWS = new Map<string, THREE.Texture>();
const glow = (color: string) => { let t = GLOWS.get(color); if (!t) { t = dot(color); GLOWS.set(color, t); } return t; };

interface Particle { s: THREE.Sprite | THREE.Mesh; v: THREE.Vector3; life: number; max: number; spin: number }

export class SpreadLife {
  private idleStop?: () => void;
  private fxStop: (() => void)[] = [];
  private particles: Particle[] = [];
  private particleStop?: () => void;
  private group = new THREE.Group();
  /** the top of the chimney Santa rises up (santa-rise); set far away while he isn't being cut off */
  private chimney = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4);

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
    for (const p of set.pieces.values()) for (const n of p.idles) {
      for (const ch of [...n.children]) if (ch.userData.fx) { gsap.killTweensOf(ch.scale); gsap.killTweensOf(ch.position); n.remove(ch); }
    }
    for (const t of set.tags) { gsap.killTweensOf(t.scale); t.scale.setScalar(0.001); }
    // Santa going up the chimney is cut off at its top by a clipping plane. It is put on his materials now,
    // switched off, so the shaders that clip are ready before the moment (no stall when he rises)
    const riser = set.spread.steps.some((st) => st.actions?.some((a) => a.startsWith('santa-rise'))) ? set.pieces.get('santa') : undefined;
    if (riser) {
      this.chimney.set(OFF, 1e4);
      riser.idles[0].traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        (m.material as THREE.Material).clippingPlanes = [this.chimney];
        if (m.customDepthMaterial) m.customDepthMaterial.clippingPlanes = [this.chimney];
      });
    }
    world.clearPage(set.index);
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
        // the name tags hang free above the team: out during the turn they float over the folding house,
        // so they wait and grow in once the page has landed (land())
        if (!name.startsWith('finale-script') && name !== 'reindeer-tags') this.fire(name, true);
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
        else if (name === 'reindeer-tags') {
          this.set.tags.forEach((g, i) => { if (this.reduced()) g.scale.setScalar(1); else gsap.to(g.scale, { x: 1, y: 1, z: 1, duration: 0.45, delay: 0.15 + i * 0.07, ease: 'back.out(2.6)' }); });
        }
      }
    }
    this.startIdles();
    this.startFx();
  }

  /** before the paper moves */
  leave() {
    this.idleStop?.();
    this.fxStop.forEach((f) => f());
    this.fxStop = [];
  }

  dispose() {
    this.finaleTween?.progress(1).kill(); // a page turned mid-writing keeps its words whole
    this.loops.forEach((l) => l.kill());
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
    const at = new THREE.Vector3();
    (p.parts[0]?.hinge ?? p.acts[0]).getWorldPosition(at);
    at.z += 0.35;
    this.puff(at, 34, 1);
  }

  /** grey paper-scrap soot thrown out from a point; up > 1 sends it higher and narrower (out of a chimney) */
  private puff(at: THREE.Vector3, n: number, up: number) {
    if (this.reduced()) return;
    this.ensureParticles();
    const greys = ['#3e3c40', '#58565a', '#78767a', '#2e2c30', '#969498'];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06 + Math.random() * 0.09, 0.04 + Math.random() * 0.06),
        new THREE.MeshBasicMaterial({ color: greys[i % greys.length], transparent: true, side: THREE.DoubleSide }),
      );
      m.position.copy(at).add(new THREE.Vector3(((Math.random() - 0.5) * 0.6) / up, 0.15 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3));
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3((Math.cos(a) * (0.6 + Math.random() * 1.4)) / up, (1.2 + Math.random() * 1.6) * up, Math.sin(a) * 0.8 + 0.6);
      this.group.add(m);
      this.particles.push({ s: m, v, life: 0, max: 1.4 + Math.random() * 1.2, spin: -6 + Math.random() * 12 });
    }
  }

  /**
   * Where Santa goes up the chimney on spread 8, worked out from the fireplace picture: the middle of its
   * flue and the chimney's top, in the space Santa rides in (the fireplace card's), and the scale at which
   * he fits inside the flue with his hat just under the top.
   */
  private flue(santa: Piece) {
    const fp = this.p('fireplace');
    const f = fp.pop.flue ?? [0.35, 0, 0.63, 0.3];
    const mid = pointOn(fp, (f[0] + f[2]) / 2, 0, 0);
    const top = pointOn(fp, 0.5, f[1], 0).y;
    const node = santa.acts[0].parent!;
    const lift = santa.pop.y ?? 0;
    const s = Math.max(0.55, Math.min(1, (top - 0.03 - lift) / (santa.h * (1 - santa.pad[1]))));
    const m = fp.idles[0].matrixWorld;
    const at = new THREE.Vector3(mid.x, top, 0.05).applyMatrix4(m);
    const normal = new THREE.Vector3(0, -1, 0).transformDirection(m);
    return { dx: mid.x - node.position.x, s, rise: santa.h * s + 0.12, at, normal };
  }

  /** a gust of cut-paper autumn leaves (spread 5) */
  private leaves() {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.1);
    shape.quadraticCurveTo(0.075, -0.02, 0, 0.11);
    shape.quadraticCurveTo(-0.075, -0.02, 0, -0.1);
    const geo = new THREE.ShapeGeometry(shape, 6);
    const colours = ['#d0662e', '#e8a23a', '#b8462a', '#e3c04a', '#c9562e', '#9a5a2a'];
    const house = this.set.pieces.get('house');
    const hx = house ? house.parts[0].x0 : -2;
    const tl = gsap.timeline({ onComplete: () => { tl.kill(); } });
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colours[i % colours.length], transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      const sc = 0.95 + Math.random() * 0.55;
      m.scale.setScalar(sc);
      const x0 = hx - 4.5 + Math.random() * 5.5, z0 = -2.2 + Math.random() * 4.2, y0 = 2.6 + Math.random() * 1.8;
      m.position.set(x0, y0, z0);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = 0;
      this.group.add(m);
      const t0 = Math.random() * 1.6, dur = 3.2 + Math.random() * 1.6;
      const x1 = x0 + 2.4 + Math.random() * 3.2;
      // the leaves that blow into the house fly back up, the rest settle in the snow
      const up = Math.abs(x0 + (x1 - x0) * 0.6 - hx) < 2.2 && Math.random() < 0.7;
      const pos = m.position, rot = m.rotation;
      tl.to(mat, { opacity: 1, duration: 0.3 }, t0);
      tl.to(pos, { x: x1, duration: dur, ease: 'sine.inOut' }, t0);
      tl.to(pos, { z: z0 + (Math.random() - 0.5) * 1.2, duration: dur, ease: 'sine.inOut' }, t0);
      // fluttering down: a few swoops, each a little lower
      const swoops = 3 + Math.floor(Math.random() * 2), yEnd = up ? 1.1 + Math.random() * 0.8 : 0.04;
      for (let k = 0; k < swoops; k++) {
        const y = y0 + (yEnd - y0) * ((k + 1) / swoops);
        tl.to(pos, { y, duration: dur / swoops, ease: k % 2 ? 'power1.in' : 'sine.inOut' }, t0 + (k * dur) / swoops);
      }
      tl.to(rot, { x: rot.x + 4 + Math.random() * 6, y: rot.y + 3 + Math.random() * 5, z: rot.z + (Math.random() - 0.5) * 8, duration: dur, ease: 'none' }, t0);
      if (up) {
        tl.to(pos, { y: 5.5 + Math.random() * 2, x: '+=' + (1 + Math.random() * 2), duration: 1.6, ease: 'power2.in' }, t0 + dur);
        tl.to(rot, { x: '+=8', duration: 1.6, ease: 'none' }, t0 + dur);
        tl.to(mat, { opacity: 0, duration: 0.6 }, t0 + dur + 1.0);
      } else {
        tl.to(rot, { x: -Math.PI / 2, y: 0, duration: 0.5, ease: 'power2.out' }, t0 + dur - 0.4);
        tl.to(mat, { opacity: 0, duration: 1.2 }, t0 + dur + 2.2);
      }
      tl.add(() => { this.group.remove(m); mat.dispose(); }, t0 + dur + 3.5);
    }
    tl.add(() => geo.dispose());
    this.loops.push(tl);
    this.sound.rustle();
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

  /** soft white thistle-down drifting up and back from a pop-up as it rises */
  private thistle(p: Piece, seconds: number) {
    if (this.reduced()) return;
    this.ensureParticles();
    const mat = new THREE.SpriteMaterial({ map: SNOW, color: '#fff7e6', transparent: true, depthWrite: false });
    let acc = 0;
    const at = new THREE.Vector3();
    const stop = this.world.onTick((dt) => {
      acc += dt * 14;
      while (acc >= 1) {
        acc -= 1;
        p.marker.getWorldPosition(at);
        const s = new THREE.Sprite(mat.clone());
        const k = 0.07 + Math.random() * 0.1;
        s.scale.set(k, k, k);
        s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.9, -0.35 + (Math.random() - 0.5) * 0.3, 0.12));
        this.group.add(s);
        this.particles.push({ s, v: new THREE.Vector3(-0.15 - Math.random() * 0.35, 0.25 + Math.random() * 0.35, (Math.random() - 0.5) * 0.2), life: 0, max: 2.2 + Math.random() * 1.2, spin: 0 });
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

  private finale = false;
  private finaleTween?: gsap.core.Tween;
  /**
   * The closing words, printed into the right-hand page like the last page of a real book: a small
   * star between two rules, the two lines in gold foil, a rule and THE END. They are drawn onto the
   * page's own paper, so the light, the shadows and the bend of the leaf fall on them like on the rest
   * of the printing, and the paper's fibres show faintly through the foil. Written in line by line.
   */
  writeFinale(instant: boolean) {
    if (this.finale) return;
    this.finale = true;
    const i = this.set.index;
    // where it goes on the spread's 1900 x 1000 layout: the middle of the right page, toward the front
    const cx = 1430, top = 470;
    const lines = [
      { text: 'Merry Christmas to all,', y: top + 95 },
      { text: 'and to all a good-night!', y: top + 182 },
    ];
    const font = 'italic 600 66px "Cormorant Garamond", Georgia, serif';
    // the foil is set on its own sheet first, then laid onto the paper a touch translucent and worn
    const foil = document.createElement('canvas');
    foil.width = 900; foil.height = 420;
    const fg = foil.getContext('2d')!;
    const ox = cx - foil.width / 2, oy = top - 60;
    const wear: [number, number, number][] = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let k = 0; k < 420; k++) wear.push([rnd() * foil.width, rnd() * foil.height, 0.4 + rnd() * 1.1]);
    const gold = (g: CanvasRenderingContext2D, y0: number, y1: number) => {
      const ink = g.createLinearGradient(0, y0, 0, y1);
      [['#6f430b', 0], ['#b98526', 0.3], ['#e2b95a', 0.5], ['#a96f1c', 0.7], ['#5e3807', 1]]
        .forEach(([col, t]) => ink.addColorStop(t as number, col as string));
      return ink;
    };
    const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.42 : r;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    };
    const draw = (p: number) => {
      fg.clearRect(0, 0, foil.width, foil.height);
      fg.save();
      fg.translate(-ox, -oy);
      const head = Math.min(1, p * 4);
      fg.globalAlpha = head;
      fg.fillStyle = gold(fg, top - 15, top + 15);
      fg.fillRect(cx - 150, top - 1, 112, 2); fg.fillRect(cx + 38, top - 1, 112, 2);
      star(fg, cx, top, 15);
      fg.globalAlpha = 1;
      fg.font = font; fg.textAlign = 'center'; fg.textBaseline = 'alphabetic';
      lines.forEach((ln, li) => {
        const lp = Math.max(0, Math.min(1, (p - 0.1) * 2.6 - li));
        if (lp <= 0) return;
        const w = fg.measureText(ln.text).width;
        const x0 = cx - w / 2 - 12;
        fg.save();
        fg.beginPath(); fg.rect(x0, 0, (w + 24) * lp, 2000); fg.clip();
        fg.fillStyle = gold(fg, ln.y - 55, ln.y + 12);
        fg.fillText(ln.text, cx, ln.y);
        fg.restore();
      });
      const tail = Math.max(0, Math.min(1, (p - 0.86) / 0.14));
      if (tail > 0) {
        fg.globalAlpha = tail;
        fg.fillStyle = gold(fg, top + 215, top + 260);
        fg.fillRect(cx - 70, top + 220, 140, 2);
        fg.font = '600 21px "Cormorant Garamond", Georgia, serif';
        (fg as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '7px';
        fg.fillText('THE END', cx + 3.5, top + 262);
        fg.globalAlpha = 1;
      }
      fg.restore();
      // worn foil: tiny flecks where the paper shows through
      fg.globalCompositeOperation = 'destination-out';
      fg.fillStyle = 'rgba(0,0,0,.55)';
      for (const [x, y, r] of wear) { fg.beginPath(); fg.arc(x, y, r, 0, Math.PI * 2); fg.fill(); }
      fg.globalCompositeOperation = 'source-over';
      this.world.printOnPage(i, (c) => {
        // pressed into the paper: a soft dark lip below, a faint light edge above, then the foil
        c.globalAlpha = 0.28; c.filter = 'blur(0.6px) brightness(0.25)'; c.drawImage(foil, ox + 1, oy + 1.6);
        c.globalAlpha = 0.35; c.filter = 'brightness(2.2) saturate(0.3)'; c.drawImage(foil, ox - 0.6, oy - 0.8);
        c.filter = 'none'; c.globalAlpha = 0.94; c.drawImage(foil, ox, oy);
        c.globalAlpha = 1;
      });
    };
    // clear the stage for the closing words: the front pop-ups bow out, the verse slip steps aside
    for (const id of ['tree', 'border-bottom']) { const p = this.set.pieces.get(id); if (p) this.fade(p, 0, instant ? 0 : 0.9); }
    window.dispatchEvent(new CustomEvent('book:finale', { detail: true }));
    if (instant || this.reduced()) { draw(1); return; }
    const o = { p: 0 };
    this.finaleTween = gsap.to(o, { p: 1, duration: 5, ease: 'power1.inOut', onUpdate: () => draw(o.p) });
    this.sound.bells(4);
  }

  /** world-space centre of a pop-up, for the camera to lean in on */
  focusPoint(id: string) {
    // 'a+b' frames the point between two pop-ups (the village halves, Santa and the narrator);
    // 'santa.face' looks at one of a pop-up's marked points instead of its middle
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    let n = 0;
    for (const key of id.split('+')) {
      const [pid, mark] = key.split('.');
      const p = this.set.pieces.get(pid);
      if (!p) continue;
      const m = mark ? p.pop.marks?.[mark]?.[0] : undefined;
      if (m) w.copy(pointOn(p, m[0], m[1], 0)).applyMatrix4(p.idles[0].matrixWorld);
      else p.marker.getWorldPosition(w);
      v.add(w); n++;
    }
    return n ? v.divideScalar(n) : null;
  }

  /**
   * world-space box around what a focus id looks at: the pop-up's painted card (with anything riding on it),
   * or for a marked point ('santa.face') a small region around that point. For keeping it in frame.
   */
  focusBox(id: string) {
    const box = new THREE.Box3(), part = new THREE.Box3();
    for (const key of id.split('+')) {
      const [pid, mark] = key.split('.');
      const p = this.set.pieces.get(pid);
      if (!p) continue;
      const m = mark ? p.pop.marks?.[mark]?.[0] : undefined;
      if (m) {
        const at = pointOn(p, m[0], m[1], 0).applyMatrix4(p.idles[0].matrixWorld);
        part.setFromCenterAndSize(at, new THREE.Vector3(1.3, 1.3, 0.3));
      } else {
        part.makeEmpty();
        // the cards themselves: not the name tags, which hang free above the team, nor effects or dowels
        const tags = new Set<THREE.Object3D>(this.set.tags);
        const walk = (o: THREE.Object3D) => {
          if (!o.visible || tags.has(o) || o.userData.fx) return;
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry instanceof THREE.PlaneGeometry) {
            mesh.geometry.computeBoundingBox();
            part.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
          }
          o.children.forEach(walk);
        };
        p.idles.forEach(walk);
      }
      box.union(part);
    }
    return box.isEmpty() ? null : box;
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

  // ---------------- St. Nick, looked at feature by feature (spread 7)

  /** endless little tweens (the ember in the pipe): killed when the page goes */
  private loops: (gsap.core.Tween | gsap.core.Timeline)[] = [];

  /** a flat glowing card laid on a pop-up, riding (and folding) with it */
  private patch(p: Piece, tex: THREE.Texture, w: number, h: number, at: THREE.Vector3, add = true, opacity = 0) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity, fog: false,
        blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }),
    );
    m.position.copy(at);
    m.renderOrder = 4;
    m.userData.fx = true;
    p.idles[0].add(m);
    return m;
  }
  private drop(m: THREE.Mesh) {
    (m.material as THREE.Material).dispose();
    m.geometry.dispose();
    m.parent?.remove(m);
  }
  /** fade a patch in, hold, fade out and throw it away */
  private flash(m: THREE.Mesh, peak: number, inT: number, hold: number, outT: number, delay = 0) {
    const mat = m.material as THREE.MeshBasicMaterial;
    return gsap.timeline({ delay, onComplete: () => this.drop(m) })
      .to(mat, { opacity: peak, duration: inT, ease: 'power2.out' })
      .to(mat, { opacity: 0, duration: outT, ease: 'power1.inOut' }, inT + hold);
  }

  private face(what: string, instant: boolean, undo: boolean) {
    const p = this.set.pieces.get('santa');
    const marks = p?.pop.marks;
    if (!p || !marks) return;
    GLINT ??= glintTex();
    const at = (k: string, i = 0, z = 0.04) => { const m = marks[k]?.[i]; return m ? pointOn(p, m[0], m[1], z) : null; };
    const W = p.w; // every size here is a share of the picture, so it fits however big he stands

    if (what === 'pipe') {
      // the stump of a pipe, held tight in his teeth: it pops in at the corner of his mouth and stays
      const a = at('pipe', 0, 0.05);
      if (!a || undo) { for (const ch of [...p.idles[0].children]) if (ch.userData.pipe) p.idles[0].remove(ch); return; }
      if (p.idles[0].children.some((ch) => ch.userData.pipe)) return;
      PIPE ??= pipeTex();
      const pw = W * 0.2, ph = pw * (200 / 320);
      const pivot = new THREE.Group();
      pivot.position.copy(a);
      pivot.userData.fx = true; pivot.userData.pipe = true;
      p.idles[0].add(pivot);
      const pipe = this.patch(p, PIPE, pw, ph, new THREE.Vector3(pw * 0.46, -ph * 0.05, 0), false, 1);
      pivot.add(pipe); // the stem's end sits in his mouth: the pipe turns about it
      const ember = this.patch(p, glow('rgba(255,150,60,1)'), pw * 0.34, pw * 0.34, new THREE.Vector3(pw * 0.7, ph * 0.29, 0.01), true, 0.6);
      pivot.add(ember);
      this.loops.push(gsap.to(ember.material, { opacity: 0.25, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
      pivot.userData.bowl = new THREE.Vector3(pw * 0.7, ph * 0.33, 0);
      if (instant || this.reduced()) return;
      gsap.fromTo(pivot.scale, { x: 0.01, y: 0.01, z: 1 }, { x: 1, y: 1, duration: 0.55, ease: 'back.out(2.4)' });
      gsap.fromTo(pivot.rotation, { z: -0.6 }, { z: 0, duration: 0.9, ease: 'elastic.out(1.1,0.45)' });
      this.sound.fwip();
      return;
    }
    if (undo || instant || this.reduced()) return;

    switch (what) {
      case 'eyes': {
        // his eyes, how they twinkled: a warm catch-light, then glints flash and turn on each eye
        for (let i = 0; i < 2; i++) {
          const e = at('eyes', i);
          if (!e) continue;
          // a catch-light on the pupil (small: his eyes are little dots), then the glints
          this.flash(this.patch(p, glow('rgba(255,244,214,1)'), W * 0.03, W * 0.03, e.clone().add(new THREE.Vector3(W * 0.004, W * 0.004, 0))), 0.55, 0.2, 1.2, 0.6);
          [0, 0.42, 1.05].forEach((d, k) => {
            const sz = W * (k === 1 ? 0.035 : 0.06);
            const g = this.patch(p, GLINT, sz, sz,
              e.clone().add(new THREE.Vector3(W * (k === 1 ? 0.016 : 0.006), W * (k === 1 ? 0.016 : 0.007), 0.01)), true, 0.9);
            g.scale.setScalar(0.01);
            gsap.timeline({ delay: d + i * 0.08, onComplete: () => this.drop(g) })
              .to(g.scale, { x: 1, y: 1, duration: 0.22, ease: 'back.out(3)' })
              .to(g.rotation, { z: Math.PI / 4, duration: 0.6, ease: 'sine.inOut' }, 0)
              .to(g.scale, { x: 0.01, y: 0.01, duration: 0.3, ease: 'power2.in' }, 0.36);
          });
        }
        this.sound.bells(2);
        break;
      }
      case 'dimples': {
        // his dimples, how merry: two quick little stars where his smile creases
        for (let i = 0; i < 2; i++) {
          const d = at('dimples', i);
          if (!d) continue;
          const s = this.patch(p, STAR, W * 0.05, W * 0.05, d, true, 1);
          s.scale.setScalar(0.01);
          gsap.timeline({ delay: i * 0.12, onComplete: () => this.drop(s) })
            .to(s.scale, { x: 1, y: 1, duration: 0.24, ease: 'back.out(3)' })
            .to(s.rotation, { z: 1.2, duration: 0.7 }, 0)
            .to(s.scale, { x: 0.01, y: 0.01, duration: 0.3 }, 0.45);
        }
        break;
      }
      case 'cheeks': {
        // cheeks like roses: they bloom pink, breathe twice and slowly cool
        for (let i = 0; i < 2; i++) {
          const c = at('cheeks', i, 0.035);
          if (!c) continue;
          const r = this.patch(p, glow('rgba(255,96,120,1)'), W * 0.15, W * 0.12, c, false);
          this.flash(r, 0.45, 0.6, 2.4, 1.4, i * 0.1);
          gsap.fromTo(r.scale, { x: 0.7, y: 0.7 }, { x: 1.1, y: 1.1, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: 3, delay: i * 0.1 });
          const shine = this.patch(p, glow('rgba(255,190,200,1)'), W * 0.07, W * 0.05, c.clone().add(new THREE.Vector3(-W * 0.012, W * 0.012, 0.005)));
          this.flash(shine, 0.35, 0.6, 2.2, 1.2, i * 0.1 + 0.15);
        }
        break;
      }
      case 'nose': {
        // his nose like a cherry: it lights up red with a bright shine, like a polished cherry
        const n = at('nose');
        if (!n) break;
        // painted cherry-red over the nose (not added light: that would wash it out to white), in a red halo
        const halo = this.patch(p, glow('rgba(255,60,60,1)'), W * 0.17, W * 0.17, n.clone().setZ(0.035));
        this.flash(halo, 0.4, 0.25, 1.6, 1.2);
        const r = this.patch(p, glow('rgba(214,22,40,1)'), W * 0.085, W * 0.085, n, false);
        this.flash(r, 0.78, 0.2, 1.8, 1.2);
        gsap.timeline().fromTo(r.scale, { x: 0.4, y: 0.4 }, { x: 1.25, y: 1.25, duration: 0.25, ease: 'back.out(2.5)' })
          .to(r.scale, { x: 1, y: 1, duration: 0.5, ease: 'sine.inOut' });
        const hl = this.patch(p, glow('rgba(255,255,255,1)'), W * 0.022, W * 0.016, n.clone().add(new THREE.Vector3(-W * 0.01, W * 0.011, 0.01)));
        this.flash(hl, 0.95, 0.15, 1.9, 1, 0.12);
        this.sound.fwip();
        break;
      }
      case 'mouth': {
        // his droll little mouth drawn up like a bow: a line of gold light draws the smile, corner to corner
        const a = at('mouth', 0), b = at('mouth', 1);
        if (!a || !b) break;
        const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -W * 0.022, 0)); // a smile dips in the middle
        const n = 16;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const pt = a.clone().multiplyScalar((1 - t) ** 2).add(mid.clone().multiplyScalar(2 * t * (1 - t))).add(b.clone().multiplyScalar(t * t));
          pt.z = 0.045;
          // gold ink (painted, so it stays gold on the white of his whiskers) with a little light around it
          const d = this.patch(p, glow('rgba(236,170,40,1)'), W * 0.018, W * 0.018, pt, false);
          this.flash(d, 0.95, 0.1, 0.8, 0.6, k * 0.035);
          const l = this.patch(p, glow('rgba(255,206,110,1)'), W * 0.04, W * 0.04, pt.clone().setZ(0.04));
          this.flash(l, 0.45, 0.12, 0.6, 0.6, k * 0.035);
        }
        for (const end of [a, b]) {
          const s = this.patch(p, STAR, W * 0.045, W * 0.045, end.clone().setZ(0.05), true, 1);
          s.scale.setScalar(0.01);
          gsap.timeline({ delay: end === a ? 0 : n * 0.035, onComplete: () => this.drop(s) })
            .to(s.scale, { x: 1, y: 1, duration: 0.2, ease: 'back.out(3)' })
            .to(s.scale, { x: 0.01, y: 0.01, duration: 0.35 }, 0.4);
        }
        break;
      }
      case 'beard': {
        // the beard on his chin as white as the snow: it brightens, and a few flakes drift down over it
        const b = at('beard', 0, 0.03);
        if (!b) break;
        this.flash(this.patch(p, glow('rgba(255,255,255,1)'), W * 0.36, W * 0.36, b), 0.32, 0.6, 1.6, 1.2);
        for (let k = 0; k < 22; k++) {
          const f = this.patch(p, SNOW, 1, 1, b.clone().add(new THREE.Vector3((Math.random() - 0.5) * W * 0.32, W * (0.1 + Math.random() * 0.08), 0.06)), false);
          f.scale.setScalar(W * (0.012 + Math.random() * 0.014));
          const fall = W * (0.2 + Math.random() * 0.12), dur = 2 + Math.random() * 1.2, d = Math.random() * 1.2;
          gsap.to(f.position, { y: f.position.y - fall, duration: dur, delay: d, ease: 'none' });
          gsap.to(f.position, { x: f.position.x + (Math.random() - 0.5) * W * 0.05, duration: dur / 2, delay: d, ease: 'sine.inOut', yoyo: true, repeat: 1 });
          this.flash(f, 0.95, 0.4, dur - 0.9, 0.5, d);
        }
        break;
      }
      case 'smoke': this.wreath(p, W); break;
      case 'glow': {
        // a broad face: a warm firelit glow comes up behind it
        const f = at('face', 0, 0.02);
        if (f) this.flash(this.patch(p, glow('rgba(255,196,120,1)'), W * 0.55, W * 0.5, f), 0.45, 0.6, 1.2, 1.4);
        break;
      }
      case 'jelly': {
        // the little round belly that shook when he laughed, like a bowl full of jelly
        for (const a of p.acts) {
          gsap.killTweensOf(a.scale);
          const tl = gsap.timeline();
          [[1.07, 0.93], [0.95, 1.05], [1.045, 0.96], [0.97, 1.03], [1.02, 0.985], [1, 1]].forEach(([x, y], k) =>
            tl.to(a.scale, { x, y, duration: k === 0 ? 0.09 : 0.13, ease: 'sine.inOut' }));
        }
        const b = at('belly', 0, 0.05);
        if (b) this.sparkLocal(p, b, 8, W);
        this.sound.fwip();
        break;
      }
      case 'plump': {
        // chubby and plump: a squash, a little hop and a squashy landing
        for (const a of p.acts) {
          gsap.killTweensOf(a.scale); gsap.killTweensOf(a.position);
          gsap.timeline()
            .to(a.scale, { x: 1.08, y: 0.9, duration: 0.12, ease: 'power2.out' })
            .to(a.scale, { x: 0.95, y: 1.07, duration: 0.18, ease: 'power2.out' })
            .to(a.position, { y: 0.28, duration: 0.24, ease: 'power2.out' }, '<')
            .to(a.position, { y: 0, duration: 0.22, ease: 'power2.in' })
            .to(a.scale, { x: 1.07, y: 0.92, duration: 0.08 })
            .to(a.scale, { x: 1, y: 1, duration: 0.7, ease: 'elastic.out(1.1,0.35)' });
        }
        gsap.delayedCall(0.66, () => this.sound.thump());
        break;
      }
      case 'elf': {
        // a right jolly old elf: a burst of little stars around him
        const h = at('head', 0, 0.06);
        if (h) { this.sparkLocal(p, h, 14, W * 1.6); gsap.delayedCall(0.25, () => this.sparkLocal(p, h, 10, W * 2.2)); }
        this.sound.bells(3);
        break;
      }
    }
  }

  /** little stars bursting from a point on a card, flying outward in its plane */
  private sparkLocal(p: Piece, at: THREE.Vector3, n: number, spread: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const s = this.patch(p, STAR, spread * 0.03, spread * 0.03, at.clone(), true, 1);
      const r = spread * (0.12 + Math.random() * 0.1);
      gsap.to(s.position, { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * 0.8 + spread * 0.03, duration: 0.9, ease: 'power2.out' });
      gsap.to(s.rotation, { z: 2, duration: 0.9 });
      gsap.to(s.material, { opacity: 0, duration: 0.5, delay: 0.45, onComplete: () => this.drop(s) });
    }
  }

  /**
   * And the smoke it encircled his head like a wreath: puffs curl up out of the pipe's bowl and join a
   * ring that turns around his head, passing behind it (the card hides them) and in front of it, then
   * the ring loosens, rises and melts away.
   */
  private wreath(p: Piece, W: number) {
    const pivot = p.idles[0].children.find((ch) => ch.userData.pipe);
    const head = p.pop.marks?.wreath?.[0] ?? p.pop.marks?.head?.[0];
    if (!head) return;
    const c = pointOn(p, head[0], head[1], 0);
    const from = pivot ? pivot.position.clone().add((pivot.userData.bowl as THREE.Vector3 | undefined) ?? new THREE.Vector3()) : c.clone();
    // seen from a little above, the ring's front dips (over the brim) and its back rises (above the crown)
    const rx = W * 0.25, ry = W * 0.07, rz = W * 0.16, cy = c.y;
    const N = 30, stagger = 0.075, travel = 0.8, spin = 1.15; // radians a second
    const tex = glow('rgba(238,234,228,1)');
    const puffs = Array.from({ length: N }, (_, i) => {
      const m = this.patch(p, tex, 1, 1, from.clone(), false);
      m.renderOrder = 3;
      return { m, born: i * stagger, size: W * (0.04 + Math.random() * 0.03), wob: Math.random() * 6 };
    });
    const enter = -0.5; // where the stream meets the ring: front right, by the pipe
    const ringAt = (th: number, grow: number) => new THREE.Vector3(
      c.x + Math.cos(th) * rx * grow, cy - Math.sin(th) * ry * grow + (grow - 1) * W * 0.25, 0.02 + Math.sin(th) * rz * grow);
    let t = 0;
    const life = N * stagger + travel + 3.4, fadeAt = life - 1.6;
    const stop = this.world.onTick((dt) => {
      t += dt;
      const grow = t > fadeAt ? 1 + (t - fadeAt) * 0.12 : 1;
      for (const q of puffs) {
        const u = t - q.born;
        const mat = q.m.material as THREE.MeshBasicMaterial;
        if (u < 0) { mat.opacity = 0; continue; }
        // a puff's place on the ring keeps its spacing in the stream: the ring fills like a snake
        const th = enter - q.born * spin * 1.0 + Math.max(0, u - travel) * spin;
        const onRing = ringAt(th, grow);
        if (u < travel) {
          const k = u / travel, e = k * k * (3 - 2 * k);
          const lift = new THREE.Vector3(0, Math.sin(k * Math.PI) * W * 0.06, 0);
          q.m.position.copy(from).lerp(ringAt(enter - q.born * spin, 1), e).add(lift);
        } else q.m.position.copy(onRing);
        q.m.position.y += Math.sin(t * 2 + q.wob) * W * 0.006;
        const s = q.size * (0.5 + Math.min(1, u / travel) * 0.7) * grow;
        q.m.scale.set(s * 1.25, s, 1);
        const fade = t > fadeAt ? Math.max(0, 1 - (t - fadeAt) / 1.6) : 1;
        mat.opacity = Math.min(1, u * 3) * 0.5 * fade;
      }
      if (t >= life) end();
    });
    const end = () => { stop(); puffs.forEach((q) => this.drop(q.m)); this.fxStop = this.fxStop.filter((f) => f !== end); };
    this.fxStop.push(end);
  }

  private act(name: string, instant: boolean, undo: boolean) {
    const done = <T extends gsap.core.Animation>(a: T) => { if (instant) a.progress(1); return a; };
    const [kind, id] = name.split(':');
    if (kind === 'tag') {
      // a reindeer's name is called: its tag springs up and glows gold, and the camera looks at it
      const holder = this.set.tags[Number(id)];
      if (!holder || undo || instant || this.reduced()) return;
      const tag = holder.children[1] as THREE.Mesh | undefined;
      // it comes forward as it grows, so it passes in front of its neighbours instead of through them
      const rest = (holder.userData.rest ??= { y: holder.position.y, z: holder.position.z }) as { y: number; z: number };
      gsap.killTweensOf(holder.scale); gsap.killTweensOf(holder.position);
      holder.position.set(holder.position.x, rest.y, rest.z);
      holder.renderOrder = 3;
      holder.children.forEach((ch) => { ch.renderOrder = 3; });
      gsap.timeline()
        .to(holder.scale, { x: 1.55, y: 1.55, z: 1.55, duration: 0.26, ease: 'back.out(2)' }, 0)
        .to(holder.position, { y: rest.y + 0.1, z: rest.z + 0.3, duration: 0.26, ease: 'power2.out' }, 0)
        .to(holder.scale, { x: 1, y: 1, z: 1, duration: 0.42, ease: 'power2.inOut' }, 0.62)
        .to(holder.position, { y: rest.y, z: rest.z, duration: 0.42, ease: 'power2.inOut' }, 0.62)
        .add(() => { holder.renderOrder = 0; holder.children.forEach((ch) => { ch.renderOrder = 0; }); });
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
    if (kind === 'face') {
      this.face(id, instant, undo);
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
    if (name === 'leaves') {
      // "As dry leaves that before the wild hurricane fly": a gust of paper leaves tumbles down across the
      // spread, blown to the right; the ones that reach the house are tossed back up to the sky
      if (undo || instant || this.reduced()) return;
      this.leaves();
      return;
    }
    if (kind === 'look') {
      // the camera leans in on a pop-up for a moment (the moon on "The moon on the breast..."), then goes
      // back to what the step frames
      if (undo || instant || this.reduced()) return;
      gsap.delayedCall(0.05, () => {
        const at = this.focusPoint(id);
        if (at) window.dispatchEvent(new CustomEvent('book:look', { detail: { x: at.x, y: at.y, z: at.z, last: true, hold: 2.8, k: 1.05, top: 3.6, glide: 1.3 } }));
      });
      return;
    }
    if (kind === 'settle') {
      // "settled our brains for a long winter's nap": the card lies back slowly, like heads into pillows
      const p = this.set.pieces.get(id);
      if (!p) return;
      for (const a of p.acts) gsap.killTweensOf(a.rotation);
      const to = undo ? 0 : -0.55;
      if (instant || this.reduced()) { p.acts.forEach((a) => { a.rotation.x = to; }); return; }
      for (const a of p.acts) gsap.to(a.rotation, { x: to, duration: undo ? 0.5 : 1.8, ease: 'power2.inOut' });
      if (!undo) gsap.delayedCall(1.2, () => this.sound.fwip());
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
          if (this.finale) { this.finaleTween?.kill(); this.world.clearPage(this.set.index); this.finale = false; }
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
        // "giving a nod, up the chimney he rose": a crouch and a little hop, he steps back into the flue
        // (smaller, in its middle, his hat just under the top), then shoots up it and is cut off at the
        // chimney's top by a clipping plane, with a puff of soot thrown out after him
        const p = this.p('santa');
        for (const a of p.acts) { gsap.killTweensOf(a.position); gsap.killTweensOf(a.scale); }
        gsap.killTweensOf(this.chimney);
        if (undo) {
          this.chimney.set(OFF, 1e4);
          for (const a of p.acts) {
            gsap.to(a.position, { x: 0, y: 0, duration: 0.45, ease: 'power2.out' });
            gsap.to(a.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'power2.out' });
          }
          this.fade(p, 1, 0.3);
          break;
        }
        const f = this.flue(p);
        const cut = () => this.chimney.setFromNormalAndCoplanarPoint(f.normal, f.at);
        if (instant || this.reduced()) {
          for (const a of p.acts) { a.position.set(f.dx, f.rise, 0); a.scale.setScalar(f.s); }
          cut();
          this.fade(p, 0);
          break;
        }
        this.chimney.set(OFF, 1e4);
        const tl = gsap.timeline();
        for (const a of p.acts) {
          tl.to(a.scale, { x: 1.06, y: 0.9, duration: 0.14, ease: 'power2.out' }, 0)
            .to(a.position, { y: 0.24, duration: 0.2, ease: 'power2.out' }, 0.14)
            .to(a.scale, { x: 0.96, y: 1.05, duration: 0.2, ease: 'power2.out' }, 0.14)
            .to(a.position, { x: f.dx, y: 0, duration: 0.36, ease: 'power2.inOut' }, 0.34)
            .to(a.scale, { x: f.s, y: f.s, z: f.s, duration: 0.36, ease: 'power2.inOut' }, 0.34)
            .to(a.position, { y: f.rise, duration: 0.55, ease: 'power2.in' }, 0.78);
        }
        tl.add(cut, 0.72);
        tl.add(() => { this.puff(f.at, 26, 1.6); this.sound.fwip(); }, 1.12);
        tl.add(() => this.fade(p, 0), 1.36);
        this.sound.fwip();
        break;
      }
      case 'sleigh-lift': {
        // "away they all flew like the down of a thistle": the sleigh rises off its dowel and hangs in
        // the air, shedding a drift of thistle-down
        const p = this.p('sleigh');
        for (const a of p.acts) gsap.killTweensOf(a.position);
        if (undo) { for (const a of p.acts) gsap.to(a.position, { y: 0, duration: 0.6, ease: 'power2.inOut' }); break; }
        if (instant || this.reduced()) { for (const a of p.acts) a.position.y = 0.55; break; }
        for (const a of p.acts) gsap.to(a.position, { y: 0.55, duration: 1.5, ease: 'sine.inOut' });
        this.thistle(p, 2.2);
        this.sound.bells(2);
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
