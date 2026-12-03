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
  /** the candle, ornaments and pine cones: put away on phones, where they'd crowd the book */
  private props = new THREE.Group();
  private propsHidden = false;
  private propsAsked = false;
  /** the candle's flame and its halo, once the candle has arrived */
  private fire?: { flame: THREE.Sprite; halo: THREE.Sprite };

  constructor(private world: World, host: HTMLElement) {
    this.group.name = 'backdrop';
    world.scene.add(this.group);
    this.group.add(this.props);
    // a soft vignette and a whisper of grain over everything (pointer-transparent, under the HUD)
    const vignette = document.createElement('div');
    vignette.className = 'room-vignette';
    vignette.setAttribute('aria-hidden', 'true');
    host.insertBefore(vignette, host.querySelector('.endui'));
    document.documentElement.classList.add('has-room');
    this.candlelight();
    void this.table();
    world.request();
  }

  /**
   * Hide or show the things on the table (the candle's light stays, so the page is lit the same).
   * Their models are only fetched once they are going to be seen: a phone held upright never needs them.
   */
  hideProps(hide: boolean) {
    this.propsHidden = hide;
    if (!hide && !this.propsAsked) { this.propsAsked = true; void this.objects(); }
    this.props.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) o.visible = !hide;
    });
    this.world.request();
  }

  // ---------------------------------------------------------------- the table

  /** where the room photograph stands (tuned so its tabletop continues ours) */
  readonly back = { x: 1, y: 1.6, z: -17, w: 56, tilt: -0.3 };
  /** the room photograph is used only down to where its own tabletop begins (one table: ours) */
  private readonly ROOM_ONLY = 0.645;
  private backMesh?: THREE.Mesh;

  private async table() {
    const [wood, room] = await Promise.all([
      load('room/walnut.webp').catch(() => null),
      load('room/table-room.webp').catch(() => null),
    ]);
    // the room: a photograph of a wooden table running into a softly lit Christmas room, standing in
    // the scene behind our table and angled to the camera, so table and room move together as one place
    if (room) {
      const t = new THREE.Texture(room);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.repeat.set(1, this.ROOM_ONLY);
      t.offset.set(0, 1 - this.ROOM_ONLY);
      t.needsUpdate = true;
      const h = (this.back.w * room.height * this.ROOM_ONLY) / room.width;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(this.back.w, h), new THREE.MeshBasicMaterial({ map: t, color: '#c9b9a8', fog: false }));
      m.renderOrder = -5;
      this.backMesh = m;
      this.placeBack();
      this.group.add(m);
    }
    if (!wood) return;
    const map = new THREE.Texture(wood);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping; // the photograph tiles without a seam
    map.anisotropy = 8;
    map.repeat.set(1 / 15, 1 / 8.4);
    map.needsUpdate = true;
    // our tabletop: one walnut table; its far edge is softly out of focus against the room behind it
    const W = 80, D = 44, Z = -6; // from z = 16 (front) to z = -28 (back)
    const a = document.createElement('canvas');
    a.width = 256; a.height = 512;
    const ag = a.getContext('2d')!;
    // canvas y for a table z: the canvas top lands on the plane's far (back) edge once uploaded (flipY)
    const zAt = (z: number) => ((z - (Z - D / 2)) / D) * a.height;
    const fade = ag.createLinearGradient(0, zAt(-10.6), 0, zAt(-12));
    fade.addColorStop(0, '#fff'); fade.addColorStop(1, '#000');
    ag.fillStyle = '#000'; ag.fillRect(0, 0, 256, 512);
    ag.fillStyle = fade; ag.fillRect(0, zAt(-12), 256, zAt(-10.6) - zAt(-12));
    ag.fillStyle = '#fff'; ag.fillRect(0, zAt(-10.6), 256, 512 - zAt(-10.6));
    const alpha = new THREE.CanvasTexture(a);
    const geo = new THREE.PlaneGeometry(W, D);
    // world-scaled uvs so the wood keeps its size whatever the plane's size
    const uv = geo.attributes.uv as THREE.BufferAttribute, pos = geo.attributes.position as THREE.BufferAttribute;
    const uv2 = new Float32Array(uv.count * 2);
    for (let k = 0; k < uv.count; k++) { uv2[k * 2] = pos.getX(k); uv2[k * 2 + 1] = pos.getY(k); }
    geo.setAttribute('uv1', new THREE.BufferAttribute(uv2, 2));
    map.channel = 1;
    const top = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map, alphaMap: alpha, transparent: true, depthWrite: false, color: '#e2c7b0' }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, TABLE, Z);
    top.renderOrder = -3;
    this.group.add(top);
    // the warm pool of light the book lies in: kept well inside the wood (its far edge ends before the
    // table fades out), so it never paints a second, smooth "table" over the dark beyond the wood
    const pool = flatGlow(26, 13, 'rgba(255,190,110,.22)', 'rgba(255,170,90,0)', THREE.AdditiveBlending);
    pool.position.set(1.5, TABLE + 0.002, -0.4);
    pool.renderOrder = -2;
    this.group.add(pool);
    this.world.request();
  }

  /** stand the room photograph (also used to tune it) */
  private placeBack() {
    const m = this.backMesh;
    if (!m) return;
    m.position.set(this.back.x, this.back.y, this.back.z);
    m.rotation.set(this.back.tilt, 0, 0);
    const img = (m.material as THREE.MeshBasicMaterial).map!.image as HTMLImageElement;
    const h = (this.back.w * img.height * this.ROOM_ONLY) / img.width;
    m.scale.set(1, 1, 1);
    m.geometry.dispose();
    m.geometry = new THREE.PlaneGeometry(this.back.w, h);
    this.world.request();
  }

  // ---------------------------------------------------------------- things on the table (3D models)

  /** each model parsed once, however often it is placed (its meshes and pictures are shared) */
  private parsed = new Map<string, Promise<THREE.Group>>();

  private parse(url: string, env: THREE.Texture, look: Look) {
    let scene = this.parsed.get(url);
    if (!scene) {
      scene = (async () => {
        // models are kept as JSON wrapping the binary glTF (the hosts we publish to serve .json, not .glb)
        const res = await fetch(url);
        if (!res.ok) throw new Error(`could not load ${url}`);
        const { glb } = (await res.json()) as { glb: string };
        const bin = atob(glb);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
        gltf.scene.traverse((o) => {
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
        return gltf.scene;
      })();
      this.parsed.set(url, scene);
    }
    return scene;
  }

  /** a model, scaled so it stands `height` tall with its base on the table */
  private async model(url: string, height: number, env: THREE.Texture, look: Look = {}) {
    const root = (await this.parse(url, env, look)).clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const k = height / Math.max(1e-6, size.y);
    root.scale.setScalar(k);
    root.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k);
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
    const place = async (url: string, h: number, x: number, z: number, turn = 0, look: Look = {}) => {
      const m = await this.model(url, h, env, look).catch((e) => { console.warn(e); return null; });
      if (!m) return null;
      m.holder.position.set(x, TABLE, z);
      m.holder.rotation.y = turn;
      // a soft shadow where it rests on the wood
      const sh = flatGlow(m.size.x * 1.5 + 0.4, m.size.z * 1.5 + 0.4, 'rgba(8,4,2,.55)', 'rgba(8,4,2,0)', THREE.NormalBlending);
      sh.position.set(x + 0.12, TABLE + 0.004, z + 0.18);
      sh.renderOrder = -1;
      this.props.add(sh, m.holder);
      this.hideProps(this.propsHidden); // a model may arrive after the switch
      return m;
    };
    const candle = await place('room/models/candle.glb.json', 2.15, 4.4, 7.05, -0.5);
    if (candle) { this.flame(candle.holder, candle.size.y); this.hideProps(this.propsHidden); }
    // (an ornament's height includes its hanging loop, about half again the ball)
    await place('room/models/ornament.glb.json', 2.3, -9.0, 2.8, 0.5, { lie: 1.45 });
    await place('room/models/ornament.glb.json', 1.7, -7.0, 4.6, 2.3, { lie: 1.5 });
    await place('room/models/pinecones.glb.json', 1.15, -10.6, -2.2, 0.4, { env: 0.2, tint: 0.62 });
  }

  /** the candle's flickering light on the table and the book's edge, and the flame that goes with it */
  private candlelight() {
    const light = new THREE.PointLight('#ffb36b', 2.4, 16, 1.4);
    light.position.copy(CANDLE_LIGHT);
    this.group.add(light);
    this.world.onTick((_, t) => {
      const f = 0.86 + 0.08 * Math.sin(t * 11.3) * Math.sin(t * 6.7) + 0.05 * Math.sin(t * 23.1);
      light.intensity = 2.4 * f;
      if (!this.fire) return;
      const { flame, halo } = this.fire;
      flame.scale.set(0.28 + 0.03 * Math.sin(t * 9.1), 0.54 * (0.94 + 0.08 * f), 1);
      flame.position.x = 0.012 * Math.sin(t * 5.3);
      (halo.material as THREE.SpriteMaterial).opacity = 0.38 + 0.14 * f;
    });
  }

  /** the flame itself, set on the candle's wick */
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
    this.fire = { flame, halo };
  }
}

type Look = { env?: number; tint?: number; lie?: number };

/** where the candle's light hangs: just above the wick of the candle placed in objects() */
const CANDLE_LIGHT = new THREE.Vector3(4.3275, 1.974, 7.0104);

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
function flatGlow(w: number, d: number, inner: string, outer: string, blending: THREE.Blending) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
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
