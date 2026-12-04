/**
 * The whole story lives here: text, steps, and where every pop-up stands on the page.
 *
 * Book units: a page is 6.05 wide and 6.66 deep. x runs across the open spread (-6.05 left edge,
 * 0 the gutter, +6.05 right edge); z runs from the back of the page (-3.33) to the front (+3.33).
 * A pop-up stands upright with its foot at (x, z) and is `h` tall; its width follows the picture.
 */

export type Enter = 'popup' | 'flyInRight' | 'pop';
export type Idle = 'sway' | 'bob' | 'breathe' | null;
export type FxName = 'snow' | 'soot' | 'sparkleTrail' | 'nameTags' | 'fireGlow';
export type Ground = 'parlour' | 'bedroom' | 'snow' | 'roof' | 'hearth' | 'snowNight';

export interface Pop {
  /** short name used by actions ('father', 'sleigh') */
  id: string;
  /** image path relative to the page */
  src: string;
  x: number;
  z: number;
  /** height in book units */
  h: number;
  /** lift above the page (book units): with `stick` it stands on a paper dowel */
  y?: number;
  stick?: boolean;
  /** ride on another pop-up (stands just in front of it and folds with it) */
  on?: string;
  /** with `on`: stand just behind the host instead, so the host hides the lower part (peeking over a chair) */
  behind?: boolean;
  /** use only part of the picture, as fractions of its width (a wide row split into two cards) */
  crop?: [number, number];
  /** what it is called when pointed at, if not the usual name for its id (see LABELS) */
  label?: string;
  /**
   * clean loose islands from the cut-out: true drops small specks, 'top' only those in its upper half,
   * 'main' keeps just the main piece (a village without its moon, clouds and stars)
   */
  despeck?: boolean | 'top' | 'main';
  /** cut a round disc out of the picture: centre x (of width), centre y (of height), radius (of width) */
  disc?: [number, number, number];
  /** take a round piece out of the picture (same units as disc): a village whose moon stands on its own */
  hole?: [number, number, number];
  /**
   * paint the inside of a chimney into the flat black opening of a fireplace picture: the opening's box
   * as x0, y0, x1, y1 (fractions of the picture)
   */
  flue?: [number, number, number, number];
  /**
   * draw the picture mirrored left to right (a cut-out reused on another page faces the other way).
   * Marks and crop are still given on the picture as painted.
   */
  mirror?: boolean;
  /**
   * on the page a leaf is turning away from, stay flat and hidden until the leaf is this far over (0..1):
   * a pop-up that would otherwise stand up beside its own double on the page being left
   */
  holdTurn?: number;
  /**
   * lie down first on its page and stand up last (cards otherwise fold back row first): for a card in
   * front of a tall one that has no room behind it and so falls forward, over it
   */
  foldFirst?: boolean;
  enter?: Enter;
  idle?: Idle;
  /**
   * named points on the picture, as fractions of the source image (x of its width, y of its height):
   * the reindeer's antlers (where the name tags hang from), Santa's eyes, nose and cheeks (life.ts 'face:')
   */
  marks?: Record<string, [number, number][]>;
}

/** the named moments in life.ts that need no pop-up id */
export type Moment =
  | 'father-lean' | 'reindeer-tags' | 'reindeer-hop' | 'stockings-fill' | 'santa-rise'
  | 'sleigh-lift' | 'sleigh-fly-away' | 'finale-script' | 'leaves';
/** the beats of St. Nick's face on spread 7 (life.ts face()) */
export type FaceBeat =
  | 'eyes' | 'dimples' | 'cheeks' | 'nose' | 'mouth' | 'beard' | 'pipe' | 'smoke' | 'glow' | 'jelly' | 'plump' | 'elf';
/** moments done to one pop-up, named after the colon ('nudge:sleigh') */
export type PieceMoment = 'nudge' | 'jiggle' | 'soot' | 'dash' | 'appear' | 'drop' | 'giggle' | 'look' | 'settle';
export type Action = Moment | `${PieceMoment}:${string}` | `face:${FaceBeat}` | `tag:${number}`;
/** an action, optionally held until a word is read: 'santa-rise@up', 'giggle:father@laughed#2' */
export type Cue = Action | `${Action}@${string}`;

export interface Step {
  lines: string[];
  /** the camera leans in on this pop-up while the step is read (omit for the whole spread) */
  focus?: string;
  /** how far the camera leans in on the focus, 0..1 (default 1: all the way); past 1 it comes closer still */
  zoom?: number;
  /** desktop: with no `focus`, still come as close as the whole book allows, using the room under the reading slip */
  near?: boolean;
  /** a pop-up that should not end up under the reading slip while the camera is on `focus` (desktop) */
  clear?: string;
  /**
   * moments fired when the step is revealed: named ones (see life.ts) or generic
   * 'nudge:<id>' (a paper hop and a twinkle), 'jiggle:<id>', 'soot:<id>', 'dash:<id>'.
   * Add '@word' to hold a moment until that word is read ('santa-rise@up' waits for "up the chimney").
   */
  actions?: Cue[];
  finale?: boolean;
}

export interface Spread {
  id: number;
  title: string;
  alt: string;
  /** what is printed flat on the pages */
  ground: Ground;
  pops: Pop[];
  steps: Step[];
  fx?: FxName[];
}

const S = (n: number, id: string) => `scenes/s${n}/s${n}-${id}.webp`;
/** the full moon in spread 4's village picture: centre x, centre y, radius (see Pop.disc) */
const MOON: [number, number, number] = [0.4995, 0.2735, 0.1425];
/** a little wider, for taking it out of the village (its soft edge goes too; the hills are well clear) */
const MOON_HOLE: [number, number, number] = [0.4995, 0.2735, 0.1425 * 1.04];
/**
 * single pieces cut from the wide rows (fractions of the picture's width; see Pop.crop): the holly sprigs
 * and parcels along s4-gifts, and the three trees along s3-trees
 */
const CUT = {
  hollyL: [0, 0.155], parcels: [0.26, 0.372], hollyR: [0.714, 0.811], giftPair: [0.811, 1],
  pinePair: [0, 0.17], pineSmall: [0.503, 0.6], pineTall: [0.874, 1],
} satisfies Record<string, [number, number]>;
const P = (n: number, id: string, x: number, z: number, h: number, extra: Partial<Pop> = {}): Pop =>
  ({ id, src: S(n, id), x, z, h, ...extra });

export const story: Spread[] = [
  {
    id: 1,
    title: 'The quiet house',
    alt: 'A cut-paper living room at night: stockings on the fireplace, a decorated tree, an armchair, and a tiny mouse asleep on the rug.',
    ground: 'parlour',
    fx: ['fireGlow'],
    pops: [
      P(1, 'fireplace', -2.35, -1.75, 3.5),
      P(1, 'tree', -4.75, -0.2, 3.1, { idle: 'sway' }),
      P(1, 'armchair', 2.75, -0.35, 2.1),
      P(1, 'mouse', 0.95, 1.65, 0.42, { idle: 'breathe' }),
    ],
    steps: [
      { near: true, lines: ['’Twas the night before Christmas, when all through the house', 'Not a creature was stirring, not even a mouse;'] },
      { focus: 'fireplace', actions: ['nudge:fireplace'], lines: ['The stockings were hung by the chimney with care,', 'In hopes that St. Nicholas soon would be there;'] },
    ],
  },
  {
    id: 2,
    title: 'Visions of sugar-plums',
    alt: 'Three children asleep under a patchwork quilt, with dream bubbles of sugar-plums and candy floating above them.',
    ground: 'bedroom',
    pops: [
      P(2, 'window', -3.3, -2.15, 3.9),
      P(2, 'bed', 1.9, -0.85, 2.3),
      P(2, 'children', 1.75, -0.85, 0.95, { on: 'bed', y: 1.05 }),
      P(2, 'bubbles', 1.85, -0.85, 1.25, { on: 'bed', y: 2.15, enter: 'pop', idle: 'bob' }),
      P(2, 'tree', 4.85, -0.3, 3.2, { idle: 'sway' }),
      // mamma in her 'kerchief and father in his cap, tucked up on the front of the left page
      // (the window behind them has no room to lie back, so it falls forward over them: they lie down
      // first and sit up last, which also keeps them down until page 1's fireplace has gone under the leaf)
      P(2, 'parents', -2.7, 0.75, 1.65, { foldFirst: true }),
    ],
    steps: [
      { focus: 'bed', lines: ['The children were nestled all snug in their beds,', 'While visions of sugar-plums danced in their heads;'] },
      { focus: 'parents', actions: ['nudge:bubbles', 'appear:parents@mamma', 'settle:parents@settled'], lines: ['And mamma in her ’kerchief, and I in my cap,', 'Had just settled our brains for a long winter’s nap,'] },
    ],
  },
  {
    id: 3,
    title: 'Away to the window',
    alt: 'A red cut-paper house in the snow under a full moon. Father in his nightcap leans out of the upper window. A snowman stands in the yard.',
    ground: 'snow',
    fx: ['snow'],
    pops: [
      // the pine row is two cards, one per page, so nothing straddles the gutter
      P(3, 'trees-l', -3.15, -2.75, 2.5, { src: S(3, 'trees'), crop: [0, 0.5] }),
      P(3, 'trees-r', 3.15, -2.75, 2.5, { src: S(3, 'trees'), crop: [0.5, 1] }),
      P(3, 'moon', 4.1, -2.95, 0.95, { y: 3.0, stick: true }),
      P(3, 'house', -2.6, -0.55, 3.7),
      P(3, 'father', -2.26, -0.55, 0.68, { on: 'house', y: 1.95, idle: 'sway' }),
      P(3, 'snowman', 2.6, 0.55, 1.9, { idle: 'sway' }),
    ],
    steps: [
      { near: true, actions: ['nudge:snowman'], lines: ['When out on the lawn there arose such a clatter,', 'I sprang from my bed to see what was the matter.'] },
      { focus: 'father', lines: ['Away to the window I flew like a flash,', 'Tore open the shutters and threw up the sash.'], actions: ['father-lean@Tore'] },
      // the camera rises to the moon, then backs out to the whole snowy lawn for "objects below"
      { near: true, actions: ['look:moon', 'nudge:moon'], lines: ['The moon on the breast of the new-fallen snow', 'Gave a lustre of midday to objects below,'] },
    ],
  },
  {
    id: 4,
    title: 'A miniature sleigh',
    alt: 'A tiny red sleigh pulled by eight reindeer flies toward a huge golden moon above a snowy paper village.',
    ground: 'snowNight',
    fx: ['sparkleTrail'],
    pops: [
      // the big moon as one paper disc on a dowel on the left page, behind the village (it used to be part
      // of the village picture and was cut in two at the gutter). Left, not right: on the right page it
      // folded into the sleigh and reindeer as the page turned
      P(4, 'moon', -1.75, -2.85, 1.75, { y: 1.75, stick: true, src: S(4, 'village'), disc: MOON }),
      // the village across both pages, its moon taken out: cut down the middle at the gutter so each half
      // folds with its own page (like the pine rows on spread 3)
      P(4, 'village-l', -1.6, -2.2, 3.25, { src: S(4, 'village'), crop: [0, 0.5], hole: MOON_HOLE }),
      P(4, 'village-r', 1.6, -2.2, 3.25, { src: S(4, 'village'), crop: [0.5, 1], hole: MOON_HOLE }),
      P(4, 'sleigh', 3.0, -0.6, 1.25, { y: 2.1, stick: true, enter: 'flyInRight', idle: 'bob' }),
      P(4, 'tree-left', -5.05, 1.2, 2.3, { idle: 'sway' }),
      P(4, 'tree-right', 5.05, 1.2, 2.2, { idle: 'sway' }),
      // a pile of presents waiting in the snow (the gift pile from the hearth spreads)
      P(4, 'gifts', 2.55, 2.2, 0.78, { src: S(6, 'gifts') }),
      // the front of the snowfield, low pieces at different depths so the eye has somewhere to walk:
      // a pair of firs by the pond, holly along the front edge, a little fir where the tracks come in
      P(4, 'firs', -1.3, 2.05, 1.75, { src: S(3, 'trees'), crop: CUT.pinePair }),
      P(4, 'holly-l', -3.6, 2.7, 0.9, { src: S(4, 'gifts'), crop: CUT.hollyL }),
      P(4, 'fir-small', 4.1, 2.45, 2.6, { src: S(3, 'trees'), crop: CUT.pineSmall, mirror: true }),
      P(4, 'holly-r', 1.35, 2.8, 0.9, { src: S(4, 'gifts'), crop: CUT.hollyR }),
    ],
    steps: [
      { near: true, actions: ['nudge:village-l', 'nudge:village-r'], lines: ['When what to my wondering eyes should appear,', 'But a miniature sleigh, and eight tiny rein-deer,'] },
      { focus: 'sleigh', actions: ['nudge:sleigh', 'appear:gifts@St.'], lines: ['With a little old driver, so lively and quick,', 'I knew in a moment it must be St. Nick.'] },
      { focus: 'village-l+village-r', actions: ['dash:sleigh@whistled,'], lines: ['More rapid than eagles his coursers they came,', 'And he whistled, and shouted, and called them by name;'] },
    ],
  },
  {
    id: 5,
    title: 'On the rooftop',
    alt: 'Santa’s sleigh full of gifts and eight reindeer in a line on a snowy paper rooftop under the moon.',
    ground: 'roof',
    fx: ['nameTags'],
    pops: [
      P(5, 'moon', 3.9, -2.95, 1.1, { y: 2.9, stick: true }),
      // the sleeping village down the hill (spread 4's village: only its houses and hills, no moon, clouds or stars)
      P(5, 'village', 2.5, -2.3, 2.8, { src: S(4, 'village'), crop: [0.64, 1], despeck: 'main' }),
      P(5, 'house', -2.15, -0.35, 3.7),
      // landed on the roof: the sleigh full of toys, and its eight reindeer standing in a line ahead of it,
      // facing the way they will fly. Eight reindeer for the poem's eight names, Dasher at the front.
      P(5, 'sleigh', -3.35, -0.35, 0.7, { on: 'house', y: 1.62 }),
      P(5, 'reindeer', -1.75, -0.35, 0.84, { on: 'house', y: 1.62, marks: {
        // antlers, in the order the names are called: Dasher (front, on the right) back to Blitzen
        antlers: [[0.951, 0.076], [0.824, 0.098], [0.717, 0.098], [0.613, 0.086],
          [0.502, 0.107], [0.369, 0.138], [0.236, 0.153], [0.119, 0.159]],
      } }),
      P(5, 'tree', 4.3, 1.35, 1.45, { idle: 'sway' }),
      // the sleigh's sack of toys, set down in the snow by the porch
      P(5, 'toys', 1.85, 1.75, 0.72, { src: S(6, 'gifts') }),
      // the yard in front of the house: snowy pines at the corner, two parcels half in the snow by the path,
      // a sprig of holly, a snowman on the lawn and a tall fir (all low, well clear of the house and its roof)
      P(5, 'pines', -5.15, 1.35, 1.95, { src: S(3, 'trees'), crop: CUT.pinePair, mirror: true }),
      P(5, 'parcels', -3.4, 2.4, 1.35, { src: S(4, 'gifts'), crop: CUT.parcels }),
      P(5, 'holly', -1.05, 2.8, 0.85, { src: S(4, 'gifts'), crop: CUT.hollyR, mirror: true }),
      P(5, 'snowman', 5.15, 2.35, 1.35, { src: S(3, 'snowman'), mirror: true, label: 'a snowman in the yard' }),
      P(5, 'fir-r', 3.1, 2.65, 1.4, { src: S(3, 'trees'), crop: CUT.pineTall }),
    ],
    steps: [
      { near: true, lines: ['“Now, Dasher! now, Dancer! now, Prancer and Vixen!', 'On, Comet! on, Cupid! on, Donder and Blitzen!'],
        // the team's name tags go up, then each one is called out as its name is read
        actions: ['reindeer-tags', 'tag:0@Dasher!', 'tag:1@Dancer!', 'tag:2@Prancer', 'tag:3@Vixen!',
          'tag:4@Comet!', 'tag:5@Cupid!', 'tag:6@Donder', 'tag:7@Blitzen!'] },
      { focus: 'house', actions: ['nudge:reindeer', 'leaves@leaves', 'jiggle:pines@hurricane', 'jiggle:fir-r@hurricane'],
        lines: [
          'To the top of the porch! to the top of the wall!',
          'Now dash away! dash away! dash away all!”',
          'As dry leaves that before the wild hurricane fly,',
          'When they meet with an obstacle, mount to the sky;',
        ],
      },
      { focus: 'reindeer',
        lines: [
          'So up to the house-top the coursers they flew,',
          'With the sleigh full of toys, and St. Nicholas too.',
          'And then, in a twinkling, I heard on the roof',
          'The prancing and pawing of each little hoof.',
        ],
        actions: ['nudge:sleigh@sleigh', 'appear:toys@toys,', 'reindeer-hop@prancing'],
      },
    ],
  },
  {
    id: 6,
    title: 'Down the chimney',
    alt: 'Santa with his sack of toys bursts out of the fireplace in a puff of cut-paper soot, in a cozy living room with a tree and an armchair.',
    ground: 'hearth',
    fx: ['soot'],
    pops: [
      P(6, 'fireplace', -2.4, -1.65, 3.5, { despeck: 'top' }),
      P(6, 'santa', -2.35, -1.0, 1.9, { idle: 'sway' }),
      P(6, 'tree', 4.7, -1.2, 3.3, { idle: 'sway' }),
      P(6, 'armchair', 2.25, -0.35, 1.9),
      P(6, 'gifts', 2.9, 1.55, 0.95),
    ],
    steps: [
      { near: true, actions: ['drop:santa@bound.'], lines: ['As I drew in my head, and was turning around,', 'Down the chimney St. Nicholas came with a bound.'] },
      { focus: 'santa', actions: ['soot:santa@soot;'], lines: ['He was dressed all in fur, from his head to his foot,', 'And his clothes were all tarnished with ashes and soot;'] },
      { focus: 'fireplace', actions: ['nudge:gifts'], lines: ['A bundle of toys he had flung on his back,', 'And he looked like a peddler just opening his pack.'] },
    ],
  },
  {
    id: 7,
    title: 'A right jolly old elf',
    alt: 'St. Nicholas, round and merry with his sack of toys, stands in the firelit room while the narrator peeks over the back of the armchair, beside a felt Christmas tree and a pile of presents.',
    ground: 'hearth',
    pops: [
      // the narrator, peeking over the back of the armchair to watch him
      P(7, 'tree', -5.0, -1.45, 3.0, { src: S(6, 'tree'), idle: 'sway' }),
      P(7, 'armchair', -2.85, -0.65, 2.3, { src: S(6, 'armchair') }),
      // he stands behind the chair and only his hands come over its back (same canvas, so the two line up)
      P(7, 'father', -2.61, -0.65, 1.246, { on: 'armchair', behind: true, y: 1.94, label: 'and I laughed when I saw him' }),
      P(7, 'father-hands', -2.61, -0.65, 1.246, { on: 'armchair', y: 1.94, label: 'and I laughed when I saw him' }),
      P(7, 'gifts', -3.1, 1.55, 0.85, { src: S(6, 'gifts') }),
      // St. Nick himself, close and large: the poem stops here to look at him
      // (held down until spread 6's Santa has gone under the turning leaf: never two Santas at once)
      P(7, 'santa', 2.75, -0.35, 3.3, { src: S(6, 'santa'), idle: 'breathe', holdTurn: 0.84, marks: {
        // what the poem looks at, feature by feature (two points for a pair, left then right)
        eyes: [[0.315, 0.342], [0.407, 0.317]],
        dimples: [[0.281, 0.391], [0.473, 0.355]],
        cheeks: [[0.294, 0.373], [0.449, 0.335]],
        nose: [[0.357, 0.36]],
        // the smile, from corner to corner
        mouth: [[0.352, 0.418], [0.428, 0.402]],
        beard: [[0.378, 0.52]],
        // the right corner of the mouth, where the pipe is held
        pipe: [[0.425, 0.405]],
        head: [[0.39, 0.3]],
        // the smoke's wreath rings his hat: its front passes over the fur brim, its back above the crown
        wreath: [[0.4, 0.2]],
        face: [[0.375, 0.37]],
        belly: [[0.47, 0.69]],
      } }),
    ],
    steps: [
      { focus: 'santa.face', zoom: 1.3, clear: 'father',
        // the poem looks at him feature by feature, and each one answers as it is named
        actions: ['face:eyes@twinkled!', 'face:dimples@dimples', 'face:cheeks@roses', 'face:nose@cherry!',
          'face:mouth@bow', 'face:beard@snow', 'face:pipe@pipe', 'face:smoke@smoke'],
        lines: [
          'His eyes—how they twinkled! his dimples, how merry!',
          'His cheeks were like roses, his nose like a cherry!',
          'His droll little mouth was drawn up like a bow,',
          'And the beard on his chin was as white as the snow;',
          'The stump of a pipe he held tight in his teeth,',
          'And the smoke it encircled his head like a wreath;',
        ],
      },
      { focus: 'santa+father', zoom: 0.3,
        actions: ['face:glow@face', 'face:jelly@shook', 'face:jelly@jelly', 'face:plump@plump', 'face:elf@elf',
          'giggle:father@laughed#2'],
        lines: [
          'He had a broad face and a little round belly,',
          'That shook when he laughed, like a bowl full of jelly.',
          'He was chubby and plump, a right jolly old elf,',
          'And I laughed when I saw him, in spite of myself;',
        ],
      },
    ],
  },
  {
    id: 8,
    title: 'A wink and a nod',
    alt: 'Santa rises up the chimney above a mantel of full stockings, with a finger beside his nose, between two felt Christmas trees.',
    ground: 'hearth',
    pops: [
      // the chimney above the mantel is painted open: its inside is drawn as sooty brick (flue), not left black
      P(8, 'fireplace', 2.9, -1.1, 3.6, { src: S(7, 'fireplace'), despeck: 'top', flue: [0.345, 0, 0.632, 0.308] }),
      P(8, 'santa', 3.45, -1.1, 1.5, { src: S(7, 'santa'), on: 'fireplace', y: 2.5, idle: 'breathe' }),
      P(8, 'mantel', 2.9, -1.1, 1.5, { src: S(7, 'mantel'), on: 'fireplace', y: 1.3 }),
      P(8, 'tree-left', -4.7, -0.9, 3.0, { src: S(7, 'tree-left'), idle: 'sway' }),
      P(8, 'tree-right', -1.8, -1.3, 3.0, { src: S(7, 'tree-right'), idle: 'sway' }),
      // the toys he takes from his pack for the stockings
      P(8, 'toys', -3.25, 1.2, 1.1, { src: S(6, 'gifts') }),
    ],
    steps: [
      { focus: 'mantel', actions: ['nudge:santa@wink', 'appear:toys@work,', 'stockings-fill@filled'],
        lines: [
          'A wink of his eye and a twist of his head',
          'Soon gave me to know I had nothing to dread;',
          'He spoke not a word, but went straight to his work,',
          'And filled all the stockings; then turned with a jerk,',
        ],
      },
      { focus: 'fireplace',
        lines: ['And laying his finger aside of his nose,', 'And giving a nod, up the chimney he rose;'],
        actions: ['santa-rise@up'],
      },
    ],
  },
  {
    id: 9,
    title: 'Merry Christmas to all',
    alt: 'Santa waves goodbye from his sleigh as eight reindeer carry him across the moon, trailing sparkling stars over a sleeping paper village.',
    ground: 'snowNight',
    fx: ['sparkleTrail'],
    pops: [
      // the full moon, cut as a paper disc from the village picture (the old crop lost its top edge)
      P(8, 'moon', 2.3, -2.7, 1.6, { y: 2.0, stick: true, src: S(4, 'village'), disc: MOON }),
      // a ridge of snowy pines and the sleeping village behind, across both pages (each cut at the gutter)
      P(8, 'pines-l', -3.15, -2.9, 2.1, { src: S(3, 'trees'), crop: [0, 0.5] }),
      P(8, 'pines-r', 3.15, -2.9, 2.1, { src: S(3, 'trees'), crop: [0.5, 1] }),
      P(8, 'town-l', -0.86, -2.25, 2.6, { src: S(4, 'village'), crop: [0.02, 0.35], despeck: 'main' }),
      P(8, 'town-r', 0.86, -2.25, 2.6, { src: S(4, 'village'), crop: [0.65, 0.98], despeck: 'main' }),
      P(8, 'sleigh', -3.0, -1.0, 1.6, { y: 2.05, stick: true, idle: 'bob' }),
      P(8, 'fir', -5.05, 0.9, 2.1, { src: S(4, 'tree-left'), idle: 'sway' }),
      // the house the story began in, small at the front with its lights still on
      P(8, 'cottage', -2.35, 1.0, 1.45, { src: S(3, 'house'), label: 'the house where it all began' }),
      P(8, 'tree', 3.4, 0.9, 1.6, { idle: 'sway' }),
      P(8, 'border-bottom', -3.1, 2.6, 0.62),
      // the front of the snow: a little fir and a pile of parcels by the cottage, a tall fir at the right-hand
      // corner and parcels by the gutter (kept clear of the closing words printed on the right page)
      P(8, 'fir-small', -0.9, 1.85, 2.4, { src: S(3, 'trees'), crop: CUT.pineSmall }),
      P(8, 'parcels', -4.3, 1.9, 0.9, { src: S(4, 'gifts'), crop: CUT.giftPair }),
      P(8, 'fir-r', 5.3, 2.25, 1.35, { src: S(4, 'tree-right') }),
      P(8, 'presents', 1.2, 2.4, 1.3, { src: S(4, 'gifts'), crop: CUT.parcels, mirror: true }),
    ],
    steps: [
      { focus: 'sleigh', actions: ['sleigh-lift@flew'], lines: ['He sprang to his sleigh, to his team gave a whistle,', 'And away they all flew like the down of a thistle.'] },
      {
        lines: ['But I heard him exclaim, ere he drove out of sight,', '“Merry Christmas to all, and to all a good-night!”'],
        actions: ['sleigh-fly-away@drove', 'finale-script@Merry'],
        finale: true,
      },
    ],
  },
];

/** the eight reindeer, in the poem’s spelling ("Donder", not "Donner") */
export const REINDEER = ['Dasher', 'Dancer', 'Prancer', 'Vixen', 'Comet', 'Cupid', 'Donder', 'Blitzen'];

/** what a pop-up is called when the reader points at it (pieces without a name stay quiet) */
export const LABELS: Record<string, string> = {
  fireplace: 'the fireplace', tree: 'the Christmas tree', 'tree-left': 'a fir tree', 'tree-right': 'a fir tree',
  armchair: 'the armchair', mouse: 'not even a mouse', window: 'the window', bed: 'snug in their beds',
  children: 'the children', parents: 'mamma in her ’kerchief, and I in my cap', bubbles: 'visions of sugar-plums', house: 'the house',
  snowman: 'the snowman', moon: 'the moon', 'trees-l': 'snowy pines', 'trees-r': 'snowy pines',
  village: 'the sleeping village', sleigh: 'a miniature sleigh', reindeer: 'eight tiny reindeer',
  'village-l': 'the sleeping village', 'village-r': 'the sleeping village', 'town-l': 'the sleeping village',
  'town-r': 'the sleeping village', 'pines-l': 'snowy pines', 'pines-r': 'snowy pines', fir: 'a fir tree',
  gifts: 'a pile of presents', toys: 'a bundle of toys', firs: 'snowy pines', pines: 'snowy pines',
  'fir-small': 'a little fir', 'fir-r': 'a fir tree', 'holly-l': 'a sprig of holly', 'holly-r': 'a sprig of holly',
  holly: 'a sprig of holly', parcels: 'presents in the snow', presents: 'presents in the snow', santa: 'St. Nicholas', mantel: 'the stockings', father: 'Father, at the sash',
};
