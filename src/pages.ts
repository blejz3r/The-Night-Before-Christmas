import type { Spread } from './story';

/**
 * Printed spreads and cloth jackets, painted on canvas.
 * The page is flat paper: a double-ruled frame, one hand-cut ground shape, footer captions and fibres.
 * Approach adapted from "Illustrated History of Salsa Dance" by Takeshi Young / Salsa Vida (CC BY 4.0).
 */

const W = 1900, H = 1000; // logical spread size (both pages)

function path(c: CanvasRenderingContext2D, pts: number[][], fill?: string, stroke?: string, width = 1) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** the hand-cut outline every scene's ground is printed inside */
const OUTLINE = [[66, 70], [455, 56], [674, 80], [938, 58], [1255, 66], [1510, 54], [1830, 74], [1861, 239], [1844, 474], [1862, 704], [1811, 850], [1600, 880], [1380, 866], [1150, 900], [865, 874], [692, 892], [454, 890], [206, 861], [49, 830], [56, 584], [42, 336]];

// ---------------------------------------------------------------- the grounds, in cut paper and felt
// Every ground is built the way the pop-ups are made: layers of cardstock and felt, each cut by hand,
// each casting a soft shadow on the layer under it, with a little light catching its cut edge.

type G = CanvasRenderingContext2D;
/** shadow tints: warm under lamplight indoors, blue in the snow at night, lilac in daylight snow */
const INK = { warm: '48,28,10', night: '24,36,70', day: '74,84,124' };

let grainCv: HTMLCanvasElement | null = null;
/** cardstock tooth and fibres, laid over a whole ground at the end */
function grain(c: G, alpha: number) {
  if (!grainCv) {
    grainCv = document.createElement('canvas');
    grainCv.width = grainCv.height = 256;
    const g = grainCv.getContext('2d')!;
    const id = g.createImageData(256, 256);
    const r = seeded(51);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = r() * 255;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = 26;
    }
    g.putImageData(id, 0, 0);
    g.lineWidth = 0.8;
    for (let i = 0; i < 340; i++) {
      const x = r() * 256, y = r() * 256, a = r() * Math.PI;
      g.strokeStyle = r() > 0.5 ? 'rgba(40,25,10,.16)' : 'rgba(255,250,235,.22)';
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * 5 + 2, y + Math.sin(a) * 5 - 2, x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke();
    }
  }
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = c.createPattern(grainCv, 'repeat')!;
  c.fillRect(0, 0, W, H);
  c.restore();
}

/**
 * One piece of cut paper or felt: filled flat, casting a soft shadow (lift = how high it sits), with
 * light on its cut edge. `shape` adds the outline to the current path.
 */
function cut(c: G, shape: () => void, fill: string | CanvasGradient, ink: string, lift = 1, edge = 0.28) {
  c.save();
  c.shadowColor = `rgba(${ink},${Math.min(0.55, 0.3 + lift * 0.08)})`;
  c.shadowBlur = 4 + 7 * lift; c.shadowOffsetX = 1.2 * lift; c.shadowOffsetY = 2.6 * lift;
  c.beginPath(); shape(); c.fillStyle = fill; c.fill();
  c.restore();
  if (edge > 0) {
    c.save();
    c.beginPath(); shape(); c.clip();
    c.lineWidth = 3; c.strokeStyle = `rgba(255,248,228,${edge})`; c.stroke();
    c.restore();
  }
}

/** a hand-cut ellipse (or a half of one, open side up): the scissors wander a little */
function wobblyEllipse(c: G, cx: number, cy: number, rx: number, ry: number, r: () => number, half = false, j = 0.012) {
  const n = 64, a0 = half ? 0 : 0, a1 = half ? Math.PI : Math.PI * 2;
  const wob: number[] = [];
  for (let i = 0; i <= n; i++) wob.push(1 + (r() - 0.5) * j * 2);
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const x = cx + Math.cos(a) * rx * wob[i], y = cy + Math.sin(a) * ry * wob[i];
    if (i) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}

/** a running stitch along a shape */
function stitch(c: G, shape: () => void, color: string, width = 2.6, dash: [number, number] = [9, 7]) {
  c.save();
  c.setLineDash(dash); c.lineCap = 'round';
  c.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = width; c.translate(0.8, 1.2);
  c.beginPath(); shape(); c.stroke();
  c.translate(-0.8, -1.2);
  c.strokeStyle = color; c.beginPath(); shape(); c.stroke();
  c.restore();
}

/** felt fuzz inside a shape */
function fuzz(c: G, shape: () => void, r: () => number, x0: number, y0: number, x1: number, y1: number, n = 1400) {
  c.save();
  c.beginPath(); shape(); c.clip();
  c.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), a = r() * Math.PI * 2;
    c.strokeStyle = r() > 0.5 ? 'rgba(255,240,220,.09)' : 'rgba(30,10,0,.1)';
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4); c.stroke();
  }
  c.restore();
}

/**
 * A floor of cut-paper boards: strips of card in a few close tones laid with hairline gaps, each with
 * a pencilled grain, a knot here and there, and its top edge catching the light.
 */
function boards(c: G, r: () => number, tones: string[], gap: string, rows = 12, ink = INK.warm, herring = false) {
  c.fillStyle = gap; c.fillRect(0, 0, W, H);
  // each board is a quad cut by hand: its corners wander a pixel or two
  type Board = { pts: number[][]; tone: string; x: number; y: number; w: number; h: number; a: number; cx: number; cy: number };
  const list: Board[] = [];
  const add = (cx: number, cy: number, w: number, h: number, a: number) => {
    const j = () => (r() - 0.5) * 3;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + (x + j()) * ca - (y + j()) * sa, cy + (x + j()) * sa + (y + j()) * ca]);
    list.push({ pts, tone: tones[Math.floor(r() * tones.length)], x: -w / 2, y: -h / 2, w, h, a, cx, cy });
  };
  if (!herring) {
    const h = H / rows;
    for (let j = 0; j < rows; j++) {
      let x = -r() * 300;
      while (x < W) {
        const w = 230 + r() * 260;
        add(x + w / 2, j * h + h / 2, w - 5, h - 5, (r() - 0.5) * 0.004);
        x += w;
      }
    }
  } else {
    // herringbone: pairs of boards (one along, one across) repeated on the lattice (T,T) and (L,-L),
    // the whole floor turned 45 degrees so the zig-zag runs up the page
    const L = 156, T = 52, th = Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
    const R = Math.hypot(W, H) / 2 + L, ox = W / 2, oy = H / 2;
    const place = (u: number, v: number, w: number, h: number, a: number) => {
      if (Math.hypot(u, v) > R) return;
      add(ox + u * ct - v * st, oy + u * st + v * ct, w - 5, h - 5, th + a);
    };
    for (let i = -70; i <= 70; i++) for (let j = -16; j <= 16; j++) {
      const u = i * T + j * L, v = i * T - j * L;
      place(u + L / 2, v + T / 2, L, T, 0);
      place(u + T / 2, v + T + L / 2, L, T, Math.PI / 2);
    }
  }
  const poly = (b: Board) => { b.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
  // one pass for every board's shadow on the floor beneath, then each board in its own tone
  c.save();
  c.shadowColor = `rgba(${ink},.55)`; c.shadowBlur = 6; c.shadowOffsetX = 1; c.shadowOffsetY = 2.6;
  c.beginPath(); list.forEach(poly);
  c.fillStyle = tones[0]; c.fill();
  c.restore();
  for (const b of list) {
    c.save();
    c.beginPath(); poly(b); c.clip();
    c.fillStyle = b.tone; c.fill();
    // a little lighter or darker, board by board, and a soft roll of light across each
    const v = (r() - 0.5) * 0.16;
    c.fillStyle = v > 0 ? `rgba(255,236,205,${v})` : `rgba(30,14,2,${-v})`; c.fill();
    c.translate(b.cx, b.cy); c.rotate(b.a);
    const g = c.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, 'rgba(255,240,215,.18)'); g.addColorStop(0.45, 'rgba(255,240,215,0)'); g.addColorStop(1, 'rgba(40,20,5,.14)');
    c.fillStyle = g; c.fillRect(b.x, b.y, b.w, b.h);
    // pencilled grain
    c.lineWidth = 1.1;
    for (let k = 0; k < 3; k++) {
      const yy = b.y + b.h * (0.22 + 0.28 * k) + (r() - 0.5) * 6, ph = r() * 6;
      c.strokeStyle = `rgba(50,25,8,${0.12 + r() * 0.1})`;
      c.beginPath();
      for (let xx = b.x; xx <= b.x + b.w; xx += 16) c.lineTo(xx, yy + Math.sin(xx / 55 + ph) * 2.6);
      c.stroke();
    }
    if (r() < 0.18) {
      const kx = b.x + b.w * (0.2 + r() * 0.6), ky = b.y + b.h * 0.5;
      c.strokeStyle = 'rgba(50,25,8,.26)';
      c.beginPath(); c.ellipse(kx, ky, 10, 5, 0, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.ellipse(kx, ky, 4.5, 2.2, 0, 0, Math.PI * 2); c.stroke();
    }
    // the lamp side of each strip catches the light
    c.fillStyle = 'rgba(255,244,220,.28)'; c.fillRect(b.x, b.y, b.w, 1.8);
    c.restore();
  }
}

/** a felt rug: a darker felt border, the field, an inner band, running stitches, felt fuzz */
function feltRug(c: G, r: () => number, cx: number, cy: number, rx: number, ry: number, col: { field: string; border: string; band: string; thread: string }, half = false, ink = INK.warm) {
  const shape = (i: number) => () => wobblyEllipse(c, cx, cy, rx - i, ry - i * (ry / rx), seeded(7 + (cx | 0)), half);
  cut(c, shape(0), col.border, ink, 1.3, 0.18);
  cut(c, shape(18), col.field, ink, 0.55, 0.16);
  cut(c, shape(rx * 0.3), col.band, ink, 0.5, 0.14);
  cut(c, shape(rx * 0.3 + 14), col.field, ink, 0.35, 0.1);
  stitch(c, shape(9), col.thread);
  stitch(c, shape(30), col.thread);
  stitch(c, shape(rx * 0.3 + 7), col.thread, 2.2, [7, 6]);
  fuzz(c, shape(0), r, cx - rx, cy - (half ? 0 : ry), cx + rx, cy + ry, Math.round(rx * ry * 0.012));
  // a fringe of loose threads at both ends
  if (!half) {
    c.save();
    c.lineCap = 'round';
    for (const side of [-1, 1]) for (let k = -16; k <= 16; k++) {
      const a = (side > 0 ? 0 : Math.PI) + k * 0.022, x = cx + Math.cos(a) * (rx - 3), y = cy + Math.sin(a) * (ry - 2);
      const len = 15 + r() * 5, bend = (r() - 0.5) * 4;
      for (const [col2, dx, lw] of [['rgba(0,0,0,.25)', 1.2, 2.6], [col.thread, 0, 1.8]] as const) {
        c.strokeStyle = col2; c.lineWidth = lw;
        c.beginPath(); c.moveTo(x + dx, y + dx);
        c.quadraticCurveTo(x + Math.cos(a) * len * 0.6 + bend + dx, y + Math.sin(a) * len * 0.6 + bend + dx, x + Math.cos(a) * len + dx, y + Math.sin(a) * len + bend * 1.5 + dx);
        c.stroke();
      }
    }
    c.restore();
  }
}

/** a round braided rag rug: rings of twisted cloth strips */
function ragRug(c: G, r: () => number, cx: number, cy: number, rx: number, ry: number, rings: string[], ink = INK.warm) {
  cut(c, () => c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2), rings[0], ink, 1.2, 0);
  const n = 9;
  for (let i = 0; i < n; i++) {
    const k = 1 - i / n, w = (rx / n) * 1.02;
    const ex = rx * k - w / 2, ey = ry * k - (w / 2) * (ry / rx);
    if (ex <= 0 || ey <= 0) break;
    c.save();
    c.lineWidth = w; c.strokeStyle = rings[i % rings.length];
    c.beginPath(); c.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2); c.stroke();
    // the braid: slanted twists, light and dark
    c.setLineDash([7, 9]); c.lineWidth = w * 0.7;
    c.strokeStyle = 'rgba(30,12,2,.22)'; c.lineDashOffset = i * 5;
    c.beginPath(); c.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,240,220,.16)'; c.lineDashOffset = i * 5 + 8; c.lineWidth = w * 0.35;
    c.beginPath(); c.ellipse(cx, cy, ex - w * 0.12, ey - w * 0.12 * (ry / rx), 0, 0, Math.PI * 2); c.stroke();
    c.restore();
  }
  fuzz(c, () => c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2), r, cx - rx, cy - ry, cx + rx, cy + ry, 900);
}

/** a patchwork quilt laid on the floor: felt squares, each stitched round, bound in red */
function quilt(c: G, r: () => number, x: number, y: number, cols: number, rowsN: number, s: number, palette: string[], ink = INK.warm) {
  const w = cols * s, h = rowsN * s;
  cut(c, () => c.rect(x - 14, y - 14, w + 28, h + 28), '#8e2b29', ink, 1.3, 0.2);
  c.fillStyle = '#5a1f1c'; c.fillRect(x - 2, y - 2, w + 4, h + 4);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rowsN; j++) {
    const px = x + i * s, py = y + j * s;
    const col = palette[(i * 3 + j * 5 + ((i * j) % 3)) % palette.length];
    cut(c, () => c.rect(px + 2, py + 2, s - 4, s - 4), col, ink, 0.25, 0.12);
    if ((i + j) % 4 === 0) {
      // a felt heart or star appliquéd on every fourth patch
      c.save(); c.translate(px + s / 2, py + s / 2);
      cut(c, () => { for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? s * 0.12 : s * 0.28; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); }, '#f1e2bd', ink, 0.3, 0.1);
      c.restore();
    }
  }
  stitch(c, () => { for (let i = 0; i < cols; i++) for (let j = 0; j < rowsN; j++) c.rect(x + i * s + 7, y + j * s + 7, s - 14, s - 14); }, 'rgba(250,236,205,.7)', 1.6, [5, 5]);
  fuzz(c, () => c.rect(x, y, w, h), r, x, y, x + w, y + h, 1200);
}

/** hearth stones: a row of slate and sandstone cut from card */
function hearthStones(c: G, r: () => number, cx: number, y: number, n: number, ink = INK.warm) {
  const tones = ['#6f6a6b', '#7d7778', '#8a7f74', '#676264'];
  const w = 84;
  for (let i = 0; i < n; i++) {
    const x = cx - (n * w) / 2 + i * w + (r() - 0.5) * 3;
    const hh = 38 + r() * 8;
    cut(c, () => c.roundRect(x + 2, y - hh / 2, w - 5, hh, 7), tones[i % tones.length], ink, 0.9, 0.24);
  }
}

/** snow in layers of cut paper: drifts from the back of the page to the front, each a little whiter */
function drifts(c: G, r: () => number, night: boolean, n = 8, y0 = 70) {
  const ink = night ? INK.night : INK.day;
  const back = night ? [196, 208, 228] : [222, 228, 240], front = night ? [238, 243, 251] : [255, 255, 255];
  c.fillStyle = `rgb(${back.join(',')})`; c.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = y0 + ((H - y0) * (i + 0.6)) / (n + 0.4);
    const amp = 14 + r() * 22, f1 = 160 + r() * 140, f2 = 60 + r() * 50, p1 = r() * 9, p2 = r() * 9;
    const col = back.map((b, k) => Math.round(b + (front[k] - b) * t));
    const shape = () => {
      c.moveTo(-20, H + 20);
      for (let x = -20; x <= W + 20; x += 14) c.lineTo(x, y - amp * Math.sin(x / f1 + p1) - amp * 0.35 * Math.sin(x / f2 + p2));
      c.lineTo(W + 20, H + 20); c.closePath();
    };
    // the drift's crest throws its shadow back onto the drift behind it
    c.save();
    c.shadowColor = `rgba(${ink},.26)`; c.shadowBlur = 14; c.shadowOffsetY = -4;
    c.beginPath(); shape(); c.fillStyle = `rgb(${col.join(',')})`; c.fill();
    c.restore();
    c.save(); c.beginPath(); shape(); c.clip();
    c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,.75)'; c.stroke();
    c.restore();
  }
}

/** paper snowflakes and a few punched stars, scattered on the snow */
function flakes(c: G, r: () => number, n: number, ink: string, avoid?: (x: number, y: number) => boolean) {
  for (let i = 0; i < n; i++) {
    const x = 60 + r() * (W - 120), y = 120 + r() * (H - 220);
    if (avoid?.(x, y)) continue;
    const s = 5 + r() * 9;
    c.save(); c.translate(x, y); c.rotate(r());
    cut(c, () => { for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6, rr = k % 2 ? s * 0.38 : s; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); }, '#ffffff', ink, 0.3, 0);
    c.restore();
  }
}

/** a frozen pond: pale ice set into the snow, a lip of snow over its edge, skate marks */
function pond(c: G, r: () => number, cx: number, cy: number, rx: number, ry: number, ink: string) {
  const g = c.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  g.addColorStop(0, '#a9c3dc'); g.addColorStop(0.5, '#c9dbec'); g.addColorStop(1, '#9cb8d4');
  c.save(); c.beginPath(); wobblyEllipse(c, cx, cy, rx, ry, seeded(3)); c.fillStyle = g; c.fill();
  c.clip();
  // the snow lip shades the ice just inside its edge
  c.shadowColor = `rgba(${ink},.45)`; c.shadowBlur = 16; c.shadowOffsetY = 6;
  c.lineWidth = 26; c.strokeStyle = '#eef3fa';
  c.beginPath(); wobblyEllipse(c, cx, cy, rx + 12, ry + 12, seeded(3)); c.stroke();
  c.shadowColor = 'transparent';
  c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.7)';
  for (let k = 0; k < 5; k++) {
    c.beginPath();
    const a = r() * Math.PI * 2, rr = 0.3 + r() * 0.4;
    c.ellipse(cx + (r() - 0.5) * rx * 0.6, cy + (r() - 0.5) * ry * 0.5, rx * rr, ry * rr * 0.7, a * 0.2, a, a + 2.4 + r() * 2);
    c.stroke();
  }
  c.restore();
  stitch(c, () => wobblyEllipse(c, cx, cy, rx + 4, ry + 4, seeded(3)), 'rgba(255,255,255,.85)', 2.4, [8, 7]);
}

/** two runner tracks pressed into the snow, curving along a path */
function tracks(c: G, ctrl: number[][], ink: string) {
  // a smooth curve through the given points
  const pts: number[][] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let t = 0; t < 1; t += 0.1) {
      const t2 = t * t, t3 = t2 * t;
      pts.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  pts.push(ctrl[ctrl.length - 1]);
  for (const off of [-13, 13]) {
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    const line = () => {
      c.beginPath();
      pts.forEach(([x, y], i) => {
        const [nx, ny] = pts[Math.min(pts.length - 1, i + 1)], [px, py] = pts[Math.max(0, i - 1)];
        const dx = nx - px, dy = ny - py, l = Math.hypot(dx, dy) || 1;
        const X = x - (dy / l) * off, Y = y + (dx / l) * off;
        if (i) c.lineTo(X, Y); else c.moveTo(X, Y);
      });
    };
    c.strokeStyle = `rgba(${ink},.3)`; c.lineWidth = 7; line(); c.stroke();
    c.translate(0, 2.5); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3; line(); c.stroke();
    c.restore();
  }
}

/** a line of boot prints pressed into the snow along a path, left and right feet in turn */
function footprints(c: G, ctrl: number[][], ink: string, step = 30) {
  let side = 1;
  for (let i = 0; i < ctrl.length - 1; i++) {
    const [x0, y0] = ctrl[i], [x1, y1] = ctrl[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(y1 - y0, x1 - x0);
    for (let d = 0; d < len; d += step) {
      const t = d / len, x = x0 + (x1 - x0) * t - Math.sin(ang) * 9 * side, y = y0 + (y1 - y0) * t + Math.cos(ang) * 9 * side;
      c.save(); c.translate(x, y); c.rotate(ang);
      // the hollow of the print (a soft shadow inside) and the packed-snow lip catching the light below it
      c.fillStyle = `rgba(${ink},.2)`;
      c.beginPath(); c.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(-11, 0, 5, 4, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.6;
      c.beginPath(); c.ellipse(0.5, 1.2, 9, 5, 0, 0.2, Math.PI - 0.2); c.stroke();
      c.restore();
      side = -side;
    }
  }
}

/** a snow-dusted bush seen from above: a cluster of cut green paper with snow on its crown */
function bush(c: G, r: () => number, x: number, y: number, s: number, ink: string) {
  const greens = ['#2f5f42', '#3a6e4d', '#285238'];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + r(), d = k ? s * 0.45 : 0;
    cut(c, () => c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, s * (0.42 + r() * 0.12), 0, Math.PI * 2), greens[k % 3], ink, 0.7, 0.2);
  }
  for (let k = 0; k < 4; k++) {
    const a = r() * Math.PI * 2, d = r() * s * 0.4;
    cut(c, () => wobblyEllipse(c, x + Math.cos(a) * d, y - s * 0.12 + Math.sin(a) * d * 0.5, s * 0.3, s * 0.17, seeded(k + (x | 0)), false, 0.08), '#f4f7fc', ink, 0.3, 0);
  }
  // a few red berries
  for (let k = 0; k < 3; k++) cut(c, () => c.arc(x + (r() - 0.5) * s, y + (r() - 0.2) * s * 0.5, 4, 0, Math.PI * 2), '#b3202d', ink, 0.3, 0.3);
}

/** paper cobbles for the lane between the houses */
function cobbles(c: G, r: () => number, pts: number[][], ink: string) {
  const tones = ['#aeb5c1', '#bcc2cc', '#9fa7b4', '#c7ccd5'];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    for (let t = 0; t < 1; t += 0.2) {
      for (const side of [-1, 0, 1]) {
        const x = x0 + (x1 - x0) * t + side * 26 + (r() - 0.5) * 8, y = y0 + (y1 - y0) * t + side * 10 + (r() - 0.5) * 6;
        c.save(); c.translate(x, y); c.rotate((r() - 0.5) * 0.6);
        cut(c, () => c.roundRect(-17, -10, 34, 20, 8), tones[Math.floor(r() * tones.length)], ink, 0.5, 0.3);
        c.restore();
      }
    }
  }
}

/** a garland of felt holly along the front of the page: leaves, berries and a stitched ribbon */
function holly(c: G, r: () => number, x0: number, x1: number, y: number, ink = INK.night) {
  stitch(c, () => { c.moveTo(x0, y); for (let x = x0; x <= x1; x += 20) c.lineTo(x, y + Math.sin(x / 70) * 9); }, 'rgba(160,30,40,.9)', 4, [14, 6]);
  for (let x = x0; x <= x1; x += 46 + r() * 16) {
    const yy = y + Math.sin(x / 70) * 9;
    for (const s of [-1, 1]) {
      const a = s * (0.5 + r() * 0.5) + (r() - 0.5) * 0.3;
      c.save(); c.translate(x, yy); c.rotate(a);
      const leaf = () => {
        c.moveTo(0, 0);
        for (let k = 0; k <= 6; k++) c.lineTo(k * 7, -10 - (k % 2 ? 6 : 0) + k * 0.6);
        c.lineTo(48, 0);
        for (let k = 6; k >= 0; k--) c.lineTo(k * 7, 10 + (k % 2 ? 6 : 0) - k * 0.6);
        c.closePath();
      };
      cut(c, leaf, r() > 0.5 ? '#2f6b43' : '#28583a', ink, 0.6, 0.2);
      c.strokeStyle = 'rgba(200,230,190,.35)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(4, 0); c.lineTo(44, 0); c.stroke();
      c.restore();
    }
    for (let k = 0; k < 3; k++) cut(c, () => c.arc(x + (k - 1) * 8, yy - 4 + (k % 2) * 7, 6.5, 0, Math.PI * 2), '#b3202d', ink, 0.5, 0.35);
  }
}

function ground(c: G, sp: Spread, r: () => number) {
  switch (sp.ground) {
    case 'parlour': {
      // walnut boards, a big red felt rug under the armchair, a small green one, the hearth in front of the fire
      boards(c, r, ['#7c4f31', '#86593a', '#72482b', '#8d6041'], '#3c2414');
      hearthStones(c, r, 590, 300, 6);
      feltRug(c, r, 1330, 560, 420, 225, { field: '#b4403a', border: '#7f2622', band: '#d9b25a', thread: '#f3e3be' });
      feltRug(c, r, 560, 740, 215, 108, { field: '#4c7a55', border: '#33573c', band: '#c64b3f', thread: '#f3e3be' });
      grain(c, 0.55);
      break;
    }
    case 'bedroom':
      // honey pine boards and a patchwork quilt rug under the bed
      boards(c, r, ['#c79b69', '#cfa676', '#bd905f', '#d6ae80'], '#6e4a2a', 13);
      quilt(c, r, 990, 330, 12, 7, 52, ['#a73a34', '#2f5a3f', '#e8d6ab', '#c58a2e', '#7e2a2a', '#3f6e4c', '#d26b52']);
      grain(c, 0.5);
      break;
    case 'hearth': {
      if (sp.id === 7) {
        // a honey herringbone parquet and a braided rag rug where Santa stands
        boards(c, r, ['#b98957', '#c29262', '#ad7d4d', '#c99c6c'], '#5a3a1e', 12, INK.warm, true);
        ragRug(c, r, 1380, 560, 400, 215, ['#8f2c27', '#c9a35a', '#3f6b4a', '#b9453b', '#e5d3a6', '#2f5a3f']);
        feltRug(c, r, 520, 560, 200, 105, { field: '#c9a35a', border: '#8a6a2c', band: '#8f2c27', thread: '#fbefd0' });
      } else if (sp.id === 8) {
        // darker cherry boards and a green felt hearth rug at the fireplace on the right
        boards(c, r, ['#8a4f35', '#94593d', '#7f472f', '#9b6245'], '#3a1d10', 12);
        hearthStones(c, r, 1405, 335, 8);
        feltRug(c, r, 1405, 355, 420, 290, { field: '#3f6b4a', border: '#2a4a33', band: '#b9453b', thread: '#f3e3be' }, true);
      } else {
        // oak boards and a red felt hearth rug before the fireplace on the left
        boards(c, r, ['#a8784e', '#b2835a', '#9d7046', '#ba8c62'], '#4e2f17', 12);
        hearthStones(c, r, 600, 250, 9);
        feltRug(c, r, 600, 270, 430, 300, { field: '#b9453b', border: '#8f2c27', band: '#d9b25a', thread: '#f3e3be' }, true);
      }
      grain(c, 0.5);
      break;
    }
    case 'roof':
      drifts(c, r, true, 8);
      cobbles(c, r, [[820, 640], [1100, 610], [1380, 660], [1640, 630], [1860, 660]], INK.night);
      // the narrator's boot prints, from the front of the yard up to the porch, and the runners of a sled
      // drawn in from the right to where the sack of toys is set down
      footprints(c, [[430, 905], [470, 780], [560, 650], [610, 520]], INK.night);
      tracks(c, [[1880, 905], [1700, 870], [1520, 820], [1330, 790]], INK.night);
      flakes(c, r, 40, INK.night, (x, y) => y > 480 && x > 380 && x < 680);
      grain(c, 0.45);
      break;
    case 'snow':
      drifts(c, r, false, 8);
      if (sp.id === 3) {
        // stepping stones from the foot of the porch steps (the steps sit right of the house card's middle,
        // x = -2.0, at its base z = -0.55), curving out toward the reader and across the lawn to the snowman
        const P0 = [640, 452], P1 = [672, 760], P2 = [1260, 640];
        for (let i = 0; i < 13; i++) {
          const t = i / 12, u = 1 - t;
          const x = u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0] + Math.sin(i * 2.3) * 6;
          const y = u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1] + Math.cos(i * 1.7) * 4;
          cut(c, () => wobblyEllipse(c, x, y, 34, 17, seeded(i + 20)), i % 2 ? '#a3a9b3' : '#b6bbc4', INK.day, 0.6, 0.35);
        }
      }
      for (const [x, y, sz] of [[180, 760, 44], [1020, 760, 40], [1760, 520, 38]]) bush(c, r, x, y, sz, INK.day);
      flakes(c, r, 46, INK.day);
      grain(c, 0.4);
      break;
    case 'snowNight':
      drifts(c, r, true, 9);
      if (sp.id === 4) {
        // the front of the page under the moon: a frozen pond and the sleigh's tracks curving in from the right
        pond(c, r, 560, 720, 230, 95, INK.night);
        tracks(c, [[1890, 880], [1700, 820], [1520, 740], [1340, 680], [1150, 650]], INK.night);
        for (const [x, y, sz] of [[300, 640, 46], [820, 640, 38], [770, 820, 42], [1180, 820, 40], [1600, 640, 36]]) bush(c, r, x, y, sz, INK.night);
        flakes(c, r, 60, INK.night, (x, y) => Math.hypot((x - 560) / 250, (y - 720) / 115) < 1);
      } else {
        // the last page: holly along its front edge, tracks running off toward the sky (the closing words
        // are printed on the right page, so the snow there is left quiet)
        tracks(c, [[110, 780], [330, 720], [560, 650], [740, 570], [860, 480]], INK.night);
        // boot prints from the cottage door out to the front of the page (someone stepped out to watch him go)
        footprints(c, [[600, 690], [640, 760], [720, 820]], INK.night);
        holly(c, r, 90, 880, 868);
        holly(c, r, 1020, 1810, 868);
        flakes(c, r, 34, INK.night, (x, y) => x > 960 && y > 380);
      }
      grain(c, 0.45);
      break;
  }
}

/** one printed spread (both pages) as a canvas: texture u 0..1 spans the left page then the right */
export function paintSpread(sp: Spread, index: number, total: number, k = 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1520 * k; canvas.height = 800 * k;
  const c = canvas.getContext('2d')!;
  c.scale(canvas.width / W, canvas.height / H);
  const r = seeded(932 + index);

  c.fillStyle = '#efe0b8'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#a99670'; c.lineWidth = 1.7;
  c.strokeRect(25, 23, W - 50, H - 46); c.strokeRect(34, 32, W - 68, H - 64);

  path(c, OUTLINE, '#cdbb92');
  c.save(); c.clip();
  ground(c, sp, r);
  c.restore();
  // a crisp cut edge around the printed ground
  path(c, OUTLINE, undefined, 'rgba(70,50,25,.35)', 2.5);

  // the gutter
  const g = c.createLinearGradient(W * 0.465, 0, W * 0.535, 0);
  for (const [t, a] of [[0, 0], [0.38, 0.04], [0.49, 0.2], [0.5, 0.37], [0.52, 0.1], [0.7, 0.035], [1, 0]]) g.addColorStop(t, `rgba(97,73,40,${a})`);
  c.fillStyle = g; c.fillRect(W * 0.465, 24, W * 0.07, H - 50);

  // footer captions
  c.fillStyle = '#605e49'; c.textBaseline = 'middle';
  c.font = 'italic 26px "IM Fell English", Georgia, serif';
  c.fillText(sp.title, 75, 937, W * 0.44);
  c.textAlign = 'right';
  // the running foot in the book's own face, letterspaced capitals as on a printed page
  c.font = '19px "IM Fell English", Georgia, serif';
  (c as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '2.5px';
  c.fillText(`’TWAS THE NIGHT BEFORE CHRISTMAS  ·  ${index + 1} / ${total}`, W - 75, 938, W * 0.44);
  (c as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';

  // paper fibres
  for (let i = 0; i < 22000; i++) {
    c.fillStyle = r() > 0.5 ? 'rgba(65,53,30,.065)' : 'rgba(255,253,216,.17)';
    c.fillRect(r() * W, r() * H, 1 + r() * 2, 1);
  }
  return canvas;
}

function cloth(c: CanvasRenderingContext2D, w: number, h: number) {
  const g = c.createRadialGradient(w * 0.3, h * 0.2, 10, w * 0.5, h * 0.5, w);
  g.addColorStop(0, '#ad2b3b'); g.addColorStop(0.55, '#7f1b27'); g.addColorStop(1, '#5b0f1a');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const r = seeded(7);
  for (let y = 0; y < h; y += 3) { c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 3) { c.fillStyle = 'rgba(255,255,255,.035)'; c.fillRect(x, 0, 1, h); }
  for (let i = 0; i < 9000; i++) { c.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.08)' : 'rgba(255,200,200,.05)'; c.fillRect(r() * w, r() * h, 2, 1); }
}

function gold(c: CanvasRenderingContext2D, x0: number, x1: number) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  [['#8b6322', 0], ['#f2d684', 0.18], ['#c4952f', 0.36], ['#fff0b0', 0.5], ['#b88a2c', 0.68], ['#f0d27c', 0.84], ['#9a6f25', 1]]
    .forEach(([col, t]) => g.addColorStop(t as number, col as string));
  return g;
}

function star(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string | CanvasGradient) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r;
    c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  c.closePath(); c.fillStyle = fill; c.fill();
}

function frame(c: CanvasRenderingContext2D, w: number, h: number, spineLeft: boolean) {
  const inset = w * 0.07, spine = w * 0.11;
  const x0 = spineLeft ? spine : inset, x1 = spineLeft ? w - inset : w - spine;
  c.strokeStyle = 'rgba(232,192,104,.65)'; c.lineWidth = 3;
  c.strokeRect(x0, h * 0.06, x1 - x0, h * 0.88);
  c.strokeStyle = 'rgba(232,192,104,.3)'; c.lineWidth = 2;
  c.strokeRect(x0 + 10, h * 0.06 + 10, x1 - x0 - 20, h * 0.88 - 20);
  // spine groove
  const gx = spineLeft ? 0 : w - w * 0.07;
  const g = c.createLinearGradient(gx, 0, gx + w * 0.07, 0);
  const stops = spineLeft ? [[0, 'rgba(0,0,0,.55)'], [0.4, 'rgba(0,0,0,.05)'], [0.55, 'rgba(255,255,255,.1)'], [1, 'rgba(0,0,0,0)']] : [[0, 'rgba(0,0,0,0)'], [0.45, 'rgba(255,255,255,.1)'], [0.6, 'rgba(0,0,0,.05)'], [1, 'rgba(0,0,0,.55)']];
  stops.forEach(([t, col]) => g.addColorStop(t as number, col as string));
  c.fillStyle = g; c.fillRect(gx, 0, w * 0.07, h);
  return (x0 + x1) / 2;
}

function emboss(c: CanvasRenderingContext2D, draw: () => void) {
  c.save(); c.shadowColor = 'rgba(40,0,0,.75)'; c.shadowOffsetY = 2; c.shadowBlur = 1; draw(); c.restore();
}

/** front jacket: spine on its left */
export function paintFrontCover(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = 900, h = 1000;
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  cloth(c, w, h);
  const cx = frame(c, w, h, true);
  const g = gold(c, cx - 300, cx + 300);
  emboss(c, () => star(c, cx, 330, 34, g));
  c.textAlign = 'center'; c.textBaseline = 'middle';
  emboss(c, () => {
    c.fillStyle = g;
    c.font = '74px "IM Fell English", Georgia, serif';
    c.fillText('’Twas the Night', cx, 450);
    c.fillText('Before Christmas', cx, 540);
  });
  emboss(c, () => { c.fillStyle = g; c.fillRect(cx - 150, 612, 300, 2); });
  emboss(c, () => { c.fillStyle = g; c.font = 'italic 600 34px "Cormorant Garamond", Georgia, serif'; c.fillText('Clement Clarke Moore  ·  1823', cx, 670); });
  return canvas;
}

/**
 * Front jacket from the cover artwork (public/covers/front.webp, the cover centred on a light ground).
 * The art is narrower than the board (0.72 against 0.9 wide-to-tall), so it is trimmed a little top and
 * bottom (outside its gold frame), widened 8%, and its outermost edge is mirrored into the last few
 * percent at each side. Then the spine shading goes on, as on the printed jacket.
 */
export function paintFrontCoverArt(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = 900, h = 1000;
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  // the cover's place in the picture, as fractions (measured on the 2000 x 1125 artwork)
  const sx = img.width * (669 / 2000), sw = img.width * (662 / 2000);
  const sy = img.height * ((100 + 40) / 1125), sh = img.height * ((925 - 80) / 1125);
  const inner = Math.round(w * 0.94), m = Math.round((w - inner) / 2);
  c.drawImage(img, sx, sy, sw, sh, m, 0, inner, h);
  // mirror the outer edge into the side margins
  c.save(); c.translate(m, 0); c.scale(-1, 1); c.drawImage(canvas, m, 0, m, h, 0, 0, m, h); c.restore();
  c.save(); c.translate(w, 0); c.scale(-1, 1); c.drawImage(canvas, w - 2 * m, 0, m, h, 0, 0, m, h); c.restore();
  // spine groove on the left
  const g = c.createLinearGradient(0, 0, w * 0.07, 0);
  [[0, 'rgba(0,0,0,.55)'], [0.4, 'rgba(0,0,0,.05)'], [0.55, 'rgba(255,255,255,.1)'], [1, 'rgba(0,0,0,0)']]
    .forEach(([t, col]) => g.addColorStop(t as number, col as string));
  c.fillStyle = g; c.fillRect(0, 0, w * 0.07, h);
  return canvas;
}

/** back jacket: spine on its right */
export function paintBackCover(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = 900, h = 1000;
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  cloth(c, w, h);
  const cx = frame(c, w, h, false);
  const g = gold(c, cx - 300, cx + 300);
  emboss(c, () => star(c, cx, 300, 30, g));
  c.textAlign = 'center'; c.textBaseline = 'middle';
  emboss(c, () => { c.fillStyle = g; c.font = 'italic 96px "IM Fell English", Georgia, serif'; c.fillText('The End', cx, 420); });
  emboss(c, () => { c.fillStyle = g; c.fillRect(cx - 120, 490, 240, 2); });
  // credits: a bold heading for each, its detail in italic beside it; a detail's second line sits under it
  const credits: [string, ...string[]][] = [
    ['Poem', 'Clement Clarke Moore, 1823'],
    ['Illustrations', 'custom artwork for this book'],
    ['Narration', 'Tasleem Khan for LibriVox'],
    ['Sound effects', 'Kenney and BigSoundBank (CC0)'],
    ['Pop-up engine', 'adapted from “Illustrated History of Salsa Dance”', 'by Takeshi Young / Salsa Vida (CC BY 4.0)'],
  ];
  const bold = '700 26px "Cormorant Garamond", Georgia, serif';
  const italic = 'italic 600 26px "Cormorant Garamond", Georgia, serif';
  c.textAlign = 'left';
  let y = 650;
  for (const [head, ...detail] of credits) {
    c.font = bold;
    const hw = c.measureText(`${head}: `).width;
    c.font = italic;
    const x = cx - (hw + c.measureText(detail[0]).width) / 2;
    c.fillStyle = '#f6dc9a'; c.font = bold; c.fillText(`${head}:`, x, y);
    c.fillStyle = 'rgba(236,200,120,.88)'; c.font = italic; c.fillText(detail[0], x + hw, y);
    c.textAlign = 'center';
    for (const more of detail.slice(1)) { y += 32; c.fillText(more, cx, y); }
    c.textAlign = 'left';
    y += 44;
  }
  return canvas;
}
