/**
 * Die-cuts pop-up cards away from the page's own thread. In: the picture as an ImageBitmap and how to
 * cut it. Out: the card's pixels (for its front), a half-size silhouette (for its paper back) and a
 * small silhouette (for pointing at the card and placing its dowel), all as raw pixels handed over
 * without copying. The two that become textures have their rows bottom first, ready for the graphics
 * card, and the back keeps only red and green: green is all its shader reads.
 */
import { type Shape, cutCard } from './diecut';

export interface CutJob {
  id: number;
  bmp: ImageBitmap;
  shape: Shape;
}
export interface Pixels { data: Uint8Array<ArrayBuffer> | Uint8ClampedArray<ArrayBuffer>; width: number; height: number }
export interface CutDone {
  id: number;
  error?: string;
  front?: Pixels;
  back?: Pixels;
  pick?: ImageData;
  aspect?: number;
  padY?: number;
  keep?: number;
}

const mk = (w: number, h: number) => new OffscreenCanvas(w, h);
// (typed by hand: the webworker lib would leak worker globals into the page's own types)
const post = (m: CutDone, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: CutDone, t: Transferable[]): void }).postMessage(m, transfer);
const pixels = (c: OffscreenCanvas, w = c.width, h = c.height) => {
  if (w === c.width && h === c.height) return (c.getContext('2d') as OffscreenCanvasRenderingContext2D).getImageData(0, 0, w, h);
  const s = mk(w, h);
  const g = s.getContext('2d') as OffscreenCanvasRenderingContext2D;
  g.drawImage(c, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
};

/** turn the rows upside down, in place */
function flipRows({ data, width, height }: ImageData) {
  const row = width * 4, held = new Uint8ClampedArray(row);
  for (let y = 0; y < height >> 1; y++) {
    const a = y * row, b = (height - 1 - y) * row;
    held.set(data.subarray(a, a + row));
    data.copyWithin(a, b, b + row);
    data.set(held, b);
  }
}
/** two bytes a pixel (red, green) with the green channel filled, rows bottom first */
function greenOnly({ data, width, height }: ImageData): Pixels {
  const out = new Uint8Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * width, to = y * width;
    for (let x = 0; x < width; x++) out[(to + x) * 2 + 1] = data[(from + x) * 4 + 1];
  }
  return { data: out, width, height };
}

(self as unknown as { onmessage: (e: MessageEvent<CutJob>) => void }).onmessage = (e) => {
  const { id, bmp, shape } = e.data;
  try {
    const cut = cutCard(mk, bmp, shape);
    bmp.close();
    const front = cut.front as OffscreenCanvas, sil = cut.sil as OffscreenCanvas;
    const f = pixels(front);
    flipRows(f);
    const b = greenOnly(pixels(sil, Math.max(1, Math.round(sil.width / 2)), Math.max(1, Math.round(sil.height / 2))));
    const q = Math.min(1, 384 / Math.max(sil.width, sil.height));
    const p = pixels(sil, Math.max(1, Math.round(sil.width * q)), Math.max(1, Math.round(sil.height * q)));
    const done: CutDone = { id, front: { data: f.data, width: f.width, height: f.height }, back: b, pick: p, aspect: cut.aspect, padY: cut.padY, keep: cut.keep };
    post(done, [f.data.buffer, b.data.buffer, p.data.buffer]);
  } catch (err) {
    bmp.close();
    post({ id, error: String(err) });
  }
};
