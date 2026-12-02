import * as THREE from 'three';
import type { World } from './world';

/**
 * The room around the book: a walnut table in a warm pool of candlelight, two paper Christmas trees
 * out of focus behind it with fairy lights glowing, a candle and a few baubles on the table.
 *
 * It is a component of its own. It only adds things to the scene (below and around the book) and a
 * vignette over the page; it never touches the book, its pop-ups or their animation. Take it out
 * (or open the page with ?room=0) and the book sits on the plain green table as before.
 */
export class Backdrop {
  private group = new THREE.Group();
  private stops: (() => void)[] = [];
  private overlay: HTMLElement;

  constructor(private world: World, host: HTMLElement) {
    this.group.name = 'backdrop';
    world.scene.add(this.group);
    this.table();
    this.candle(new THREE.Vector3(8.3, TABLE, -7.2));
    this.baubles();
    void this.trees();
    // a soft vignette and a whisper of grain over everything (pointer-transparent, under the HUD)
    this.overlay = document.createElement('div');
    this.overlay.className = 'room-vignette';
    this.overlay.setAttribute('aria-hidden', 'true');
    host.insertBefore(this.overlay, host.querySelector('.endui'));
    document.documentElement.classList.add('has-room');
    world.request();
  }

  dispose() {
    this.stops.forEach((f) => f());
    this.world.scene.remove(this.group);
    this.overlay.remove();
    document.documentElement.classList.remove('has-room');
  }

  // ---------------------------------------------------------------- the table

  private table() {
    const tex = new THREE.CanvasTexture(walnut());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    const size = { w: 90, d: 70 };
    tex.repeat.set(size.w / 16, size.d / 16);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(size.w, size.d), new THREE.MeshLambertMaterial({ map: tex, color: '#a58c78' }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, TABLE, -10);
    this.group.add(top);

    // the warm pool of light the book lies in, and the room falling away into shadow beyond it
    const pool = flatGlow(30, 22, 'rgba(255,190,110,.22)', 'rgba(255,170,90,0)', THREE.AdditiveBlending);
    pool.position.set(1.5, TABLE + 0.002, -1.2);
    this.group.add(pool);
    // clear around the book, darkening to candle-shadow by ~26 units out, and dark beyond (no visible edge)
    const span = 200;
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d')!;
    const px = (u: number) => (u / span) * 1024;
    const grd = g.createRadialGradient(512, 512, px(8), 512, 512, px(30));
    grd.addColorStop(0, 'rgba(10,6,3,0)'); grd.addColorStop(0.55, 'rgba(10,6,3,.55)'); grd.addColorStop(1, 'rgba(10,6,3,.93)');
    g.fillStyle = 'rgba(10,6,3,.93)'; g.fillRect(0, 0, 1024, 1024);
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000'; g.beginPath(); g.arc(512, 512, px(30), 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = grd; g.beginPath(); g.arc(512, 512, px(30), 0, Math.PI * 2); g.fill();
    const dt = new THREE.CanvasTexture(c);
    dt.colorSpace = THREE.SRGBColorSpace;
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshBasicMaterial({ map: dt, transparent: true, depthWrite: false }));
    dark.rotation.x = -Math.PI / 2;
    dark.position.set(2, TABLE + 0.003, -3);
    this.group.add(dark);
  }

  // ---------------------------------------------------------------- the candle

  private candle(at: THREE.Vector3) {
    const g = new THREE.Group();
    g.position.copy(at);
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 1.7, 24), new THREE.MeshLambertMaterial({ color: '#efe3c6', emissive: '#3a2410', emissiveIntensity: 0.25 }));
    wax.position.y = 0.85;
    wax.castShadow = true;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.08, 32), new THREE.MeshLambertMaterial({ color: '#b48a3e' }));
    dish.position.y = 0.04;
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 6), new THREE.MeshBasicMaterial({ color: '#2a1a10' }));
    wick.position.y = 1.77;
    g.add(dish, wax, wick);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    flame.scale.set(0.34, 0.62, 1);
    flame.position.y = 2.06;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,190,110,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    halo.scale.set(2.6, 2.6, 1);
    halo.position.y = 2.0;
    g.add(halo, flame);
    // the candle lights the table and the edge of the book, very gently
    const light = new THREE.PointLight('#ffb36b', 2.2, 16, 1.4);
    light.position.y = 2.1;
    g.add(light);
    this.group.add(g);
    this.stops.push(this.world.onTick((_, t) => {
      const f = 0.86 + 0.08 * Math.sin(t * 11.3) * Math.sin(t * 6.7) + 0.05 * Math.sin(t * 23.1);
      light.intensity = 2.2 * f;
      flame.scale.set(0.32 + 0.03 * Math.sin(t * 9.1), 0.6 * (0.94 + 0.08 * f), 1);
      flame.position.x = 0.012 * Math.sin(t * 5.3);
      (halo.material as THREE.SpriteMaterial).opacity = 0.42 + 0.14 * f;
    }));
  }

  // ---------------------------------------------------------------- baubles on the table

  private baubles() {
    const list: [number, number, string, number][] = [
      [-8.2, 2.9, '#a51e2a', 0.42], [-7.2, 3.9, '#c9952f', 0.3], [8.6, 3.4, '#1f5a3a', 0.36], [9.4, 2.4, '#a51e2a', 0.26],
    ];
    for (const [x, z, color, r] of list) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.12 }));
      m.position.set(x, TABLE + r, z);
      m.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.25, r * 0.28, 12), new THREE.MeshLambertMaterial({ color: '#c9a65a' }));
      cap.position.set(0, r * 0.98, 0);
      m.add(cap);
      // a small highlight, as on glass
      const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,240,215,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.45 }));
      shine.scale.setScalar(r * 0.7);
      shine.position.set(-r * 0.35, r * 0.4, r * 0.75);
      m.add(shine);
      this.group.add(m);
    }
  }

  // ---------------------------------------------------------------- the trees behind, out of focus

  private async trees() {
    const place = async (src: string, x: number, z: number, h: number, tint: string) => {
      const img = await load(src).catch(() => null);
      if (!img) return null;
      // painted soft, as a camera focused on the book would see it
      const c = document.createElement('canvas');
      const k = 512 / Math.max(img.width, img.height);
      const pad = 40;
      c.width = Math.round(img.width * k) + pad * 2; c.height = Math.round(img.height * k) + pad * 2;
      const g = c.getContext('2d')!;
      g.filter = 'blur(9px) brightness(0.62) saturate(0.95)';
      g.drawImage(img, pad, pad, c.width - pad * 2, c.height - pad * 2);
      g.filter = 'none';
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const w = (h * c.width) / c.height;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      m.position.set(x, TABLE + h / 2 - h * (pad / c.height), z);
      m.renderOrder = -2;
      this.group.add(m);
      return { m, w, h };
    };
    const a = await place('scenes/s2/s2-tree.webp', -2.5, -19, 12, 'rgba(40,20,10,.3)');
    const b = await place('scenes/s6/s6-tree.webp', 11.5, -17, 11, 'rgba(40,20,10,.26)');
    // fairy lights: soft discs of warm light scattered over the trees, slowly breathing
    const tex = bokehTex();
    const colors = ['#ffd38a', '#ffe6b8', '#ffb46a', '#ff8a6a', '#fff1d6', '#ffcf7a'];
    const lights: { s: THREE.Sprite; ph: number; base: number }[] = [];
    let seed = 11;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (const t of [a, b]) {
      if (!t) continue;
      for (let i = 0; i < 26; i++) {
        // inside the tree's cone, more toward the wide bottom
        const v = Math.sqrt(rnd());
        const y = (0.12 + 0.78 * (1 - v)) * t.h;
        const half = (t.w * 0.42) * (1 - y / t.h);
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, color: colors[i % colors.length], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5,
        }));
        const size = 0.45 + rnd() * 0.55;
        s.scale.set(size, size, 1);
        s.position.set(t.m.position.x + (rnd() * 2 - 1) * half, TABLE + y, t.m.position.z + 0.1);
        s.renderOrder = -1;
        this.group.add(s);
        lights.push({ s, ph: rnd() * Math.PI * 2, base: 0.35 + rnd() * 0.35 });
      }
    }
    this.stops.push(this.world.onTick((_, t) => {
      for (const l of lights) (l.s.material as THREE.SpriteMaterial).opacity = l.base * (0.7 + 0.3 * Math.sin(t * 1.3 + l.ph));
    }));
    this.world.request();
  }
}

/** the table's surface, just under the book's boards (and under the book's contact shadow at -0.47) */
const TABLE = -0.476;

// ---------------------------------------------------------------- painted textures

function load(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

/** a tile of walnut boards with long grain (repeats seamlessly across the table) */
function walnut() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  let seed = 3;
  const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const tones = ['#5b3a24', '#64412a', '#553521', '#6a4630'];
  const rows = 2, ph = c.height / rows;
  for (let j = 0; j < rows; j++) {
    const y0 = j * ph;
    g.fillStyle = tones[j % tones.length];
    g.fillRect(0, y0, c.width, ph);
    // long grain lines, wavering gently along the board
    for (let k = 0; k < 120; k++) {
      const yy = y0 + r() * ph, amp = 2 + r() * 7, f = 0.004 + r() * 0.01, phs = r() * 6;
      g.strokeStyle = r() > 0.5 ? `rgba(30,16,8,${0.08 + r() * 0.12})` : `rgba(140,95,60,${0.05 + r() * 0.08})`;
      g.lineWidth = 0.6 + r() * 1.8;
      g.beginPath();
      for (let x = 0; x <= c.width; x += 16) {
        const y = yy + Math.sin(x * f + phs) * amp + Math.sin(x * f * 3.1 + phs) * amp * 0.25;
        if (x) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
    // a soft sheen across each board, darker toward its edges
    const sh = g.createLinearGradient(0, y0, 0, y0 + ph);
    sh.addColorStop(0, 'rgba(0,0,0,.16)'); sh.addColorStop(0.2, 'rgba(255,220,180,.05)');
    sh.addColorStop(0.65, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.16)');
    g.fillStyle = sh; g.fillRect(0, y0, c.width, ph);
    // the seam
    g.fillStyle = 'rgba(15,8,4,.45)'; g.fillRect(0, y0, c.width, 1.5);
  }
  // fine pores
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(20,10,5,.18)' : 'rgba(170,120,80,.08)';
    g.fillRect(r() * c.width, r() * c.height, 1 + r() * 3, 1);
  }
  return c;
}

/** a flat radial wash laid on the table (light or shadow) */
function flatGlow(w: number, d: number, inner: string, outer: string, blending: THREE.Blending, start = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(256, 256, 256 * start, 256, 256, 256);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
  if (start > 0) { g.fillStyle = inner; g.beginPath(); g.arc(256, 256, 256 * start, 0, Math.PI * 2); g.fill(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function glowTex(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, color); grd.addColorStop(0.25, color.replace(/[\d.]+\)$/, '.45)')); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** an out-of-focus light: a soft disc with a slightly brighter rim, like a lens sees it */
function bokehTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 60);
  grd.addColorStop(0, 'rgba(255,255,255,.55)'); grd.addColorStop(0.78, 'rgba(255,255,255,.62)');
  grd.addColorStop(0.9, 'rgba(255,255,255,.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function flameTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 84, 2, 32, 74, 50);
  grd.addColorStop(0, 'rgba(255,250,220,1)'); grd.addColorStop(0.35, 'rgba(255,200,90,.95)');
  grd.addColorStop(0.7, 'rgba(255,120,30,.45)'); grd.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(32, 6); g.bezierCurveTo(52, 50, 54, 92, 32, 118); g.bezierCurveTo(10, 92, 12, 50, 32, 6); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
