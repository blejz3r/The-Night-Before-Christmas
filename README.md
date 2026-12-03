# ’Twas the Night Before Christmas — a pop-up storybook

An interactive CSS-3D pop-up book of Clement Clarke Moore’s *A Visit from St. Nicholas* (1823, public domain).
An open hardcover lies on a dark walnut table; every spread is a paper diorama whose layers fold up off the page.
Vite + TypeScript + Three.js + GSAP. No React, no analytics, no CI.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve dist/ locally
```

`dist/` is plain static files with relative paths, so it works from the root of a domain **or any sub-folder**.
Deploy by dragging `dist/` onto Netlify / Cloudflare Pages / Hostinger, or by connecting the repo to Vercel / Netlify /
Cloudflare Pages and using their own git integration (build command `npm run build`, output `dist`).
There are **no GitHub Actions** in this project.

## Controls

| | |
|---|---|
| Tap / click anywhere on the book, `→`, `Space`, `Enter` | next step (reveals the next lines, or turns the page) |
| `←`, or the ‹ button | back |
| `Home`, or the ↻ button | back to the cover |
| Swipe left / right | next / back (touch) |
| `M`, or the speaker button | sound effects on / off (off by default) |
| `R`, or **Read to me** | narration on / off: the reading turns the pages itself; tapping jumps the voice to that step |

Taps made during an animation are queued (up to 3), never dropped or doubled.
`prefers-reduced-motion` turns off parallax, idle motion and particles, and swaps folds and page turns for fades.
Each spread announces its title, alt text and verse through an `aria-live` region.

## Editing the story: `src/story.ts`

Each spread has its verse `steps`, what is printed flat on the pages (`ground`), and its `pops`:

```ts
pops: [
  P(3, 'house', -2.6, -0.55, 3.7),                                   // id, x, z, height  (book units)
  P(3, 'father', -2.26, -0.55, 0.68, { on: 'house', y: 1.95 }),      // rides on the house, 1.95 up
  P(3, 'moon', 4.1, -2.95, 0.95, { y: 3.0, stick: true }),           // a paper dowel holds it up
],
```

* Book units: a page is 6.05 wide and 6.66 deep. `x` runs across the spread (-6.05 left edge, 0 the gutter,
  +6.05 right edge), `z` from the back of the page (-3.33) to the front (+3.33). `h` is the pop-up's height; its
  width follows the picture. Pop-ups that cross the gutter are split and fold on both pages.
* `on` makes a pop-up ride on another (it folds with its host). `y` lifts it; with `stick` it stands on a dowel.
* `enter`: `flyInRight`, `dropDown`, `pop` (otherwise it folds up with the page). `idle`: `sway`, `bob`, `breathe`.
* Named moments live in `src/life.ts` (`father-lean`, `reindeer-tags`, `reindeer-hop`, `stockings-fill`,
  `santa-rise`, `sleigh-fly-away`) and are referenced from a step's `actions`.
* The printed pages and the cloth jackets are painted in `src/pages.ts`.

## Swapping an image

Replace the WebP in `public/scenes/s{n}/` keeping its name (or change `src`). Cutouts need a transparent background;
the cream die-cut edge and paper back are added at runtime. Re-export from the original PNGs with
`npm run assets -- /path/to/pngs`; `node scripts/extra-assets.mjs` rebuilds the bed, fireplace and moon pieces.

## How it is built

A Three.js scene: a hardcover on a green table, lit by a warm key light with soft shadows.

* **One number drives the paper.** `pos` (fractional while a page turns) and `closed` (0 open .. 1 shut, front or
  back edge). The turning leaf bows as it lifts; the leaving spread's pop-ups fold flat against it and the arriving
  spread's pop-ups rise from its back and from the page beneath. Each pop-up folds back if there is room behind it
  (face up) or forward (face down), squeezed to fit the page; those near the gutter fold first.
* **Pages are flat paper**: a printed ground inside a hand-cut outline, a double-ruled frame, footer captions and fibres.
* **Pop-ups are picture cards** with a die-cut cream margin, a paper back and real shadows.
* The cover opens with spread 1 unfolding; the last page closes the back cover; "Read again" rolls the book over.
* **Turn pages by hand.** Drag the paper left or right: one page-width of drag is one page, and the pop-ups fold and
  rise with it. Let go past about an eighth of a page and it finishes turning; otherwise it settles back. Drag the
  table (off the book) to look around. Tapping still steps through the verse; the stars jump to any page.
* **Moments wait for their words.** In `story.ts` an action can end with `@word` (`'santa-rise@up'`): with narration
  it fires when that word is spoken, otherwise at a reading pace.
* **The ending.** After the sleigh leaves, "Happy Christmas to all, and to all a good-night!" writes itself across
  the book in gold ink (`writeFinale` in `src/life.ts`).
* **Every tap changes the scene.** A step can name a `focus` pop-up (the camera leans in on it) and fire moments:
  named ones in `src/life.ts`, or generic `nudge:<id>` (a paper hop and a twinkle), `jiggle:<id>`, `soot:<id>`, `dash:<id>`.
* **Read-along highlighting.** `src/narration-words.ts` holds a start/end time for every word of the poem, made by
  `python3 scripts/time-words.py` from a word-timed transcript of the recording (`scripts/narration-words.json`).
  While the narration plays, the word being read is highlighted on the card, read words turn dark, upcoming words
  wait in lighter ink. Re-run the script after editing the verse or swapping the recording.

### Credits for the engine

Page pose, leaf bow, cover frames and fold behaviour are adapted from
[Illustrated History of Salsa Dance](https://www.salsahistory.com/) by Takeshi Young / Salsa Vida
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Changes: pop-ups are single picture cards instead of
modelled props; pages, jackets, camera, lighting and effects were made for this book. The credit also appears on the
back cover.

## Notes

* Source illustrations are 1024 px wide, so backgrounds are soft on high-DPI screens. If you re-export at 2560 px
  the converter keeps them (it never upscales); drop them in and rebuild.
* Layers are WebP only (supported by every current browser). There is no PNG fallback.
* A service worker for offline play is not included.
* The bed (spread 2) and fireplaces (spreads 6 and 7) were cut out of their original backgrounds with Magnific background removal / segmentation; the moons are cut from the backgrounds.

## Credits

Poem: Clement Clarke Moore, 1823 (public domain). Illustrations: original, created with Magnific.
Narration: Tasleem Khan for LibriVox (public domain), archive.org/details/visitfrom_saint_nicholas_0912_librivox.
Fonts: IM Fell English and Cormorant Garamond (SIL Open Font License) via Fontsource. Animation: GSAP.
Sound effects (all CC0, public domain), trimmed and re-encoded for the book: page turns from Kenney’s RPG Audio
(kenney.nl/assets/rpg-audio); fire from “Fireplace #2” and sleigh bells from “Bells of Santa Claus #1”, both by
Joseph Sardin, BigSoundBank (bigsoundbank.com). The pop-up, thump and room tone are synthesised with WebAudio.
