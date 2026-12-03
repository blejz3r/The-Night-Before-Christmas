/**
 * The die-cut: a pop-up's picture with a cream paper margin around it, and a white silhouette of the
 * card for its plain paper back. Pure canvas work, written once for both places it runs: a Web Worker
 * (off the page's own thread, so building a spread never stalls an animation) and, where a worker or
 * OffscreenCanvas is not available, the page itself.
 */
export type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Source = HTMLImageElement | ImageBitmap | Canvas;
export type MakeCanvas = (w: number, h: number) => Canvas;
export type Clean = boolean | 'top' | 'main';
export interface Cut { front: Canvas; sil: Canvas; aspect: number; padY: number; keep: number }
/** how to cut a card from its picture (all fractions of the source picture; see Pop in story.ts) */
export interface Shape {
  crop?: [number, number];
  disc?: [number, number, number];
  hole?: [number, number, number];
  flue?: [number, number, number, number];
  clean?: Clean;
  trim?: boolean;
}

/**
 * Clear loose islands of paint from a cut-out, exactly (pixel by pixel, not by box).
 * keep: islands smaller than this share of the biggest one go. top: only islands in the upper half
 * (stray dots left over the top of a fireplace, not the ash and logs on its hearth).
 */
function despeckle(mk: MakeCanvas, src: Source, keep = 0.01, top = false) {
  const full = mk(src.width, src.height);
  const fg = full.getContext('2d') as Ctx;
  fg.drawImage(src, 0, 0);
  const k = Math.min(1, 512 / Math.max(src.width, src.height));
  const W = Math.max(1, Math.round(src.width * k)), H = Math.max(1, Math.round(src.height * k));
  const small = mk(W, H);
  const sg = small.getContext('2d', { willReadFrequently: true }) as Ctx;
  sg.drawImage(src, 0, 0, W, H);
  const a = sg.getImageData(0, 0, W, H).data;
  const lab = new Int32Array(W * H);
  const comps: { area: number; cy: number }[] = [];
  for (let i = 0; i < W * H; i++) {
    if (lab[i] || a[i * 4 + 3] < 128) continue;
    const id = comps.length + 1;
    let area = 0, sy = 0;
    const stack = [i]; lab[i] = id;
    while (stack.length) {
      const q = stack.pop()!, x = q % W, y = (q / W) | 0;
      area++; sy += y;
      for (const n of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) {
        if (n >= 0 && n < W * H && !lab[n] && a[n * 4 + 3] >= 128) { lab[n] = id; stack.push(n); }
      }
    }
    comps.push({ area, cy: sy / area / H });
  }
  const big = Math.max(0, ...comps.map((c) => c.area));
  const drop = comps.map((c) => c.area < big * keep && (!top || c.cy < 0.5));
  if (!drop.some(Boolean)) return full;
  // a mask of the islands that go (grown by a pixel so their soft edges go too), cut out of the picture
  const mask = mk(W, H);
  const mg = mask.getContext('2d') as Ctx;
  const md = mg.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const l = lab[i];
    if (!l || !drop[l - 1]) continue;
    const x = i % W, y = (i / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = (yy * W + xx) * 4;
      const lj = lab[yy * W + xx];
      if (lj && !drop[lj - 1]) continue; // never bite into a piece that stays
      md.data[j + 3] = 255;
    }
  }
  mg.putImageData(md, 0, 0);
  fg.globalCompositeOperation = 'destination-out';
  fg.drawImage(mask, 0, 0, full.width, full.height);
  fg.globalCompositeOperation = 'source-over';
  return full;
}

/** a copy of the picture on a canvas of its own, to draw on */
function own(mk: MakeCanvas, src: Source) {
  const c = mk(src.width, src.height);
  (c.getContext('2d') as Ctx).drawImage(src, 0, 0);
  return c;
}

/**
 * The inside of a chimney, painted into the flat black opening of a fireplace picture: courses of brick
 * going up into the dark, blackened with soot toward the top and in the corners, a faint warm glow from
 * the fire low down. Only the opening's own dark pixels are painted over (blended by how dark they are),
 * so the bricks framing it keep their edges.
 */
function paintFlue(mk: MakeCanvas, src: Source, rect: [number, number, number, number]) {
  const c = own(mk, src);
  const g = c.getContext('2d', { willReadFrequently: true }) as Ctx;
  const X = Math.round(rect[0] * c.width), Y = Math.round(rect[1] * c.height);
  const w = Math.round((rect[2] - rect[0]) * c.width), h = Math.round((rect[3] - rect[1]) * c.height);
  if (w < 4 || h < 4) return c;
  const t = mk(w, h);
  const f = t.getContext('2d', { willReadFrequently: true }) as Ctx;
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  f.fillStyle = '#0b0807'; // the mortar, and the dark between the bricks
  f.fillRect(0, 0, w, h);
  const rows = 9, bh = h / rows, bw = bh * 2.5, mortar = Math.max(2, bh * 0.07);
  for (let r = 0; r < rows + 1; r++) {
    const y = h - (r + 1) * bh; // laid from the bottom up
    const depth = 1 - Math.max(0, y + bh / 2) / h; // 0 at the bottom, 1 at the top
    for (let x = r % 2 ? -bw / 2 : 0; x < w; x += bw) {
      const mid = (x + bw / 2) / w;
      const side = 1 - 0.55 * Math.pow(Math.abs(mid - 0.5) * 2, 2); // the side walls fall into shadow
      const k = (0.72 - 0.4 * depth) * side * (0.82 + rnd() * 0.32);
      f.fillStyle = `rgb(${Math.round(155 * k)},${Math.round(92 * k)},${Math.round(72 * k)})`;
      f.fillRect(x + mortar / 2, y + mortar / 2, bw - mortar, bh - mortar);
      // a lit lower edge on each brick, as if the glow came from below
      f.fillStyle = `rgba(255,170,110,${(0.16 * (1 - depth) * side).toFixed(3)})`;
      f.fillRect(x + mortar / 2, y + bh - mortar / 2 - Math.max(1, bh * 0.06), bw - mortar, Math.max(1, bh * 0.06));
    }
  }
  // soot: heavier going up, smudged in streaks where the smoke runs
  const up = f.createLinearGradient(0, 0, 0, h);
  up.addColorStop(0, 'rgba(6,4,4,.78)'); up.addColorStop(0.4, 'rgba(8,6,5,.32)'); up.addColorStop(1, 'rgba(10,7,6,0)');
  f.fillStyle = up; f.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) {
    const sx = rnd() * w, sw = w * (0.04 + rnd() * 0.08), top = rnd() * h * 0.4;
    const st = f.createLinearGradient(0, top, 0, h);
    st.addColorStop(0, 'rgba(0,0,0,.35)'); st.addColorStop(1, 'rgba(0,0,0,0)');
    f.fillStyle = st; f.fillRect(sx - sw / 2, top, sw, h - top);
  }
  const sides = f.createLinearGradient(0, 0, w, 0);
  sides.addColorStop(0, 'rgba(0,0,0,.6)'); sides.addColorStop(0.16, 'rgba(0,0,0,0)');
  sides.addColorStop(0.84, 'rgba(0,0,0,0)'); sides.addColorStop(1, 'rgba(0,0,0,.6)');
  f.fillStyle = sides; f.fillRect(0, 0, w, h);
  const glow = f.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, h * 0.7);
  glow.addColorStop(0, 'rgba(255,140,60,.3)'); glow.addColorStop(1, 'rgba(255,140,60,0)');
  f.fillStyle = glow; f.fillRect(0, 0, w, h);

  const dst = g.getImageData(X, Y, w, h), pat = f.getImageData(0, 0, w, h).data, d = dst.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
    const k = Math.max(0, Math.min(1, (62 - lum) / 34)); // only the opening's black, not the brick frame
    if (!k) continue;
    for (let j = 0; j < 3; j++) d[i + j] = Math.round(d[i + j] + (pat[i + j] - d[i + j]) * k);
  }
  g.putImageData(dst, X, Y);
  return c;
}

export function cutCard(mk: MakeCanvas, src: Source, shape: Shape = {}): Cut {
  const { crop, disc, hole, flue, clean = false, trim = false } = shape;
  let img: Source =
    clean === 'main' ? despeckle(mk, src, 0.25) : clean === 'top' ? despeckle(mk, src, 0.01, true) : clean ? despeckle(mk, src) : src;
  if (flue) img = paintFlue(mk, img, flue);
  if (hole) {
    // a round piece taken out of the picture (its moon, which stands as a card of its own)
    const c = own(mk, img);
    const g = c.getContext('2d') as Ctx;
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(hole[0] * c.width, hole[1] * c.height, hole[2] * c.width, 0, Math.PI * 2); g.fill();
    img = c;
  }
  if (disc) {
    // a round paper disc cut from the picture (a full moon)
    const r = disc[2] * src.width, d = Math.round(r * 2);
    const c = mk(d, d);
    const g = c.getContext('2d') as Ctx;
    g.beginPath(); g.arc(d / 2, d / 2, d / 2 - 1, 0, Math.PI * 2); g.clip();
    g.drawImage(img, disc[0] * src.width - r, disc[1] * src.height - r, d, d, 0, 0, d, d);
    img = c;
  }
  const sx = crop ? Math.round(img.width * crop[0]) : 0;
  const sw = crop ? Math.round(img.width * (crop[1] - crop[0])) : img.width;
  // a card that stands on the page is cut off just below its lowest painted pixel, so its feet touch the
  // paper (a row of trees cut in half can leave a band of clear sky under the trees on one side)
  let srcH = img.height;
  if (trim) {
    const q = Math.min(1, 384 / Math.max(sw, img.height));
    const tw = Math.max(1, Math.round(sw * q)), th = Math.max(1, Math.round(img.height * q));
    const probe = mk(tw, th);
    const pg = probe.getContext('2d', { willReadFrequently: true }) as Ctx;
    pg.drawImage(img, sx, 0, sw, img.height, 0, 0, tw, th);
    const d = pg.getImageData(0, 0, tw, th).data;
    let low = th - 1;
    search: for (; low > 0; low--) for (let x = 0; x < tw; x++) if (d[(low * tw + x) * 4 + 3] > 96) break search;
    srcH = Math.min(img.height, Math.ceil(((low + 2) / th) * img.height));
  }
  const keep = srcH / img.height;
  const max = 2048;
  const k = Math.min(1, max / Math.max(sw, srcH));
  const iw = Math.round(sw * k), ih = Math.round(srcH * k);
  const border = Math.max(3, Math.round(Math.max(iw, ih) * 0.008));
  const pad = border + 2;
  const cw = iw + pad * 2, ch = ih + pad * 2;
  const tint = mk(cw, ch);
  const t = tint.getContext('2d') as Ctx;
  t.drawImage(img, sx, 0, sw, srcH, pad, pad, iw, ih);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = '#f4ead3';
  t.fillRect(0, 0, cw, ch);

  const front = mk(cw, ch);
  const f = front.getContext('2d') as Ctx;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) f.drawImage(tint, Math.cos(a) * border, Math.sin(a) * border);
  f.drawImage(img, sx, 0, sw, srcH, pad, pad, iw, ih);

  const sil = mk(cw, ch);
  const s = sil.getContext('2d') as Ctx;
  s.fillStyle = '#000'; s.fillRect(0, 0, cw, ch);
  const white = mk(cw, ch);
  const wc = white.getContext('2d') as Ctx;
  wc.drawImage(front, 0, 0);
  wc.globalCompositeOperation = 'source-in';
  wc.fillStyle = '#fff'; wc.fillRect(0, 0, cw, ch);
  s.drawImage(white, 0, 0);

  return { front, sil, aspect: cw / ch, padY: pad / ch, keep };
}
