// Extra pop-up pieces derived from the original art:
//  - cutouts made with Magnific background removal / segmentation (bed, fireplaces), from ../_crops
//  - paper-disc moons cut from each night-sky background
import sharp from 'sharp';
import { readdirSync } from 'node:fs';
const crops = process.argv[2] ?? '../_crops';
const zip = process.argv[3] ?? '../_zip';
const out = 'public/scenes';
for (const [file, dest] of [['s2-bed-cut', 's2/s2-bed'], ['s6-fireplace-cut', 's6/s6-fireplace'], ['s7-fireplace-cut', 's7/s7-fireplace']]) {
  await sharp(`${crops}/${file}.png`).trim().webp({ quality: 86, alphaQuality: 95 }).toFile(`${out}/${dest}.webp`);
}
const bg = (n) => `${zip}/` + readdirSync(zip).find((f) => f.includes(`s${n}-bg_`));
// moon centre and radius, in the 1024 x 576 background
const moons = { 3: [773, 111, 60], 5: [760, 118, 87], 8: [666, 97, 144] };
for (const [n, [cx, cy, r]] of Object.entries(moons)) {
  const size = r * 2;
  const img = sharp(bg(n)).extend({ top: r, bottom: r, left: r, right: r, background: { r: 0, g: 0, b: 0, alpha: 0 } });
  const buf = await img.png().toBuffer();
  const crop = await sharp(buf).extract({ left: cx, top: cy, width: size, height: size }).png().toBuffer();
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${r}" cy="${r}" r="${r - 1}" fill="#fff"/></svg>`);
  await sharp(crop).composite([{ input: mask, blend: 'dest-in' }]).webp({ quality: 88, alphaQuality: 95 }).toFile(`${out}/s${n}/s${n}-moon.webp`);
}
console.log('extra assets written');
