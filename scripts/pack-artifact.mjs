// Packs the book into one HTML file for the claude.ai artifact: share/storybook.html
//
//   npm run pack
//
// The CSS, the script and the five latin font faces are inlined. The pictures, the narration and the 3D
// models stay as files beside it (public/), as the artifact host serves them.
import { readFileSync, readdirSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// one script, no lazy chunks (vite.config.ts)
process.env.SINGLE_FILE = '1';
const { build } = await import('vite');
const out = mkdtempSync(join(tmpdir(), 'storybook-pack-'));
await build({ logLevel: 'warn', build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 4000 } });

const assets = join(out, 'assets');
const only = (ext) => {
  const found = readdirSync(assets).filter((f) => f.endsWith(ext));
  if (found.length !== 1) throw new Error(`expected one ${ext} file, got ${found.join(', ') || 'none'}`);
  return readFileSync(join(assets, found[0]), 'utf8');
};
const html = readFileSync(join(out, 'index.html'), 'utf8');
let css = only('.css');
const js = only('.js');

const faces = [];
for (const [block] of css.matchAll(/@font-face\{[^}]*\}/g)) {
  const m = block.match(/url\(\.?\/?([^)"]*-latin-\d00-(?:normal|italic)-[^)"]*\.woff2)\)/);
  if (!m) continue;
  const data = readFileSync(join(assets, m[1].split('/').pop())).toString('base64');
  faces.push(block.replace(/src:[^;}]+/, () => `src:url(data:font/woff2;base64,${data})format("woff2")`));
}
if (faces.length !== 5) throw new Error(`expected 5 font faces, got ${faces.length}`);
css = css.replace(/@font-face\{[^}]*\}/g, '');
if (js.includes('__book')) throw new Error('the dev handle is in the build');

const head = ':root{color-scheme:dark}html,body{background:#2f4638}' + faces.join('');
const body = html.match(/<body>(.*)<\/body>/s)[1].replace(/^\n+/, '').trimEnd();
const page = '<title>’Twas the Night Before Christmas</title>\n<style>' + head + css.trimEnd() + '\n</style>\n' + body +
  '\n<script type="module">' + js.replaceAll('</script', '<\\/script').trimEnd() + '</script>\n';
writeFileSync('share/storybook.html', page);
rmSync(out, { recursive: true, force: true });
console.log('share/storybook.html', Buffer.byteLength(page), 'bytes');
