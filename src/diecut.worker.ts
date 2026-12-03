/**
 * Die-cuts pop-up cards away from the page's own thread. In: the picture as an ImageBitmap and how to
 * cut it. Out: the card's pixels (for its front), a half-size silhouette (for its paper back) and a
 * small silhouette (for pointing at the card and placing its dowel), all as raw RGBA handed over
 * without copying.
 */
import { type Clean, cutCard } from './diecut';

export interface CutJob {
  id: number;
  bmp: ImageBitmap;
  crop?: [number, number];
  disc?: [number, number, number];
  clean: Clean;
  trim: boolean;
}
export interface CutDone {
  id: number;
  error?: string;
  front?: ImageData;
  back?: ImageData;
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

(self as unknown as { onmessage: (e: MessageEvent<CutJob>) => void }).onmessage = (e) => {
  const { id, bmp, crop, disc, clean, trim } = e.data;
  try {
    const cut = cutCard(mk, bmp, crop, disc, clean, trim);
    bmp.close();
    const front = cut.front as OffscreenCanvas, sil = cut.sil as OffscreenCanvas;
    const f = pixels(front);
    const b = pixels(sil, Math.max(1, Math.round(sil.width / 2)), Math.max(1, Math.round(sil.height / 2)));
    const q = Math.min(1, 384 / Math.max(sil.width, sil.height));
    const p = pixels(sil, Math.max(1, Math.round(sil.width * q)), Math.max(1, Math.round(sil.height * q)));
    const done: CutDone = { id, front: f, back: b, pick: p, aspect: cut.aspect, padY: cut.padY, keep: cut.keep };
    post(done, [f.data.buffer, b.data.buffer, p.data.buffer]);
  } catch (err) {
    bmp.close();
    post({ id, error: String(err) });
  }
};
