/**
 * The pop-up book, in Three.js.
 *
 * Page pose, leaf bow, cover frames and the way pop-ups fold flat as a leaf closes over them are
 * adapted from "Illustrated History of Salsa Dance" by Takeshi Young / Salsa Vida
 * (https://www.salsahistory.com, CC BY 4.0): fold.js, book.js, hardcover.js. Changed: pop-ups are
 * single picture cards (with a die-cut paper edge) instead of modelled props, pages are painted
 * for this book, and the camera, lighting and effects are tuned for a Christmas-Eve table.
 *
 * Everything is driven by two numbers:
 *   pos     0..N-1, fractional while a page turns (3.4 = turning from spread 3 to 4, 40% over)
 *   closed  0 open .. 1 shut, with `edge` saying whether the front or back cover is moving
 */
import * as THREE from 'three';
import { type Shape, cutCard } from './diecut';
import type { CutDone, CutJob, Pixels } from './diecut.worker';
import CutWorker from './diecut.worker?worker&inline';
import { paintBackCover, paintFrontCover, paintFrontCoverArt, paintSpread } from './pages';
import { Pop, REINDEER, Spread, story } from './story';

export const W = 6.05; // page width
export const D = 3.33; // half page depth
const STRIPS = 24;
const BOARD_CENTER = 3.052;

// ---------------------------------------------------------------- paper pose (after salsa fold.js)

const BOW: number[] = [];
for (let i = 0; i <= STRIPS; i++) BOW.push(0.11 * Math.sin((Math.PI * i) / STRIPS));
function sampleBow(x: number) {
  const u = Math.min(STRIPS, (Math.abs(x) * STRIPS) / W);
  const i = Math.min(STRIPS - 1, Math.floor(u));
  return BOW[i] + (BOW[i + 1] - BOW[i]) * (u - i);
}
interface Pose { angle: number; bow: number; lift: number }
function pagePose(side: 1 | -1, moving: boolean, f: number): Pose {
  const angle = moving ? Math.PI * (side === 1 ? f : f - 1) : 0;
  return { angle, bow: moving ? side * Math.sin(Math.PI * f) : 0, lift: moving ? 0.004 : 0 };
}
const sheetY = (x: number, p: Pose) => sampleBow(x) * p.bow + p.lift;
/** a spread closed further than this is under a leaf with no room to show: it isn't drawn */
const HIDE_SHUT = 0.965;
/** the fastest a pop-up stands up, in radians a second (a little under half a second from flat) */
const RISE_RATE = 3.6;
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

// ---------------------------------------------------------------- textures

/** load something once, trying again a few times (a busy host can drop a request); a failure isn't cached */
function cached<T>(cache: Map<string, Promise<T>>, src: string, once: (url: string) => Promise<T>) {
  if (!cache.has(src)) {
    const p = (async () => {
      let last: unknown;
      for (let k = 0; k < 4; k++) {
        try { return await once(k ? `${src}${src.includes('?') ? '&' : '?'}r=${k}` : src); }
        catch (e) { last = e; await new Promise((r) => setTimeout(r, 400 * (k + 1))); }
      }
      throw last;
    })();
    cache.set(src, p);
    p.catch(() => cache.delete(src));
  }
  return cache.get(src)!;
}

const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(src: string) {
  return cached(imgCache, src, (url) => new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => (img.decode ? img.decode().catch(() => undefined) : Promise.resolve()).then(() => res(img));
    img.onerror = () => rej(new Error(`could not load ${url}`));
    img.src = url;
  }));
}

const blobCache = new Map<string, Promise<Blob>>();
function loadBlob(src: string) {
  return cached(blobCache, src, async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`could not load ${url}`);
    return res.blob();
  });
}

/**
 * A card's picture, ready to be cut. For the worker it is kept as the compressed file: a bitmap made
 * from a file is decoded off the page's own thread, where one made from an <img> is decoded on it and
 * stalls the animation for tens of milliseconds a card. Without a worker (or if the file can't be
 * fetched) it is an <img>.
 */
const loadPicture = (src: string): Promise<Blob | HTMLImageElement> =>
  (worker() ? loadBlob(src).catch(() => loadImage(src)) : loadImage(src));

/** a cutout with a cream die-cut margin, plus a white silhouette for the paper back (on this thread) */
function dieCut(src: HTMLImageElement, shape: Shape) {
  const mk = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const { front, sil, aspect, padY, keep } = cutCard(mk, src, shape);
  const map = new THREE.CanvasTexture(front as HTMLCanvasElement);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const alpha = new THREE.CanvasTexture(sil as HTMLCanvasElement);
  return { map, alpha, aspect, padY, sil: sil as HTMLCanvasElement, keep };
}

// ---------------- the same die-cut, in a worker

/** a worker's pixels as a texture (its rows already run bottom first, as the graphics card takes them) */
function pixelTex(d: Pixels, format: THREE.PixelFormat, srgb: boolean) {
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), d.width, d.height, format);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
let cutter: Worker | null | undefined;
const pending = new Map<number, (d: CutDone) => void>();
let jobs = 0;
function worker(): Worker | null {
  if (cutter !== undefined) return cutter;
  try {
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('no OffscreenCanvas');
    cutter = new CutWorker();
    cutter.onmessage = (e: MessageEvent<CutDone>) => { pending.get(e.data.id)?.(e.data); pending.delete(e.data.id); };
    // a worker that cannot run (blocked, or no 2D OffscreenCanvas): every card is cut here instead
    cutter.onerror = () => { cutter = null; pending.forEach((r, id) => r({ id, error: 'worker failed' })); pending.clear(); };
  } catch { cutter = null; }
  return cutter;
}
/** die-cut a card in the worker when there is one, else on this thread */
async function dieCutAsync(src: string, shape: Shape) {
  const w = worker();
  const bmp = w && await loadPicture(src).then((pic) => createImageBitmap(pic)).catch(() => null);
  if (w && bmp) {
    const id = ++jobs;
    const done = await new Promise<CutDone>((res) => {
      pending.set(id, res);
      const job: CutJob = { id, bmp, shape };
      w.postMessage(job, [bmp]);
    });
    if (!done.error && done.front && done.back && done.pick) {
      const sil = document.createElement('canvas');
      sil.width = done.pick.width; sil.height = done.pick.height;
      sil.getContext('2d', { willReadFrequently: true })!.putImageData(done.pick, 0, 0);
      return { map: pixelTex(done.front, THREE.RGBAFormat, true), alpha: pixelTex(done.back, THREE.RGFormat, false), aspect: done.aspect!, padY: done.padY!, sil, keep: done.keep! };
    }
  }
  return dieCut(await loadImage(src), shape);
}

/**
 * The back of a card, as the back of coloured card stock: cream board tinted with the overall colour
 * of the picture on the front (the front texture's smallest mip), a darker cut edge and a fine paper
 * grain. Without the tint a card lying face down on the page reads as a cream hole cut out of the
 * picture; with the picture itself showing through it reads as a ghost. No new texture.
 */
function printedBack(m: THREE.MeshLambertMaterial, front: THREE.Texture) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.inkMap = { value: front };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D inkMap;
float backGrain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`)
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
{
  // the board takes the picture's overall colour (its last mip: one texel, the average), never the
  // picture itself: a print showing through read as a ghost of the card under a turning leaf
  vec3 ink = texture2D(inkMap, vec2(0.5), 16.0).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ink * 1.3, 0.35);
  // the cut edge: the board darkens toward its outline, as a lifted card's edge falls into shadow
  vec2 e = vec2(0.012, 0.012 * 1.4);
  float inside = min(min(texture2D(alphaMap, vAlphaMapUv + vec2(e.x, 0.0)).g, texture2D(alphaMap, vAlphaMapUv - vec2(e.x, 0.0)).g),
                     min(texture2D(alphaMap, vAlphaMapUv + vec2(0.0, e.y)).g, texture2D(alphaMap, vAlphaMapUv - vec2(0.0, e.y)).g));
  diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.2, 0.9, inside));
  // paper grain: a soft fibre noise at two scales
  float g = backGrain(vAlphaMapUv * vec2(150.0, 150.0)) * 0.6 + backGrain(vAlphaMapUv * vec2(37.0, 41.0)) * 0.4;
  diffuseColor.rgb *= 0.965 + 0.06 * g;
}`);
  };
  m.customProgramCacheKey = () => 'printed-back';
  return m;
}

function canvasTex(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- pop-up pieces

interface Part {
  side: 1 | -1;
  hinge: THREE.Object3D; act: THREE.Object3D; idle: THREE.Object3D;
  mats: THREE.MeshLambertMaterial[];
  x0: number; z0: number; height: number;
  foldStart: number; foldEnd: number; forward: 1 | -1; reach: number; fit: number; pin: number;
  layer: number;
  /** how high above the leaf it lies once flat: above every card folded before it, riders included */
  stack: number;
  /** card width, its nearest distance to the spine, and the fold angle it is at now */
  w: number; rMin: number; angle: number;
  /** the card's geometry and its rest heights, so it can bend like paper while it folds */
  bend?: { g: THREE.BufferGeometry; y: Float32Array; h: number; last: number };
  /** cards riding on this one: they bend with it so they never slip behind it */
  riders: { g: THREE.BufferGeometry; y: Float32Array; lift: number }[];
  /** the x range the card covers when it lies flat (after pinning), to keep it clear of the bowed leaf */
  span: [number, number];
  /** see Pop.holdTurn */
  hold: number;
  /** see Pop.foldFirst */
  first: boolean;
}

export interface Piece {
  pop: Pop;
  /** width and height in book units (as drawn, with the die-cut margin) */
  w: number;
  h: number;
  parts: Part[];
  /** every act/idle of this piece (a piece crossing the gutter has one per half) */
  acts: THREE.Object3D[];
  idles: THREE.Object3D[];
  mats: THREE.MeshLambertMaterial[];
  /** its paper dowel's material, when it stands on one */
  stickMat?: THREE.MeshLambertMaterial;
  /** a point riding on the piece, for trails */
  marker: THREE.Object3D;
  /** the die-cut margin around the picture, as fractions of the card's width and height */
  pad: [number, number];
  /** how much of the picture's height is drawn (a standing card is cut off below its lowest painted pixel) */
  keep: number;
}

/**
 * A point on a pop-up's picture, given as fractions of the source image (0,0 top left, 1,1 bottom right),
 * in the space of the piece's first idle node: anything added there rides, bends and folds with the card.
 */
export function pointOn(p: Piece, fx: number, fy: number, z = 0.03) {
  const [px, py] = p.pad;
  const lift = p.pop.on ? 0 : p.pop.y ?? 0;
  const dx = p.pop.on ? 0 : p.pop.x - (p.parts[0]?.x0 ?? p.pop.x);
  if (p.pop.mirror) fx = 1 - fx;
  return new THREE.Vector3(
    dx - p.w / 2 + p.w * (px + fx * (1 - 2 * px)),
    lift + p.h * (1 - py - (fy / p.keep) * (1 - 2 * py)),
    z,
  );
}

export class SceneSet {
  readonly sides: Record<'-1' | '1', THREE.Group> = { '-1': new THREE.Group(), '1': new THREE.Group() };
  readonly pieces = new Map<string, Piece>();
  readonly parts: Part[] = [];
  /** the picture side of every card, for finding what the pointer is over */
  readonly fronts: THREE.Mesh[] = [];
  tags: THREE.Mesh[] = [];
  /** the paper dowels, and the card motion each one follows */
  readonly sticks: { mesh: THREE.Mesh; act: THREE.Object3D; idle: THREE.Object3D; x: number; z: number; top: number; below: number }[] = [];
  light?: THREE.PointLight;
  closure = 1;

  constructor(readonly spread: Spread, readonly index: number) {}

  async build() {
    let layer = 0;
    // fetch the spread's pictures together (each retried), then build in story order
    const have = await Promise.all(this.spread.pops.map((p) => loadPicture(p.src).then(() => true, (e) => { console.warn(e); return false; })));
    for (const [pi, pop] of this.spread.pops.entries()) {
      if (!have[pi]) continue; // still missing after the retries: leave this one card out, keep the spread
      // one card at a time, letting a frame through between them, so building a spread never stalls the page
      if (pi > 0) await breathe();
      const standing = !pop.stick && !pop.on && !pop.y && !pop.disc;
      const { map, alpha, aspect, padY, sil, keep } = await dieCutAsync(pop.src, { crop: pop.crop, disc: pop.disc, hole: pop.hole, flue: pop.flue, clean: pop.despeck, trim: standing });
      const h = pop.h * keep * (1 + 2 * padY);
      const w = h * aspect;
      const lift = pop.y ?? 0;
      const piece: Piece = { pop, w, h, parts: [], acts: [], idles: [], mats: [], marker: new THREE.Object3D(), pad: [padY / aspect, padY], keep };
      const host = pop.on ? this.pieces.get(pop.on) : undefined;
      if (pop.on && !host) continue; // its host never loaded

      let lastGeo: THREE.BufferGeometry | null = null;
      const makeMesh = (u0: number, u1: number, pw: number) => {
        const g = new THREE.PlaneGeometry(pw, h, 1, 10);
        lastGeo = g;
        g.translate(0, h / 2, 0);
        const uv = g.attributes.uv as THREE.BufferAttribute;
        // (a mirrored card reads its picture right to left: the silhouette for picking follows the same uv)
        for (let i = 0; i < uv.count; i++) { const u = u0 + (u1 - u0) * uv.getX(i); uv.setX(i, pop.mirror ? 1 - u : u); }
        const front = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.FrontSide, transparent: false });
        const back = printedBack(new THREE.MeshLambertMaterial({ color: '#e7dabd', alphaMap: alpha, alphaTest: 0.5, side: THREE.BackSide }), map);
        const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
        const mf = new THREE.Mesh(g, front), mb = new THREE.Mesh(g, back);
        mf.userData = { piece: pop.id, sil };
        this.fronts.push(mf);
        for (const m of [mf, mb]) { m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = depth; }
        piece.mats.push(front, back);
        return [mf, mb] as const;
      };

      // the dowel meets the picture itself, not the clear margin under it: it runs up into a solid part of
      // the card (the sleigh's body, not a thin rein or a reindeer's leg), hidden behind the paper
      const stickMesh = (cardCx: number, act: THREE.Object3D, idle: THREE.Object3D) => {
        const ctx = sil.getContext('2d', { willReadFrequently: true })!;
        const SW = sil.width, SH = sil.height;
        const data = ctx.getImageData(0, 0, SW, SH).data;
        const on = (col: number, row: number) => data[(row * SW + col) * 4] > 128;
        // per column: how far its lowest painted pixel sits above the card's foot, and how tall the solid
        // run of paper is from there up
        const cols = Array.from({ length: SW }, (_, col) => {
          let low = -1;
          for (let row = SH - 1; row >= 0; row--) if (on(col, row)) { low = row; break; }
          if (low < 0) return { gap: SH, run: 0 };
          let run = 0;
          for (let row = low; row >= 0 && on(col, row); row--) run++;
          return { gap: SH - 1 - low, run };
        });
        // a place is solid when the columns either side of it reach as low and run as tall
        const reach = Math.max(2, Math.round(SW * 0.025));
        const solid = (col: number) => {
          const c = cols[col];
          if (c.run < SH * 0.18) return false;
          for (let k = -reach; k <= reach; k++) {
            const n = cols[Math.max(0, Math.min(SW - 1, col + k))];
            if (n.run < SH * 0.12 || Math.abs(n.gap - c.gap) > SH * 0.05) return false;
          }
          return true;
        };
        let best = { col: Math.round(SW / 2), score: Infinity };
        for (const [lo, hi, strict] of [[0.08, 0.92, true], [0.32, 0.68, false]] as const) {
          for (let u = lo; u <= hi; u += 0.01) {
            const col = Math.round(u * (SW - 1));
            if (strict && !solid(col)) continue;
            const score = cols[col].gap + Math.abs(u - 0.5) * SH * 0.06; // prefer the middle when it is close
            if (score < best.score) best = { col, score };
          }
          if (best.score < Infinity) break;
        }
        const c = cols[best.col];
        const gap = (c.gap / SH) * h;
        // into the picture (well inside the solid run, so it stays hidden), and down into the page block
        const into = Math.min(0.35, Math.max(0.14, (c.run / SH) * h * 0.5));
        const top = lift + gap + into, below = 0.09;
        const sm = new THREE.MeshLambertMaterial({ color: '#c9a571' });
        piece.mats.push(sm);
        piece.stickMat = sm;
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, top + below, 6), sm);
        const fx = best.col / (SW - 1);
        const x = cardCx - w / 2 + (pop.mirror ? 1 - fx : fx) * w;
        s.position.set(x, (top - below) / 2, -0.03);
        s.castShadow = true;
        this.sticks.push({ mesh: s, act, idle, x, z: -0.03, top, below });
        return s;
      };

      if (host) {
        // ride on the host: in front of it (or, with `behind`, just behind), on whichever half holds our centre. Each rider gets its
        // own depth (so two riders that overlap, like Santa and the mantel, never fight for the same pixels)
        const part = host.parts.find((p) => (p.side === 1) === pop.x >= 0) ?? host.parts[0];
        const node = new THREE.Object3D();
        node.position.set(pop.x - part.x0, lift, pop.behind ? -0.035 : 0.035 + 0.03 * part.riders.length);
        const act = new THREE.Object3D(), idle = new THREE.Object3D();
        node.add(act); act.add(idle);
        const [mf, mb] = makeMesh(0, 1, w);
        idle.add(mf, mb);
        const rg = lastGeo as THREE.BufferGeometry | null;
        if (rg) {
          const pa = rg.attributes.position as THREE.BufferAttribute;
          const ys = new Float32Array(pa.count);
          for (let k = 0; k < pa.count; k++) ys[k] = pa.getY(k);
          part.riders.push({ g: rg, y: ys, lift });
        }
        part.idle.add(node);
        piece.acts.push(act); piece.idles.push(idle);
        piece.marker.position.set(0, h * 0.5, 0.05);
        idle.add(piece.marker);
      } else {
        const x0 = pop.x - w / 2, x1 = pop.x + w / 2;
        const spans: { side: 1 | -1; a: number; b: number }[] =
          x0 < -0.02 && x1 > 0.02 ? [{ side: -1, a: x0, b: -0.004 }, { side: 1, a: 0.004, b: x1 }] : [{ side: pop.x < 0 ? -1 : 1, a: x0, b: x1 }];
        for (const s of spans) {
          const pw = s.b - s.a, cx = (s.a + s.b) / 2;
          const u0 = (s.a - x0) / w, u1 = (s.b - x0) / w;
          const hinge = new THREE.Object3D();
          hinge.position.set(cx, 0.006, pop.z);
          const act = new THREE.Object3D(), idle = new THREE.Object3D();
          hinge.add(act); act.add(idle);
          const [mf, mb] = makeMesh(u0, u1, pw);
          mf.position.y = lift; mb.position.y = lift;
          idle.add(mf, mb);
          // the dowel is planted in the page on the hinge, so it folds with the card; followSticks() keeps its
          // top in the card as the card bobs, flies in, dashes or lifts
          if (pop.stick && lift > 0 && pop.x >= s.a && pop.x <= s.b) hinge.add(stickMesh(x0 - cx + w / 2, act, idle));
          this.sides[String(s.side) as '1' | '-1'].add(hinge);
          const near = s.side === 1 ? 0.03 : -W + 0.03, far = s.side === 1 ? W - 0.03 : -0.03;
          const fit = Math.min(1, (far - near) / pw);
          const pin = Math.max(near + (pw * fit) / 2, Math.min(far - (pw * fit) / 2, cx));
          // fold timing is planned once every piece is built (planFolds)
          const part: Part = {
            side: s.side, hinge, act, idle, mats: piece.mats, x0: cx, z0: pop.z, height: lift + h,
            foldStart: 0, foldEnd: 1, forward: -1, reach: 1, fit, pin, layer: layer++, stack: 0.004,
            w: pw, rMin: Math.max(0.12, Math.abs(cx) - pw / 2), angle: 0, riders: [],
            span: [Math.min(s.a, pin - (pw * fit) / 2), Math.max(s.b, pin + (pw * fit) / 2)],
            hold: pop.holdTurn ?? 0,
            first: !!pop.foldFirst,
          };
          const geo = lastGeo as THREE.BufferGeometry | null;
          if (geo) {
            const pa = geo.attributes.position as THREE.BufferAttribute;
            const ys = new Float32Array(pa.count);
            for (let k = 0; k < pa.count; k++) ys[k] = pa.getY(k);
            part.bend = { g: geo, y: ys, h, last: -1 };
          }
          piece.parts.push(part); this.parts.push(part);
          piece.acts.push(act); piece.idles.push(idle);
        }
        piece.marker.position.set(pop.x - piece.parts[0].x0, lift + h * 0.5, 0.05);
        piece.idles[0].add(piece.marker);
      }
      this.pieces.set(pop.id, piece);
    }

    if (this.spread.fx?.includes('fireGlow')) {
      const fp = this.pieces.get('fireplace');
      if (fp) {
        this.light = new THREE.PointLight('#ff9a3c', 0, 6, 1.6);
        this.light.position.set(0, 1.0, 0.9);
        fp.idles[0].add(this.light);
      }
    }
    if (this.spread.fx?.includes('nameTags')) this.buildTags();
    this.planFolds();
    this.setClosure(1);
  }

  /**
   * Keep each dowel joined to its card: its foot stays in the page while its top follows the point of the card
   * it was planted in, through the card's own motion (act, then idle, as the card itself is placed).
   */
  followSticks() {
    for (const st of this.sticks) {
      const a = st.act, i = st.idle;
      const x = a.position.x + a.scale.x * (i.position.x + st.x);
      const top = a.position.y + a.scale.y * (i.position.y + st.top);
      const z = a.position.z + a.scale.z * (i.position.z + st.z);
      const len = Math.max(0.02, top + st.below);
      // the dowel is planted in the page, not the card: a card that has gone (the sleigh flown away) takes
      // its dowel with it, or the dowel would stand on alone and be left out on the table as the book shuts
      st.mesh.visible = a.visible;
      st.mesh.position.set(x, (top - st.below) / 2, z);
      st.mesh.scale.y = len / (st.top + st.below);
    }
  }

  /**
   * Decide how and when each card folds.
   * - A card's height includes anything riding on it (the children on the bed, Santa in the chimney).
   * - It folds back, face up, if there is room behind it; otherwise forward, face down (after salsa).
   * - On each page the cards fold strictly back to front: the back row lies down first and the front
   *   row last, on top of it, so they never pass through one another (a foldFirst card goes before them
   *   all). Opening runs the same order backwards.
   * - setClosure() also keeps every card inside its half of the gap between the two leaves.
   */
  private planFolds() {
    for (const piece of this.pieces.values()) {
      if (!piece.pop.on) continue;
      const host = this.pieces.get(piece.pop.on);
      if (!host) continue;
      const top = (piece.pop.y ?? 0) + piece.h;
      for (const p of host.parts) p.height = Math.max(p.height, top);
    }
    for (const side of [-1, 1] as const) {
      // (a card marked foldFirst goes ahead of the back row: lowest in the stack, first down, last up)
      const list = this.parts.filter((p) => p.side === side)
        .sort((a, b) => Number(b.first) - Number(a.first) || a.z0 - b.z0 || Math.abs(b.x0) - Math.abs(a.x0));
      const n = list.length;
      let stack = 0.004;
      list.forEach((p, k) => {
        p.stack = stack;
        stack += 0.0035 + (p.riders.length ? 0.02 + 0.03 * p.riders.length : 0);
        // every card starts easing down the moment the leaf moves; the back row stays ahead of the
        // front row the whole way (earlier start AND earlier finish), so the order never crosses
        const u = n > 1 ? k / (n - 1) : 0;
        p.foldStart = 0.14 * u;
        p.foldEnd = 0.55 + 0.33 * u;
        p.layer = k;
        // a card carrying riders always lies back, face up: folding forward would push its riders
        // through the page and out the other side of the leaf
        p.forward = p.riders.length || D + p.z0 >= p.height * 0.44 ? -1 : 1;
        const avail = p.forward === -1 ? p.z0 + D - 0.06 : D - 0.06 - p.z0;
        p.reach = Math.min(1, Math.max(0.05, avail / p.height));
      });
    }
  }

  /**
   * The team's name tags, each on a string rising from its own reindeer's antlers. The team stands in a
   * line on the roof facing right, so the poem's names go to them front to back (Dasher leads, on the
   * right). The antler points are marked on the reindeer pop-up in story.ts. Neighbouring tags alternate
   * between two heights, so tags of reindeer standing close together never cover one another.
   */
  private buildTags() {
    const r = this.pieces.get('reindeer');
    const antlers = r?.pop.marks?.antlers;
    if (!r || !antlers) return;
    const idle = r.idles[0];
    REINDEER.forEach((name, i) => {
      if (!antlers[i]) return;
      const c = document.createElement('canvas');
      c.width = 256; c.height = 96;
      const g = c.getContext('2d')!;
      g.fillStyle = '#f7ecd3'; g.fillRect(4, 4, 248, 88);
      g.strokeStyle = 'rgba(150,108,56,.6)'; g.lineWidth = 3; g.strokeRect(6, 6, 244, 84);
      g.fillStyle = '#a4202c'; g.font = '46px "IM Fell English", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, 128, 50);
      const tex = canvasTex(c);
      const a = pointOn(r, ...antlers[i]);
      const tagY = r.h + (i % 2 ? 0.62 : 0.3); // two tiers of tags above the team
      const len = Math.max(0.12, tagY - a.y);
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.19), new THREE.MeshLambertMaterial({ map: tex }));
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 4), new THREE.MeshBasicMaterial({ color: '#6b4a2b' }));
      const holder = new THREE.Object3D();
      string.position.y = len / 2;
      tag.position.y = len + 0.09;
      holder.add(string, tag);
      holder.position.set(a.x, a.y, 0.04);
      holder.scale.setScalar(0.001);
      idle.add(holder);
      this.tags.push(holder as unknown as THREE.Mesh);
    });
  }

  /** 0 = every pop-up standing, 1 = folded flat */
  /** a card still rising toward where it should stand (setClosure limits how fast cards stand up) */
  settling = false;
  private lastClosureAt = 0;

  /**
   * c: how far the spread is closed. still: during a turn, the page that isn't moving (its side, the angle
   * between it and the turning leaf, and a floor for its closure). Its cards don't fold with the spread:
   * they stand until the leaf is about two thirds of the way over, then lie down as it comes down onto
   * them, back row first, each only as far as the leaf makes it (a real book's pop-ups on the still page
   * stay up until the page is nearly on them). They get whatever angle the cards on the leaf leave free.
   */
  setClosure(c: number, still?: { side: 1 | -1; gap: number; floor: number }) {
    this.closure = c;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this.lastClosureAt) / 1000));
    this.lastClosureAt = now;
    this.settling = false;
    // the gap between this page and the leaf closing over it; each side keeps to its half of it
    const half = (Math.PI * (1 - c)) / 2;
    const tanHalf = half < Math.PI / 2 - 1e-3 ? Math.tan(half) : Infinity;
    // the steepest angle (seen from the gutter) the cards on the moving leaf take up
    let taken = 0;
    for (const p of this.parts) {
      if (still && p.side === still.side) continue;
      p.hinge.visible = true;
      let a = (smooth((c - p.foldStart) / (p.foldEnd - p.foldStart)) * Math.PI) / 2;
      if (tanHalf !== Infinity) {
        const room = p.rMin * tanHalf * 0.9;
        if (room < p.height) a = Math.max(a, Math.acos(Math.max(0, room / p.height)));
      }
      a = this.lay(p, a, dt);
      const up = p.height * Math.cos(a) * (1 + (p.reach - 1) * Math.sin(a)) + p.stack + 0.03;
      taken = Math.max(taken, Math.atan2(up, p.rMin));
    }
    if (!still) return;
    const g = still.gap / Math.PI;
    // (the leaf bows as it turns, so it comes down on the still page sooner than its hinge angle says:
    // the cards there start lying down a little earlier and keep well inside the angle left to them)
    const cs = Math.max(still.floor, smooth((0.48 - g) / 0.36));
    const free = still.gap - taken;
    const tanFree = free <= 0 ? 0 : free < Math.PI / 2 - 1e-3 ? Math.tan(free) : Infinity;
    for (const p of this.parts) {
      if (p.side !== still.side) continue;
      let a = (smooth((cs - p.foldStart) / (p.foldEnd - p.foldStart)) * Math.PI) / 2;
      if (tanFree !== Infinity) {
        const room = p.rMin * tanFree * 0.6;
        if (room < p.height) a = Math.max(a, Math.acos(Math.max(0, room / p.height)));
      }
      // a card held for the turn lies flat out of sight until the leaf is far enough over
      const held = p.hold > 0 && g < p.hold;
      p.hinge.visible = !held;
      if (held) a = Math.PI / 2;
      this.lay(p, a, dt);
    }
  }

  /** stand a card at angle a (0 up, pi/2 flat), easing it if it is rising; returns the angle it took */
  private lay(p: Part, a: number, dt: number) {
    {
      // lying down is immediate (a card must never meet the closing leaf), but standing up is eased:
      // cards right at the gutter can only rise once the leaf is fully down, and would otherwise snap up
      if (a < p.angle - 1e-4) {
        const floor = p.angle - RISE_RATE * dt;
        if (a < floor) { a = floor; this.settling = true; }
      }
      p.angle = a;
      const t = a / (Math.PI / 2);
      const down = Math.sin(a);
      // a card leaning on its own (the parents "settled" back into their pillows) keeps that lean while it
      // stands, but must lose it as it lies down: the act's tilt adds to the fold, so flat it would sit at an
      // angle and go through the leaf. Undo it in step with the fold, so the card ends exactly flat.
      p.hinge.rotation.x = p.forward * a - p.act.rotation.x * down;
      p.hinge.scale.y = 1 + (p.reach - 1) * down;
      p.hinge.scale.x = 1 + (p.fit - 1) * down;
      p.hinge.position.x = p.x0 + (p.pin - p.x0) * down;
      // paper resists: mid-fold the top of the card lags behind its foot, so it bends rather than swings stiffly
      const b = p.bend;
      if (b) {
        const amount = -p.forward * 0.45 * Math.sin(Math.PI * t);
        if (Math.abs(amount - b.last) > 1e-4) {
          b.last = amount;
          const pa = b.g.attributes.position as THREE.BufferAttribute;
          for (let k = 0; k < pa.count; k++) {
            const y = b.y[k];
            const th = amount * Math.pow(Math.max(0, y) / b.h, 1.5);
            pa.setY(k, y * Math.cos(th));
            pa.setZ(k, y * Math.sin(th));
          }
          pa.needsUpdate = true;
          // riders follow the same curve, measured from the host's foot, so they stay in front of it
          for (const r of p.riders) {
            const ra = r.g.attributes.position as THREE.BufferAttribute;
            for (let k = 0; k < ra.count; k++) {
              const Y = r.lift + r.y[k];
              const th = amount * Math.pow(Math.max(0, Y) / b.h, 1.5);
              ra.setY(k, Y * Math.cos(th) - r.lift);
              ra.setZ(k, Y * Math.sin(th));
            }
            ra.needsUpdate = true;
          }
        }
      }
    }
    return a;
  }

  /** place the parts on a (possibly bowed) leaf */
  setPose(side: 1 | -1, pose: Pose, angle: number) {
    const g = this.sides[String(side) as '1' | '-1'];
    g.rotation.z = angle;
    for (const p of this.parts) {
      if (p.side !== side) continue;
      const down = Math.sin(p.angle);
      const foot = sheetY(p.x0, pose);
      // a card lying down is flat but the leaf under it bows: lift it to the highest point of the leaf
      // under its whole width, or its ends poke through to the other side of the paper mid-turn
      let top = foot;
      if (down > 1e-3 && pose.bow !== 0) {
        for (let k = 0; k <= 8; k++) top = Math.max(top, sheetY(p.span[0] + ((p.span[1] - p.span[0]) * k) / 8, pose));
      }
      p.hinge.position.y = 0.006 + foot + (top - foot) * down + down * p.stack;
    }
  }

  setVisible(v: boolean, side?: 1 | -1) {
    if (side !== -1) this.sides['1'].visible = v;
    if (side !== 1) this.sides['-1'].visible = v;
  }

  /** every texture of this spread's cards (for uploading ahead of time, or freeing) */
  textures() {
    const out = new Set<THREE.Texture>();
    for (const k of ['-1', '1'] as const) this.sides[k].traverse((o) => {
      if (o.userData.fx) return;
      const mesh = o as THREE.Mesh;
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      if (mesh.customDepthMaterial) mats.push(mesh.customDepthMaterial);
      for (const m of mats) for (const t of [(m as THREE.MeshLambertMaterial).map, (m as THREE.MeshLambertMaterial).alphaMap]) if (t) out.add(t);
    });
    return out;
  }

  /** free everything this spread holds on the graphics card (its cards, their pictures, the tags) */
  dispose() {
    const free = (o: THREE.Object3D) => {
      // effects borrow textures shared by every spread: they are only let go of, never freed
      if (o.userData.fx) return;
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      if (mesh.customDepthMaterial) mats.push(mesh.customDepthMaterial);
      for (const m of mats) {
        for (const t of [(m as THREE.MeshLambertMaterial).map, (m as THREE.MeshLambertMaterial).alphaMap]) t?.dispose();
        m.dispose();
      }
      o.children.forEach(free);
    };
    for (const k of ['-1', '1'] as const) {
      free(this.sides[k]);
      this.sides[k].removeFromParent();
    }
    this.light?.dispose();
    this.fronts.length = 0;
    this.pieces.clear();
  }
}

/** give the page a frame to breathe between heavy steps (a task boundary, so a frame can be drawn) */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- the world

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.5, 90);
  private root = new THREE.Group();
  private roller = new THREE.Group();
  private halves: Record<'-1' | '1', THREE.Group> = { '-1': new THREE.Group(), '1': new THREE.Group() };
  private base: Record<'-1' | '1', THREE.Mesh> = {} as never;
  private turning: Record<'-1' | '1', THREE.Mesh> = {} as never;
  private pageTex = new Map<number, THREE.CanvasTexture>();
  readonly sets = new Map<number, SceneSet>();
  private building = new Map<number, Promise<SceneSet>>();
  private key: THREE.DirectionalLight;
  private ribbon!: THREE.Mesh;
  private jackets: Record<'-1' | '1', THREE.Mesh> = {} as never;

  pos = 0;
  closed = 1;
  edge: 'front' | 'back' = 'front';
  roll = 0; // 0..1 turning the closed book over (back cover -> front cover)
  yaw = 0;
  pitch = 0;
  /** where the camera leans in during a step: a point on the page and how far in (k 0..1) */
  focus = { x: 0, y: 1, z: 0, k: 0 };
  fit = 1; // 1 desktop; phones zoom out a little
  /** slow camera drift on (off for reduced motion) and the time it follows */
  drift = true;
  clock = 0;
  /** move the open book right by this many pixels (desktop: the reading slip has the left column) */
  shiftX = 0;
  private dirty = true;
  private tickers = new Set<(dt: number, t: number) => void>();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0, 0);
    // asking whether each shader compiled waits for the compiler: only worth it while developing
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    // per-material clipping planes (Santa going up the chimney is cut off at its top)
    this.renderer.localClippingEnabled = true;

    this.scene.add(this.roller);
    this.roller.add(this.root);
    const hemi = new THREE.HemisphereLight('#fffaf1', '#cfc3a8', 1.75);
    this.scene.add(hemi);
    this.key = new THREE.DirectionalLight('#fff1da', 2.1);
    this.key.position.set(-4.8, 9, 5.2);
    this.key.castShadow = true;
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.key.shadow.normalBias = 0.018;
    this.key.shadow.bias = -0.00022;
    Object.assign(this.key.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 0.3, far: 25 });
    this.scene.add(this.key);

    // a soft contact shadow under the book on the table
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.32 }));
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.47;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    this.buildBook();
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const t = now / 1000;
      const dt = Math.min(0.05, t - (this.lastT || t));
      this.lastT = t;
      this.clock += dt;
      if ([...this.sets.values()].some((st) => st.settling && st.sides['1'].visible)) this.display();
      if (this.drift && this.closed < 0.99) this.dirty = true;
      if (this.tickers.size) { this.tickers.forEach((f) => f(dt, t)); this.dirty = true; }
      if (this.dirty) { this.dirty = false; this.draw(); }
    };
    requestAnimationFrame(loop);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }
  private lastT = 0;

  onTick(f: (dt: number, t: number) => void) { this.tickers.add(f); return () => { this.tickers.delete(f); }; }
  request() { this.dirty = true; }

  // ---------------- construction

  private buildBook() {
    for (const s of [-1, 1] as const) {
      const half = this.halves[String(s) as '1' | '-1'];
      this.root.add(half);
      const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
        m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; half.add(m); return m;
      };
      // board (cloth over grey board) and the page block
      box(s * BOARD_CENTER, -0.37, 0, 6.2, 0.1, 6.89, '#73252a');
      box(s * BOARD_CENTER, -0.31, 0, 6.16, 0.03, 6.84, '#5c1d22');
      const block = box(s * 3.03, -0.155, 0, 6.06, 0.29, 6.7, '#e6d6ad');
      (block as unknown as { material: THREE.Material[] }).material = [
        new THREE.MeshLambertMaterial({ color: '#d8c69c' }), new THREE.MeshLambertMaterial({ color: '#d8c69c' }),
        new THREE.MeshLambertMaterial({ color: '#efe0b8' }), new THREE.MeshLambertMaterial({ color: '#cdb98e' }),
        new THREE.MeshLambertMaterial({ color: '#dccaa0' }), new THREE.MeshLambertMaterial({ color: '#dccaa0' }),
      ];
      // jacket print on the outside of the board
      const jacket = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.89), new THREE.MeshLambertMaterial({ color: '#7f1b27' }));
      this.jackets[String(s) as '1' | '-1'] = jacket;
      jacket.rotation.x = Math.PI / 2;
      jacket.rotation.z = Math.PI;
      jacket.position.set(s * BOARD_CENTER, -0.4205, 0);
      half.add(jacket);
      // the static page on top of the block
      const page = this.leaf(s);
      this.base[String(s) as '1' | '-1'] = page;
      half.add(page);
      // the leaf that turns
      const turning = this.leaf(s);
      turning.visible = false;
      (turning.material as THREE.MeshLambertMaterial).side = THREE.FrontSide;
      turning.castShadow = true;
      this.turning[String(s) as '1' | '-1'] = turning;
      this.root.add(turning);
    }
    // spine and a stitched seam down the gutter
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 6.86), new THREE.MeshLambertMaterial({ color: '#66513a' }));
    spine.position.set(0, -0.36, 0);
    this.root.add(spine);
    const seamMat = new THREE.MeshLambertMaterial({ color: '#a58d64' });
    for (let z = -3.2; z < 3.2; z += 0.36) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 5), seamMat);
      st.rotation.z = Math.PI / 2; st.position.set(0, 0.012, z); this.root.add(st);
    }
    // a ribbon bookmark hanging over the front edge
    this.ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.9), new THREE.MeshLambertMaterial({ color: '#963f32' }));
    this.ribbon.position.set(0.31, -0.42, 3.5);
    this.ribbon.rotation.y = -0.13;
    this.root.add(this.ribbon);
  }

  /** is a screen point over the open book (for dragging pages) or the table (for turning the view)? */
  hitsBook(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return false;
    return Math.abs(hit.x) < 6.3 && Math.abs(hit.z) < 3.55;
  }

  /** which pop-up of a spread is under a screen point (its painted part, not the clear margin), or null */
  pick(clientX: number, clientY: number, set: SceneSet): string | null {
    if (set.closure > 0.02 || this.closed > 0.02) return null;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const shown = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const hits = ray.intersectObjects(set.fronts.filter(shown), false);
    for (const h of hits) {
      const sil = h.object.userData.sil as HTMLCanvasElement | undefined;
      if (!h.uv || !sil) continue;
      const ctx = (sil as HTMLCanvasElement & { _px?: CanvasRenderingContext2D })._px ??= sil.getContext('2d', { willReadFrequently: true })!;
      const px = ctx.getImageData(Math.min(sil.width - 1, Math.floor(h.uv.x * sil.width)), Math.min(sil.height - 1, Math.floor((1 - h.uv.y) * sil.height)), 1, 1).data;
      if (px[0] > 128) return h.object.userData.piece as string;
    }
    return null;
  }

  /** print the cloth jackets (after the fonts have loaded) */
  async paintCovers() {
    // the front is the cover artwork; if it can't be fetched, the printed jacket is used instead
    const art = await loadImage('covers/front.webp').catch(() => null);
    for (const s of [-1, 1] as const) {
      const m = this.jackets[String(s) as '1' | '-1'].material as THREE.MeshLambertMaterial;
      m.map = canvasTex(s === -1 ? (art ? paintFrontCoverArt(art) : paintFrontCover()) : paintBackCover());
      m.color.set('#ffffff');
      m.needsUpdate = true;
    }
    this.dirty = true;
  }

  /** a page leaf (salsa book.js leaf(), flat profile) */
  private leaf(side: 1 | -1) {
    const p: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= STRIPS; i++) {
      const u = i / STRIPS;
      p.push(side * W * u, 0, (j * 2 - 1) * D + 0.044 * Math.sin(u * Math.PI) + 0.015 * u * side);
      uv.push((1 + side * u) / 2, 1 - j);
    }
    for (let i = 0; i < STRIPS; i++) {
      const a = i, b = i + 1, c = i + STRIPS + 1, d = c + 1;
      if (side === 1) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
    m.receiveShadow = true;
    return m;
  }

  private shapeLeaf(m: THREE.Mesh, side: 1 | -1, pose: Pose) {
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0; j <= 1; j++) for (let k = 0; k <= STRIPS; k++) {
      const u = k / STRIPS, x = side * W * u;
      pos.setXYZ(j * (STRIPS + 1) + k, x, sheetY(x, pose), (j * 2 - 1) * D + 0.044 * Math.sin(u * Math.PI) + 0.015 * side * u);
    }
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
    m.rotation.z = pose.angle;
  }

  page(i: number) {
    // the last spread is painted at twice the size: its closing words are printed into the paper
    if (!this.pageTex.has(i)) this.pageTex.set(i, canvasTex(paintSpread(story[i], i, story.length, i === story.length - 1 ? 2 : 1)));
    return this.pageTex.get(i)!;
  }

  private pageBase = new Map<number, HTMLCanvasElement>();
  /** print onto a spread's paper (drawing in the spread's 1900 x 1000 layout), over its clean printing */
  printOnPage(i: number, draw: (c: CanvasRenderingContext2D) => void) {
    const tex = this.page(i);
    const cv = tex.image as HTMLCanvasElement;
    let base = this.pageBase.get(i);
    if (!base) {
      base = document.createElement('canvas');
      base.width = cv.width; base.height = cv.height;
      base.getContext('2d')!.drawImage(cv, 0, 0);
      this.pageBase.set(i, base);
    }
    const c = cv.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(base, 0, 0);
    c.save();
    c.scale(cv.width / 1900, cv.height / 1000);
    draw(c);
    c.restore();
    tex.needsUpdate = true;
    this.dirty = true;
  }
  /** take back anything printed on a spread */
  clearPage(i: number) {
    const base = this.pageBase.get(i);
    if (!base) return;
    const tex = this.page(i);
    const c = (tex.image as HTMLCanvasElement).getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(base, 0, 0);
    tex.needsUpdate = true;
    this.dirty = true;
  }

  /** ask for the cover art and a spread's pictures ahead of building them (while the fonts load) */
  preload(i: number) {
    loadImage('covers/front.webp').catch(() => {});
    for (const p of story[i].pops) loadPicture(p.src).catch(() => {});
  }

  /** build a spread's pop-ups (loads its images); cached until it is released */
  prepare(i: number): Promise<SceneSet> {
    if (i < 0 || i >= story.length) return Promise.reject(new Error('no spread'));
    if (!this.building.has(i)) {
      const set = new SceneSet(story[i], i);
      const job = set.build().then(async () => {
        if (this.building.get(i) !== job) { set.dispose(); throw new Error('released while building'); }
        this.root.add(set.sides['-1'], set.sides['1']);
        set.setVisible(false);
        this.sets.set(i, set);
        await breathe();
        this.page(i);
        void this.upload(set);
        return set;
      });
      this.building.set(i, job);
      job.catch(() => { if (this.building.get(i) === job) this.building.delete(i); }); // try again next time it is asked for
    }
    return this.building.get(i)!;
  }

  /**
   * Send a spread's pictures to the graphics card ahead of time, one per task, so the first frame that
   * shows them (a page turn) doesn't have to stop and upload a dozen large textures at once.
   */
  private async upload(set: SceneSet) {
    for (const t of set.textures()) {
      if (this.sets.get(set.index) !== set) return; // released meanwhile
      this.renderer.initTexture(t);
      await breathe();
    }
    // and its shaders (the printed card backs among them), compiled in the background where the browser
    // can: otherwise the first frame that shows the spread stops for about a tenth of a second to build them
    if (this.sets.get(set.index) !== set) return;
    const was = [set.sides['-1'].visible, set.sides['1'].visible];
    set.setVisible(true); // (only what is visible is compiled: the materials are gathered right away)
    const jobs = [this.renderer.compileAsync(set.sides['-1'], this.camera, this.scene), this.renderer.compileAsync(set.sides['1'], this.camera, this.scene)];
    set.sides['-1'].visible = was[0]; set.sides['1'].visible = was[1];
    await Promise.all(jobs).catch(() => undefined);
  }

  /**
   * Keep only the spreads from lo to hi built; free the rest from the graphics card (their pictures are
   * cut again if the reader comes back). The page paper of a spread far away is let go of the card as
   * well, but its canvas is kept, with anything printed on it.
   */
  keepOnly(lo: number, hi: number) {
    for (const [i, set] of [...this.sets]) {
      if (i >= lo && i <= hi) continue;
      this.sets.delete(i);
      this.building.delete(i);
      set.dispose();
    }
    // a build still under way for a spread now out of reach is dropped when it finishes
    for (const i of [...this.building.keys()]) if (i < lo || i > hi) this.building.delete(i);
    for (const [i, tex] of this.pageTex) if (i < lo || i > hi) tex.dispose();
    this.dirty = true;
  }

  // ---------------- per-frame pose

  /** apply pos / closed / edge to the paper, the boards and the pop-ups */
  display() {
    const last = story.length - 1;
    const pos = Math.max(0, Math.min(last, this.pos));
    const lo = Math.min(last, Math.floor(pos + 1e-6));
    const f = pos - lo;
    const moving = f > 1e-4 && lo < last;
    const closed = this.closed;
    const coverAngle = (s: 1 | -1) =>
      this.edge === 'front' ? (s === -1 ? -Math.PI * closed : 0) : (s === 1 ? Math.PI * closed : 0);

    for (const s of [-1, 1] as const) {
      const key = String(s) as '1' | '-1';
      this.halves[key].rotation.z = coverAngle(s);
      const mat = this.base[key].material as THREE.MeshLambertMaterial;
      const want = this.page(s === 1 && moving ? lo + 1 : lo);
      if (mat.map !== want) { mat.map = want; mat.needsUpdate = true; }
      const leaf = this.turning[key];
      leaf.visible = moving;
      if (moving) {
        const lm = leaf.material as THREE.MeshLambertMaterial;
        const tex = this.page(s === 1 ? lo : lo + 1);
        if (lm.map !== tex) { lm.map = tex; lm.needsUpdate = true; }
        this.shapeLeaf(leaf, s, pagePose(s, true, f));
      }
    }

    for (const [i, set] of this.sets) {
      const show = i === lo || (moving && i === lo + 1);
      if (!show) { set.setVisible(false); continue; }
      // the page of each spread that isn't moving, and the angle between it and the leaf: the leaf has
      // turned pi*f away from the right page, so it is pi*(1-f) from the left one
      const still = !moving ? undefined
        : i === lo ? { side: -1 as const, gap: Math.PI * (1 - f), floor: closed }
        : { side: 1 as const, gap: Math.PI * f, floor: 0 };
      if (i === lo) {
        // the leaf's half of the spread it is leaving starts folding the instant the leaf lifts
        // (front-loaded curve); the half it lands on opens slowly and only finishes as the leaf settles
        set.setClosure(Math.max(closed, moving ? 1 - Math.pow(1 - f, 1.7) : 0), still);
        set.setPose(-1, pagePose(-1, false, 0), coverAngle(-1));
        if (moving) { const p = pagePose(1, true, f); set.setPose(1, p, p.angle); }
        else set.setPose(1, pagePose(1, false, 0), coverAngle(1));
      } else {
        set.setClosure(1 - Math.pow(f, 1.7), still);
        const p = pagePose(-1, true, f);
        set.setPose(-1, p, p.angle);
        set.setPose(1, pagePose(1, false, 0), 0);
      }
      // a spread that is (all but) shut lies flat under a leaf that is itself almost flat: the folded
      // cards are thicker than the gap left for them and would show through the paper. Nothing of it can
      // be seen at that point, so it simply isn't drawn until the leaf has lifted clear. Mid-turn each
      // half goes by its own gap: the leaf's half by the spread's closure, the still page by the leaf's angle.
      if (!still) set.setVisible(set.closure < HIDE_SHUT);
      else {
        set.setVisible(set.closure < HIDE_SHUT, (-still.side) as 1 | -1);
        set.setVisible(still.gap / Math.PI > 1 - HIDE_SHUT, still.side);
      }
    }
    this.ribbon.visible = closed < 0.98;
    this.dirty = true;
  }

  // ---------------- camera

  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private draw() {
    // the closed book rolls over (back cover -> front) for "Read again"
    const r = this.roll;
    const ease = r * r * (3 - 2 * r);
    this.roller.rotation.z = Math.PI * ease;
    this.roller.position.set(0, 3.2 * Math.sin(Math.PI * ease) ** 1.2, 0);
    this.root.position.x = 0;
    this.placeCamera();
    for (const set of this.sets.values()) if (set.sticks.length) set.followSticks();
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Where sets of world points would land on the canvas (its pixels: x0, y0, x1, y1) if the camera were
   * placed for this focus, fit and shift, without the drift. For keeping a zoomed subject inside the
   * frame. The camera is placed once; use the returned function before asking for another view.
   */
  framer(focus: { x: number; y: number; z: number; k: number }, fit = this.fit, shiftX = this.shiftX) {
    this.placeCamera(focus, fit, shiftX, false);
    this.camera.updateMatrixWorld();
    const vw = this.canvas.clientWidth || window.innerWidth, vh = this.canvas.clientHeight || window.innerHeight;
    this.dirty = true; // the next frame puts the camera back where it belongs
    const v = new THREE.Vector3();
    return (pts: THREE.Vector3[]) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of pts) {
        v.copy(p).project(this.camera);
        const x = ((v.x + 1) / 2) * vw, y = ((1 - v.y) / 2) * vh;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return { x0, y0, x1, y1, vw, vh };
    };
  }

  private placeCamera(focus = this.focus, fit = this.fit, shiftX = this.shiftX, drift = this.drift) {
    const r = this.roll, ease = r * r * (3 - 2 * r);
    const closedShift = this.closed * (this.edge === 'front' ? 1 : -1) * BOARD_CENTER;
    const targetX = this.roll > 0 ? -BOARD_CENTER * (1 - 2 * ease) : closedShift;
    const aspect = this.camera.aspect;
    // fit the spread (and its tall pop-ups) in view
    const halfW = (6.35 - this.closed * 2.6) * (this.closed > 0.5 ? 1 : fit);
    const vfov = (this.camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const distW = halfW / Math.tan(hfov / 2);
    const distH = ((5.5 + this.closed * 0.4) * (aspect < 1 ? 0.55 : 1)) / Math.tan(vfov / 2);
    const dist = Math.max(distW, distH) * 1.02;
    const base = aspect < 1 ? 0.78 : 0.5;
    const angle = base + this.closed * (1 - base) + this.pitch;
    const baseY = (aspect < 1 ? 0.9 : 1.25) * (1 - this.closed);
    // each verse step moves the camera in close on what it is about (a wide shot opens every spread)
    // (a zoom past 1 only comes closer: it never aims past the point it looks at)
    const k = focus.k * (1 - this.closed), kAim = Math.min(1, k);
    const cx = targetX + (focus.x - targetX) * kAim;
    const cy = baseY + (focus.y - baseY) * kAim;
    const cz = 0.2 + (focus.z - 0.2) * kAim;
    const d = dist * (1 - 0.46 * k);
    // a slow drift while a spread is open, so the scene never sits dead still (a gentle Ken Burns)
    const open = 1 - this.closed;
    const yawDrift = open * (0.035 + 0.025 * k) * Math.sin(this.clock * 0.21);
    const angle2 = angle + open * 0.018 * Math.sin(this.clock * 0.17 + 1.3);
    const yaw = this.yaw + (drift ? yawDrift : 0);
    const pitchA = drift ? angle2 : angle;
    this.camera.position.set(
      cx + Math.sin(yaw) * Math.cos(pitchA) * d,
      cy + Math.sin(pitchA) * d,
      cz + Math.cos(yaw) * Math.cos(pitchA) * d,
    );
    this.camera.lookAt(cx, cy, cz);
    const vw = this.canvas.clientWidth || window.innerWidth, vh = this.canvas.clientHeight || window.innerHeight;
    const ox = -shiftX * (1 - this.closed);
    if (ox < -0.5) this.camera.setViewOffset(vw, vh, ox, 0, vw, vh);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }
}
