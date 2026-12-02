import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
    void this.objects();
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
    map.repeat.set(1 / 15, 1 / 8.4); // the top's uvs are in book units: one photograph per 15 x 8.4
    map.needsUpdate = true;
    // a solid walnut table with rounded corners and a thick edge, its top just under the book
    const T = { x0: -17, x1: 19, z0: -12, z1: 7.6, r: 1.1, depth: 1.1 };
    const shape = new THREE.Shape();
    const { x0, x1, z0, z1, r } = T;
    // drawn in x / -z so that, rotated flat, the shape lies the right way round
    shape.moveTo(x0 + r, -z1);
    shape.lineTo(x1 - r, -z1); shape.quadraticCurveTo(x1, -z1, x1, -z1 + r);
    shape.lineTo(x1, -z0 - r); shape.quadraticCurveTo(x1, -z0, x1 - r, -z0);
    shape.lineTo(x0 + r, -z0); shape.quadraticCurveTo(x0, -z0, x0, -z0 - r);
    shape.lineTo(x0, -z1 + r); shape.quadraticCurveTo(x0, -z1, x0 + r, -z1);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: T.depth, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 4, curveSegments: 16 });
    geo.rotateX(-Math.PI / 2); // extrusion now runs up the y axis
    geo.translate(0, TABLE - T.depth - 0.12, 0);
    const top = new THREE.Mesh(geo, [
      new THREE.MeshLambertMaterial({ map, color: '#e2c7b0' }), // the top and bottom faces
      new THREE.MeshLambertMaterial({ color: '#3a2416' }),       // the edge all round
    ]);
    top.receiveShadow = false; // the book's own contact shadow lies on it already
    this.group.add(top);
    // the warm pool of light the book lies in
    const pool = flatGlow(30, 22, 'rgba(255,190,110,.22)', 'rgba(255,170,90,0)', THREE.AdditiveBlending);
    pool.position.set(1.5, TABLE + 0.002, -1.2);
    pool.renderOrder = -2;
    this.group.add(pool);
    this.world.request();
  }

  // ---------------------------------------------------------------- things on the table (3D models)

  /** load a model, scaled so it stands `height` tall with its base on the table */
  private async model(url: string, height: number, env: THREE.Texture, look: { env?: number; tint?: number; lie?: number } = {}) {
    // models are kept as JSON wrapping the binary glTF (the hosts we publish to serve .json, not .glb)
    const res = await fetch(url);
    if (!res.ok) throw new Error(`could not load ${url}`);
    const { glb } = (await res.json()) as { glb: string };
    const bytes = Uint8Array.from(atob(glb), (ch) => ch.charCodeAt(0));
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const k = height / Math.max(1e-6, size.y);
    root.scale.setScalar(k);
    root.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (!('envMap' in mat)) continue;
        mat.envMap = env; mat.envMapIntensity = look.env ?? 0.55;
        if (look.tint !== undefined) mat.color.multiplyScalar(look.tint);
        mat.needsUpdate = true;
      }
    });
    const holder = new THREE.Group();
    // laid on its side (a bauble rests on the table with its loop lying beside it)
    const tilt = new THREE.Group();
    tilt.add(root);
    tilt.rotation.z = look.lie ?? 0;
    holder.add(tilt);
    if (look.lie) {
      holder.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(tilt);
      tilt.position.y -= b.min.y;
    }
    return { holder, size: new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3()) };
  }

  private async objects() {
    // soft studio reflections, for the glass and enamel of these objects only (the book is unaffected)
    const pmrem = new THREE.PMREMGenerator(this.world.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    const place = async (url: string, h: number, x: number, z: number, turn = 0, look: { env?: number; tint?: number; lie?: number } = {}) => {
      const m = await this.model(url, h, env, look).catch((e) => { console.warn(e); return null; });
      if (!m) return null;
      m.holder.position.set(x, TABLE, z);
      m.holder.rotation.y = turn;
      // a soft shadow where it rests on the wood
      const sh = flatGlow(m.size.x * 1.5 + 0.4, m.size.z * 1.5 + 0.4, 'rgba(8,4,2,.55)', 'rgba(8,4,2,0)', THREE.NormalBlending);
      sh.position.set(x + 0.12, TABLE + 0.004, z + 0.18);
      sh.renderOrder = -1;
      this.group.add(sh, m.holder);
      this.world.request();
      return m;
    };
    const candle = await place('room/models/candle.glb.json', 2.5, 7.6, -7.6, -0.5);
    if (candle) this.flame(candle.holder, candle.size.y);
    // (an ornament's height includes its hanging loop, about half again the ball)
    await place('room/models/ornament.glb.json', 2.3, -9.0, 2.8, 0.5, { lie: 1.45 });
    await place('room/models/ornament.glb.json', 1.7, -7.0, 4.6, 2.3, { lie: 1.5 });
    await place('room/models/pinecones.glb.json', 1.15, -10.6, -2.2, 0.4, { env: 0.2, tint: 0.62 });
  }

  /** a living flame on the candle, and the warm light it throws on the table and the book's edge */
  private flame(holder: THREE.Object3D, top: number) {
    // the wick stands a little off centre in this candle holder model: found from the model's top
    holder.updateMatrixWorld(true);
    let tip = new THREE.Vector3(0, top, 0);
    let best = -Infinity;
    const box = new THREE.Box3();
    holder.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      box.setFromObject(m);
      if (box.max.y > best) {
        best = box.max.y;
        tip = holder.worldToLocal(new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2));
      }
    });
    const g = new THREE.Group();
    g.position.copy(tip);
    holder.add(g);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    flame.scale.set(0.3, 0.55, 1);
    flame.position.y = 0.24;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,190,110,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
    halo.scale.set(2.4, 2.4, 1);
    halo.position.y = 0.2;
    g.add(halo, flame);
    const light = new THREE.PointLight('#ffb36b', 2.4, 16, 1.4);
    light.position.y = 0.3;
    g.add(light);
    this.stops.push(this.world.onTick((_, t) => {
      const f = 0.86 + 0.08 * Math.sin(t * 11.3) * Math.sin(t * 6.7) + 0.05 * Math.sin(t * 23.1);
      light.intensity = 2.4 * f;
      flame.scale.set(0.28 + 0.03 * Math.sin(t * 9.1), 0.54 * (0.94 + 0.08 * f), 1);
      flame.position.x = 0.012 * Math.sin(t * 5.3);
      (halo.material as THREE.SpriteMaterial).opacity = 0.38 + 0.14 * f;
    }));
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
