// Converts the exported Magnific PNG layers into /public/scenes/s{n}/s{n}-name.webp
//
//   npm run assets -- /path/to/folder-with-pngs
//
// Accepts either clean names (s1-bg.png) or Magnific export names
// (magnific_s1-bg_AbC123.png). Backgrounds are capped at 2560px wide.
import { readdir, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const src = resolve(process.argv[2] ?? '../_zip');
const out = resolve('public/scenes');
const files = (await readdir(src)).filter((f) => f.toLowerCase().endsWith('.png'));

let count = 0;
for (const f of files) {
  const m = f.match(/(s[1-8]-[a-z-]+?)(?:_[A-Za-z0-9]+)?\.png$/i);
  if (!m) { console.warn('skip (unrecognised name):', f); continue; }
  const stem = m[1].toLowerCase();
  const n = stem.slice(1, 2);
  const dir = join(out, `s${n}`);
  await mkdir(dir, { recursive: true });
  const isBg = stem.endsWith('-bg');
  await sharp(join(src, f))
    .resize({ width: 2560, withoutEnlargement: true })
    .webp({ quality: isBg ? 84 : 86, alphaQuality: 95, effort: 6 })
    .toFile(join(dir, `${stem}.webp`));
  count++;
}
console.log(`converted ${count} layers -> ${out}`);
