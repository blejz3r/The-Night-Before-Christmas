import * as THREE from 'three';
import type { World } from './world';

/**
 * The room around the book: a walnut table in a warm pool of candlelight, holly and pine laid on it,
 * a candle, and beyond the table a cosy room out of focus (a fireplace and a Christmas tree in gold
 * bokeh). Photographs from Magnific stock: "Walnut wood textured background design", "Christmas
 * background golden bokeh … fireplace … scandinavian room", "Festive Christmas Decoration Holly
 * Pine and Berries" (public/room/).
 *
 * It is a component of its own. It only adds things around and under the book (in the 3D scene and
 * one layer behind it) and a vignette over the page; it never touches the book, its pop-ups or their
 * animation. Take it out (or open the page with ?room=0) and the book sits on the plain green table.
 */
export class Backdrop {
  private group = new THREE.Group();
  private stops: (() => void)[] = [];
  private layers: HTMLElement[] = [];

  constructor(private world: World, host: HTMLElement) {
    this.group.name = 'backdrop';
    world.scene.add(this.group);
    // the room far behind: a photograph seen past the end of the table, softly out of focus
    const back = document.createElement('div');
    back.className = 'room-back';
    back.setAttribute('aria-hidden', 'true');
    back.style.backgroundImage = "url('room/room-bokeh.webp')";
    host.insertBefore(back, host.querySelector('#world'));
    // a soft vignette and a whisper of grain over everything (pointer-transparent, under the HUD)
    const vignette = document.createElement('div');
    vignette.className = 'room-vignette';
    vignette.setAttribute('aria-hidden', 'true');
    host.insertBefore(vignette, host.querySelector('.endui'));
    this.layers.push(back, vignette);
    document.documentElement.classList.add('has-room');
    void this.table();
    this.candle(new THREE.Vector3(8.3, TABLE, -7.2));
    void this.sprigs();
    world.request();
  }

  dispose() {
    this.stops.forEach((f) => f());
    this.world.scene.remove(this.group);
    this.layers.forEach((l) => l.remove());
    document.documentElement.classList.remove('has-room');
  }

  // ---------------------------------------------------------------- the table

  private async table() {
    const img = await load('room/walnut.webp').catch(() => null);
    if (!img) return;
    const map = new THREE.Texture(img);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping; // the photograph tiles without a seam
    map.anisotropy = 8;
    const W = 120, D = 64, Z = -8; // the table runs from z = 24 (front) to z = -40 (far end)
    map.repeat.set(W / 26, D / 14.6);
    map.needsUpdate = true;
    // the far end of the table fades away into the room beyond, with no edge
    const a = document.createElement('canvas');
    a.width = 4; a.height = 512;
    const ag = a.getContext('2d')!;
    const zAt = (z: number) => (1 - (z - (Z - D / 2)) / D) * a.height; // canvas y for a table z
    const grd = ag.createLinearGradient(0, zAt(-11), 0, zAt(-24));
    grd.addColorStop(0, '#fff'); grd.addColorStop(1, '#000');
    ag.fillStyle = '#fff'; ag.fillRect(0, 0, 4, 512);
    ag.fillStyle = grd; ag.fillRect(0, 0, 4, zAt(-11));
    ag.fillStyle = '#000'; ag.fillRect(0, 0, 4, zAt(-24));
    const alpha = new THREE.CanvasTexture(a);
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(W, D),
      new THREE.MeshLambertMaterial({ map, alphaMap: alpha, transparent: true, depthWrite: false, color: '#8f7766' }),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, TABLE, Z);
    top.renderOrder = -3;
    this.group.add(top);
    // the warm pool of light the book lies in
    const pool = flatGlow(32, 24, 'rgba(255,186,105,.26)', 'rgba(255,170,90,0)', THREE.AdditiveBlending);
    pool.position.set(1.5, TABLE + 0.002, -1.2);
    pool.renderOrder = -2;
    this.group.add(pool);
    this.world.request();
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

  // ---------------------------------------------------------------- holly and pine laid on the table

  private async sprigs() {
    const img = await load('room/sprig.webp').catch(() => null);
    if (!img) return;
    const map = new THREE.Texture(img);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;
    const lay = (x: number, z: number, size: number, turn: number, flip = false) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, color: '#d8cfc4' }));
      m.rotation.set(-Math.PI / 2, 0, turn);
      if (flip) m.scale.x = -1;
      m.position.set(x, TABLE + 0.01, z);
      // a soft shadow under it, so it lies on the wood rather than floating over it
      const sh = flatGlow(size * 0.9, size * 0.9, 'rgba(8,4,2,.45)', 'rgba(8,4,2,0)', THREE.NormalBlending);
      sh.position.set(x + 0.15, TABLE + 0.004, z + 0.2);
      sh.renderOrder = -1;
      this.group.add(sh, m);
    };
    lay(-9.2, 3.1, 4.6, 0.5);
    lay(11.2, -3.6, 4.2, -2.3, true);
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
