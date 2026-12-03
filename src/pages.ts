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

function planks(c: CanvasRenderingContext2D, palette: string[], line: string, rows = 15) {
  const h = H / rows;
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i < 9; i++) {
      const w = 260, x = i * w + (j % 3) * 87;
      c.fillStyle = palette[(i * 7 + j * 3 + 21) % palette.length];
      c.fillRect(x + 1, j * h + 1, w - 2, h - 2);
    }
  }
  c.strokeStyle = line; c.lineWidth = 2;
  for (let j = 1; j < rows; j++) { c.beginPath(); c.moveTo(0, j * h); c.lineTo(W, j * h); c.stroke(); }
}

function rug(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, fill: string, border: string, fringe = '#efe1c2') {
  c.save();
  c.fillStyle = fringe;
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const x = cx + Math.cos(a) * (rx + 10), y = cy + Math.sin(a) * (ry + 8);
    c.fillRect(x - 1, y - 1, 3, 3);
  }
  c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = border; c.fill();
  c.beginPath(); c.ellipse(cx, cy, rx - 16, ry - 12, 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
  c.strokeStyle = 'rgba(255,240,215,.35)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, cy, rx - 34, ry - 26, 0, 0, Math.PI * 2); c.stroke();
  c.restore();
}

function snow(c: CanvasRenderingContext2D, night: boolean, r: () => number) {
  c.fillStyle = night ? '#d9e2ef' : '#eef2f7';
  c.fillRect(0, 0, W, H);
  // soft drifts
  for (let i = 0; i < 9; i++) {
    const y = 120 + i * 95, amp = 18 + r() * 20;
    c.beginPath(); c.moveTo(0, y);
    for (let x = 0; x <= W; x += 60) c.lineTo(x, y + Math.sin(x / 230 + i) * amp);
    c.lineTo(W, H); c.lineTo(0, H); c.closePath();
    c.fillStyle = i % 2 ? (night ? 'rgba(190,205,226,.35)' : 'rgba(214,225,238,.45)') : 'rgba(255,255,255,.55)';
    c.fill();
  }
  // a little sparkle
  for (let i = 0; i < 160; i++) { c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(r() * W, r() * H, 2, 2); }
}

function ground(c: CanvasRenderingContext2D, sp: Spread, r: () => number) {
  switch (sp.ground) {
    case 'parlour':
      planks(c, ['#6d7f93', '#75889c', '#66788c', '#7c8ea2'], 'rgba(40,52,66,.35)');
      rug(c, 1300, 560, 430, 230, '#b9453b', '#8f2c27');
      rug(c, 560, 760, 220, 110, '#4f7a55', '#3c5f42');
      break;
    case 'bedroom':
      planks(c, ['#b88a5c', '#c19466', '#ad8053', '#c99d6f'], 'rgba(90,55,25,.3)');
      // plaid rug under the bed
      c.save();
      c.translate(990, 330);
      for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) {
        c.fillStyle = (i + j) % 2 ? '#a73a34' : '#2f5a3f';
        c.fillRect(i * 52, j * 52, 52, 52);
      }
      c.strokeStyle = 'rgba(255,230,190,.35)'; c.lineWidth = 3; c.strokeRect(0, 0, 624, 364);
      c.restore();
      break;
    case 'hearth': {
      planks(c, ['#a8784e', '#b2835a', '#9d7046', '#ba8c62'], 'rgba(80,46,20,.3)');
      const cx = sp.id === 6 ? 650 : 960;
      c.beginPath(); c.ellipse(cx, 250, 430, 300, 0, 0, Math.PI); c.fillStyle = '#8f2c27'; c.fill();
      c.beginPath(); c.ellipse(cx, 250, 400, 272, 0, 0, Math.PI); c.fillStyle = '#b9453b'; c.fill();
      c.strokeStyle = 'rgba(255,230,190,.4)'; c.lineWidth = 3;
      c.beginPath(); c.ellipse(cx, 250, 360, 240, 0, 0, Math.PI); c.stroke();
      // hearth stones along the back
      for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#6b6667' : '#7a7476'; c.fillRect(cx - 360 + i * 80, 210, 78, 40); }
      break;
    }
    case 'roof':
      snow(c, true, r);
      // lane of cobbles between the houses
      for (let i = 0; i < 26; i++) {
        c.fillStyle = i % 2 ? '#b8bfc9' : '#c7cdd6';
        c.beginPath(); c.ellipse(820 + i * 40, 640 + Math.sin(i) * 26, 22, 12, 0.2, 0, Math.PI * 2); c.fill();
      }
      break;
    case 'snow':
    case 'snowNight':
      snow(c, sp.ground === 'snowNight', r);
      if (sp.id === 3) {
        // stepping-stone path from the door
        for (let i = 0; i < 9; i++) {
          c.fillStyle = i % 2 ? '#9fa5ad' : '#b3b8bf';
          c.beginPath(); c.ellipse(560 + i * 34, 560 + i * 40, 40, 20, 0.15, 0, Math.PI * 2); c.fill();
        }
      }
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
  c.fillStyle = 'rgba(236,200,120,.9)';
  c.font = 'italic 600 21px "Cormorant Garamond", Georgia, serif';
  const lines = [
    'Poem: Clement Clarke Moore, 1823 (public domain).',
    'Illustrations: original, created with Magnific.',
    'Narration: Tasleem Khan for LibriVox (public domain).',
    'Pop-up book engine adapted from “Illustrated History of',
    'Salsa Dance” by Takeshi Young / Salsa Vida (CC BY 4.0).',
  ];
  lines.forEach((l, i) => c.fillText(l, cx, 800 + i * 30));
  return canvas;
}
