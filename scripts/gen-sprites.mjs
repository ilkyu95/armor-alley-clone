// Generates the "enhanced" graphics sprites with the OpenAI image API and
// post-processes them into src/assets/sprites/*.webp.
//
//   OPENAI_API_KEY=sk-... node scripts/gen-sprites.mjs            # generate missing + process all
//   node scripts/gen-sprites.mjs --only tank,heli --force         # regenerate specific sprites
//   node scripts/gen-sprites.mjs --process-only                   # redo post-processing from art/raw-<style>
//
// Env: OPENAI_IMAGE_MODEL (default gpt-image-2), OPENAI_IMAGE_QUALITY (default medium),
//      OPENAI_BASE_URL (default https://api.openai.com/v1).
//
// Raw API output is cached in art/raw-<style>/ (gitignored) so post-processing can be
// tuned without paying for new generations. Only blue-team art is generated;
// red/neutral variants are derived by recolouring so both sides match exactly.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// --style painted|lofi generate alternative looks (the game's renderer expects
// the default, 8bit). Each style keeps its own
// raw cache; --out <dir> writes the processed sprites somewhere other than the
// game's asset folder (for previewing a style before adopting it).
const argv = process.argv.slice(2);
const argValue = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const STYLE_NAME = argValue('--style') ?? '8bit'; // the game's renderer expects the 8bit style
const RAW_DIR = resolve(ROOT, `art/raw-${STYLE_NAME}`);
const OUT_DIR = resolve(ROOT, argValue('--out') ?? 'src/assets/sprites');

const MODEL = process.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-2';
const QUALITY = process.env.OPENAI_IMAGE_QUALITY ?? 'medium';
const BASE_URL = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';

const KEY = '#FF00FF';
const COMMON =
  'Strict flat orthographic side view (profile), no perspective. A single object, centered, ' +
  'filling most of the frame, fully inside the frame. ' +
  'No ground, no cast shadow, no scenery, no text, no logos, no insignia, no border.';
const STYLES = {
  painted:
    'Style: hand-painted 2D video game sprite for a side-scrolling military strategy game, ' +
    'semi-realistic with slightly chunky readable proportions, rich shading and highlights, ' +
    'thin dark outline, crisp clean silhouette.',
  lofi:
    'Style: minimalist lo-fi flat vector game sprite. Big simple geometric shapes with slightly rounded corners, ' +
    'chunky toy-like proportions, very low detail: no rivets, no panel lines, no small parts, no texture, no noise, ' +
    'no gradients, no outline. Only flat colour fills: each surface uses one flat base tone plus at most one ' +
    'flat darker shade and one flat lighter highlight. Calm, clean, soft muted palette, instantly readable silhouette.',
  '8bit':
    'Style: authentic 8-bit NES-era pixel art game sprite. Very low resolution with large, clearly visible square ' +
    'pixels on a strict pixel grid, a tiny limited palette of about six flat colours, hard pixel edges, ' +
    'no anti-aliasing, no gradients, no blur, no dithering noise, one-pixel dark outline, bold simple readable shapes.',
};
if (!STYLES[STYLE_NAME]) throw new Error(`unknown --style ${STYLE_NAME}`);
const STYLE = `${STYLES[STYLE_NAME]} ${COMMON}`;
const BG = {
  painted: {
    sky:
      'Hand-painted 2D video game parallax background for a side-scrolling military strategy game: a wide daytime sky, ' +
      'soft blue at the top fading to pale warm haze near the horizon, a few soft painterly clouds, and at the very ' +
      'bottom a low band of distant hazy blue-green rolling hills and far mountains. Calm, low contrast, slightly ' +
      'desaturated so foreground sprites stand out. The hills reach the bottom edge of the image. No foreground, ' +
      'no objects, no buildings, no sun, no text, no border.',
    ground:
      'Hand-painted 2D video game ground texture for a side-scrolling game, flat front view filling the entire image ' +
      'edge to edge: the top third is lush green grass seen from the front with small blades and a few tiny flowers, ' +
      'below it brown earth with pebbles and roots getting darker toward the bottom. Perfectly horizontal layers, ' +
      'uniform along the horizontal direction, no sky, no horizon, no objects, no text, no border.',
  },
  lofi: {
    sky:
      'Minimalist lo-fi flat vector parallax background for a side-scrolling game: a calm pastel sky as a few wide ' +
      'flat horizontal colour bands from soft blue at the top to pale peach near the horizon, three or four simple ' +
      'flat rounded clouds, and at the very bottom three overlapping layers of smooth simple rolling hills in flat ' +
      'muted blue-green tones, lighter in the distance. Flat colour fills only: no gradients, no texture, no noise, ' +
      'no outlines, no detail. The hills reach the bottom edge of the image. No objects, no buildings, no sun, ' +
      'no text, no border.',
    ground:
      'Minimalist lo-fi flat vector ground for a side-scrolling game, flat front view filling the entire image edge ' +
      'to edge: the top third is one flat muted green band with a slightly lighter thin stripe along its very top ' +
      'and a gently wavy lower edge, below it a flat warm brown earth band with a few simple flat darker rounded ' +
      'spots. Flat colour fills only, no gradients, no texture, no grass blades, no outlines. Perfectly horizontal ' +
      'layers, no sky, no objects, no text, no border.',
  },
  '8bit': {
    // drawn 3 screen cells per art pixel over the lower half of the sky; the
    // renderer extends the flat top colour upward, so the top rows must be plain
    sky:
      'Authentic 8-bit NES-era pixel art background for a side-scrolling game: crisp square pixels on a strict pixel ' +
      'grid, small fine pixels, tiny limited palette, hard pixel edges, no anti-aliasing, no gradients, no dithering. ' +
      'A plain single flat light blue sky (#63c0ff) with several small pixel clouds of different sizes scattered in ' +
      'the middle of the image; no cloud touches the top edge and the top rows are plain sky. The bottom third is two ' +
      'overlapping layers of rolling pixel hills with stepped pixel slopes in two flat green-teal tones, the nearer ' +
      'layer darker, with a few tiny pixel trees on the ridges. The hills reach the bottom edge. No buildings, ' +
      'no sun, no text, no border.',
    ground:
      'Authentic 8-bit NES-era pixel art ground texture for a side-scrolling game, flat front view filling the ' +
      'entire image edge to edge: crisp square pixels on a strict pixel grid, small fine pixels, tiny limited palette, ' +
      'hard pixel edges, no gradients. The top third is green grass in two flat greens with small scattered pixel ' +
      'tufts and a jagged pixel fringe at its lower edge, below it brown dirt with a sparse pattern of darker pixel ' +
      'specks and a few small pixel stones. Perfectly horizontal layers, no sky, no objects, no text, no border.',
  },
}[STYLE_NAME];
const PIXEL_ART = STYLE_NAME === '8bit';
const TEAM = 'The paintwork is a strong saturated royal blue (#3b82d9) with dark grey metal details.';
const sprite = (subject) =>
  `${subject} ${STYLE} Background: perfectly flat uniform solid magenta ${KEY}, nothing else.`;

/**
 * cells: (8bit style) pixel-grid width requested for the whole image.
 * out: [fileName, width px, variant] — variant: blue (as generated) | red |
 * neutral (team colour desaturated) | dead (dark burnt grey).
 */
const SPRITES = [
  {
    name: 'heli',
    cells: 80,
    size: '1536x1024',
    prompt: sprite(
      `An attack helicopter gunship seen exactly from the side, nose pointing right, tail rotor on the left, ` +
        `landing skids, chin gun, glass cockpit canopy, main rotor drawn as a thin motion-blurred disc seen edge-on. ${TEAM}`,
    ),
    out: [['heli_left', 264, 'blue'], ['heli_right', 264, 'red']],
  },
  {
    name: 'tank',
    cells: 64,
    size: '1536x1024',
    prompt: sprite(
      `A main battle tank seen exactly from the side, facing right, long cannon pointing right, caterpillar tracks with road wheels. ${TEAM}`,
    ),
    out: [['tank_left', 200, 'blue'], ['tank_right', 200, 'red']],
  },
  {
    name: 'missileLauncher',
    cells: 56,
    size: '1536x1024',
    prompt: sprite(
      `A tracked mobile anti-aircraft missile launcher vehicle seen exactly from the side, facing right, ` +
        `with a rack of white-tipped missiles raised at 45 degrees pointing up and to the right. ${TEAM}`,
    ),
    out: [['missileLauncher_left', 176, 'blue'], ['missileLauncher_right', 176, 'red']],
  },
  {
    name: 'van',
    cells: 52,
    size: '1536x1024',
    prompt: sprite(
      `A boxy armoured military supply van / truck with four chunky wheels and a small radar dish on the roof, ` +
        `seen exactly from the side, driver cab at the right, facing right. ${TEAM}`,
    ),
    out: [['van_left', 168, 'blue'], ['van_right', 168, 'red']],
  },
  {
    name: 'infantry',
    cells: 24,
    size: '1024x1536',
    prompt: sprite(
      `A single infantry soldier walking to the right, full body from helmet to boots, seen from the side, holding a rifle. ` +
        `His uniform and helmet are strong saturated royal blue (#3b82d9), black boots, dark grey rifle.`,
    ),
    out: [['infantry_left', 64, 'blue'], ['infantry_right', 64, 'red']],
  },
  {
    name: 'engineer',
    cells: 24,
    size: '1024x1536',
    prompt: sprite(
      `A single combat engineer walking to the right, full body from helmet to boots, seen from the side, ` +
        `wearing a bright yellow hard hat and carrying a large wrench and a toolbox. ` +
        `His overalls are strong saturated royal blue (#3b82d9), black boots.`,
    ),
    out: [['engineer_left', 64, 'blue'], ['engineer_right', 64, 'red']],
  },
  {
    name: 'paratrooper',
    cells: 32,
    size: '1024x1536',
    prompt: sprite(
      `A paratrooper soldier hanging under an open round white parachute canopy with thin suspension lines, full figure, seen from the side. ` +
        `His uniform and helmet are strong saturated royal blue (#3b82d9).`,
    ),
    out: [['paratrooper_left', 96, 'blue'], ['paratrooper_right', 96, 'red']],
  },
  {
    name: 'turret',
    cells: 44,
    size: '1024x1024',
    prompt: sprite(
      `A fixed anti-aircraft gun turret emplacement: a low ring of sandbags and a concrete pedestal with a twin-barrel ` +
        `flak gun aimed up and to the right at 40 degrees, seen exactly from the side. ` +
        `The gun housing is strong saturated royal blue (#3b82d9), barrels dark grey, sandbags tan.`,
    ),
    out: [
      ['turret_left', 144, 'blue'],
      ['turret_right', 144, 'red'],
      ['turret_neutral', 144, 'neutral'],
      ['turret_dead', 144, 'dead'],
    ],
  },
  {
    name: 'balloon',
    cells: 48,
    size: '1536x1024',
    prompt: sprite(
      `A barrage balloon (fat blimp-shaped defensive balloon with three tail fins on the left), seen exactly from the side, ` +
        `fabric panels with seams. The fabric is strong saturated royal blue (#3b82d9). No cable, no ropes.`,
    ),
    out: [['balloon_left', 160, 'blue'], ['balloon_right', 160, 'red'], ['balloon_neutral', 160, 'neutral']],
  },
  {
    name: 'base',
    cells: 150,
    size: '1536x1024',
    prompt: sprite(
      `A fortified military headquarters building seen exactly from the side: reinforced grey concrete command bunker ` +
        `with a large hangar door, a radar dish and antenna mast on the flat roof, sandbags along the bottom, ` +
        `and a large strong saturated royal blue (#3b82d9) flag on a pole on the roof, blue painted trim stripes. Flat bottom edge.`,
    ),
    out: [['base_left', 520, 'blue'], ['base_right', 520, 'red']],
  },
  {
    name: 'bunker',
    cells: 64,
    size: '1536x1024',
    prompt: sprite(
      `A small low concrete pillbox bunker seen exactly from the side: weathered grey rounded concrete dome with a dark ` +
        `horizontal firing slit and a steel door in the middle, a few tan sandbags at each side. Flat bottom edge. No flag.`,
    ),
    out: [['bunker', 216, 'blue']],
  },
  {
    name: 'bunker_rubble',
    cells: 64,
    size: '1536x1024',
    prompt: sprite(
      `The destroyed ruins of a small concrete pillbox bunker seen from the side: a low heap of broken grey concrete ` +
        `chunks, bent rebar and scorched sandbags. Flat bottom edge. No fire, no smoke.`,
    ),
    out: [['bunker_rubble', 200, 'blue']],
  },
  {
    name: 'pad',
    cells: 120,
    size: '1536x1024',
    prompt: sprite(
      `A helicopter landing pad seen exactly from the side at ground level: a very wide, very thin low grey concrete ` +
        `slab platform with yellow-and-black hazard stripes along its front edge and a small lit beacon lamp at each end. ` +
        `Extremely wide and flat, about twelve times wider than tall.`,
    ),
    out: [['pad', 440, 'blue']],
  },
  {
    name: 'missile',
    cells: 32,
    size: '1536x1024',
    prompt: sprite(
      `A single small guided missile flying to the right, seen exactly from the side: slim white body, red nose cone, ` +
        `small grey fins, with a short bright orange-yellow rocket exhaust flame at the left end.`,
    ),
    out: [['missile', 104, 'blue']],
  },
  {
    name: 'explosion',
    cells: 48,
    size: '1024x1024',
    prompt: sprite(
      `A single round fiery explosion burst: bright white-yellow core, orange fireball, dark red edges and a few ` +
        `dark smoke puffs and flying sparks, roughly circular.`,
    ),
    out: [['explosion', 256, 'blue']],
  },
  {
    name: 'bg_sky',
    cells: 256,
    size: '1536x1024',
    opaque: true,
    prompt: BG.sky,
    // full frame, just resized
    out: [['bg_sky', 1536, 'opaque']],
  },
  {
    name: 'ground',
    cells: 256,
    size: '1536x1024',
    opaque: true,
    prompt: BG.ground,
    // crop: fraction of the image height [top, bottom] kept as the ground strip
    crop: [0.02, 0.4],
    out: [['ground', 1024, 'opaque']],
  },
];

// ---------------------------------------------------------------- generation

const exists = (p) => access(p).then(() => true, () => false);

async function generate(spec) {
  let prompt = spec.prompt;
  if (PIXEL_ART && spec.cells) {
    // ask for a grid close to the on-screen size (about one cell per world unit),
    // so the game never has to shrink the art below its own pixel grid
    const [w, h] = spec.size.split('x').map(Number);
    prompt +=
      ` Extremely low resolution: the entire image is a ${spec.cells}x${Math.round((spec.cells * h) / w)} pixel grid, ` +
      `and every pixel is one big uniform square block. Do not add finer detail than that grid allows.`;
  }
  const body = { model: MODEL, prompt, size: spec.size, quality: QUALITY, n: 1 };
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${BASE_URL}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ''}`,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const json = await res.json();
      const item = json.data?.[0];
      if (item?.b64_json) return Buffer.from(item.b64_json, 'base64');
      if (item?.url) return Buffer.from(await (await fetch(item.url)).arrayBuffer());
      throw new Error(`${spec.name}: response had no image`);
    }
    const text = await res.text();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 4) {
      throw new Error(`${spec.name}: HTTP ${res.status} ${text.slice(0, 400)}`);
    }
    console.log(`  ${spec.name}: HTTP ${res.status}, retrying (${attempt})`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
}

// ----------------------------------------------------------- post-processing

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** Removes the flat magenta backdrop (alpha from colour distance + despill). */
function chromaKey(px, width, height) {
  // actual key colour = average of the four corners (the model never hits #FF00FF exactly)
  let kr = 0, kg = 0, kb = 0;
  for (const [x, y] of [[2, 2], [width - 3, 2], [2, height - 3], [width - 3, height - 3]]) {
    const i = (y * width + x) * 4;
    kr += px[i] / 4; kg += px[i + 1] / 4; kb += px[i + 2] / 4;
  }
  const T0 = 60, T1 = 130;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const d = Math.hypot(r - kr, g - kg, b - kb);
    let a = d <= T0 ? 0 : d >= T1 ? 1 : (d - T0) / (T1 - T0);
    // magenta-ness: how far red & blue both exceed green
    const spill = Math.min(r, b) - g;
    if (a > 0 && spill > 25) {
      // edge pixel tinted by the backdrop: pull red/blue down toward green
      const k = Math.min(1, (spill - 25) / 80);
      px[i] = r - (r - g) * k * 0.8;
      px[i + 2] = b - (b - g) * k * 0.8;
      a *= 1 - 0.5 * k;
    }
    px[i + 3] = Math.round(px[i + 3] * a);
  }
}

/** Recolours only the blue team paint, leaving everything else untouched. */
function recolor(px, variant) {
  if (variant === 'blue' || variant === 'opaque') return;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    let [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
    if (variant === 'dead') {
      s *= 0.12;
      l *= 0.5;
    } else if (h >= 185 && h <= 265 && s > 0.18) {
      if (variant === 'red') {
        h = h - 213 + 6; // blue #3b82d9 → red #c94434
        s = Math.min(1, s * 0.95);
      } else if (variant === 'neutral') {
        h = 50;
        s *= 0.14;
        l = l * 0.9 + 0.05;
      }
    } else continue;
    const [r, g, b] = hslToRgb(h, s, l);
    px[i] = r; px[i + 1] = g; px[i + 2] = b;
  }
}

/**
 * Pixel art from the model is drawn as big square cells on a (non-integer)
 * grid. Finds that grid's cell size and offset from where colour edges fall:
 * edges at multiples of the true period p all share one phase, so the
 * resultant length of sum(e[x] * exp(2*pi*i*x/p)) peaks at p (and at p/2, p/3…;
 * the largest near-maximal period is the real cell).
 */
function detectGrid(px, W, H) {
  const ex = new Float64Array(W), ey = new Float64Array(H);
  for (let y = 1; y < H; y++) {
    for (let x = 1; x < W; x++) {
      const i = (y * W + x) * 4, l = i - 4, u = i - W * 4;
      if (Math.abs(px[i] - px[l]) + Math.abs(px[i + 1] - px[l + 1]) + Math.abs(px[i + 2] - px[l + 2]) > 60) ex[x]++;
      if (Math.abs(px[i] - px[u]) + Math.abs(px[i + 1] - px[u + 1]) + Math.abs(px[i + 2] - px[u + 2]) > 60) ey[y]++;
    }
  }
  const resultant = (e, p) => {
    let re = 0, im = 0, tot = 0;
    for (let x = 0; x < e.length; x++) {
      if (!e[x]) continue;
      const a = (2 * Math.PI * x) / p;
      re += e[x] * Math.cos(a); im += e[x] * Math.sin(a); tot += e[x];
    }
    return { r: Math.hypot(re, im) / (tot || 1), phase: ((Math.atan2(im, re) / (2 * Math.PI)) * p + p) % p };
  };
  let scores = [], max = 0;
  for (let p = 4; p <= 64; p += 0.01) {
    const r = resultant(ex, p).r + resultant(ey, p).r;
    scores.push([p, r]);
    if (r > max) max = r;
  }
  let cell = scores[0][0];
  for (const [p, r] of scores) if (r >= 0.85 * max) cell = p; // largest near-max period
  // refine to the local peak around the pick
  let best = 0;
  for (const [p, r] of scores) if (Math.abs(p - cell) < 0.3 && r > best) { best = r; cell = p; }
  return { cell, x0: resultant(ex, cell).phase, y0: resultant(ey, cell).phase, confidence: best / 2 };
}

/** Rebuilds the native low-res image: one output pixel per grid cell (median of the cell's core). */
function sampleCells(px, W, H, grid) {
  const { cell, x0, y0 } = grid;
  const cols = Math.floor((W - x0) / cell), rows = Math.floor((H - y0) / cell);
  const out = Buffer.alloc(cols * rows * 4);
  const m = cell * 0.25; // skip the blurry rim of each cell
  const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const xa = Math.ceil(x0 + c * cell + m), xb = Math.floor(x0 + (c + 1) * cell - m);
      const ya = Math.ceil(y0 + r * cell + m), yb = Math.floor(y0 + (r + 1) * cell - m);
      const ch = [[], [], []];
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const i = (y * W + x) * 4;
        ch[0].push(px[i]); ch[1].push(px[i + 1]); ch[2].push(px[i + 2]);
      }
      const o = (r * cols + c) * 4;
      out[o] = med(ch[0]); out[o + 1] = med(ch[1]); out[o + 2] = med(ch[2]); out[o + 3] = 255;
    }
  }
  return { data: out, width: cols, height: rows };
}

/** 8-bit path: snap to the art's own pixel grid so every outline stays exactly one cell wide. */
async function processPixelArt(spec, rawPath) {
  const { data, info } = await sharp(rawPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const grid = detectGrid(data, info.width, info.height);
  const low = sampleCells(data, info.width, info.height, grid);
  const raw = { width: low.width, height: low.height, channels: 4 };
  let base;
  if (spec.opaque) {
    let img = sharp(low.data, { raw });
    if (spec.crop) {
      const top = Math.round(low.height * spec.crop[0]);
      img = img.extract({ left: 0, top, width: low.width, height: Math.round(low.height * spec.crop[1]) - top });
    }
    base = await img.png().toBuffer();
  } else {
    // hard key: a cell is either backdrop or sprite, never a blend
    const d = low.data, k = [d[0], d[1], d[2]];
    for (let i = 0; i < d.length; i += 4) {
      const magenta = Math.min(d[i], d[i + 2]) - d[i + 1];
      if (Math.hypot(d[i] - k[0], d[i + 1] - k[1], d[i + 2] - k[2]) < 110 || magenta > 110) d[i + 3] = 0;
    }
    // drop leftover purple fringe cells on the silhouette edge
    const W = low.width, clear = [];
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0 || Math.min(d[i], d[i + 2]) - d[i + 1] < 30) continue;
      const x = (i / 4) % W;
      const open = (j) => j < 0 || j >= d.length || d[j + 3] === 0;
      if ((x > 0 && open(i - 4)) || (x < W - 1 && open(i + 4)) || open(i - W * 4) || open(i + W * 4)) clear.push(i);
    }
    for (const i of clear) d[i + 3] = 0;
    base = await sharp(d, { raw }).trim({ threshold: 1 }).png().toBuffer();
  }
  for (const [file, width, variant] of spec.out) {
    const { data: px, info: bi } = await sharp(base).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    recolor(px, variant);
    // stored at native resolution (one image pixel per art pixel); the renderer
    // must scale by whole numbers with smoothing off. `width` is unused here.
    void width;
    let out = sharp(px, { raw: bi });
    if (variant === 'opaque') out = out.removeAlpha();
    const buf = await out.webp({ lossless: true, effort: 6 }).toBuffer();
    await writeFile(resolve(OUT_DIR, `${file}.webp`), buf);
    console.log(
      `  ${file}.webp  ${bi.width}x${bi.height} cells  (grid ${grid.cell.toFixed(2)}px, conf ${grid.confidence.toFixed(2)})  ${(buf.length / 1024).toFixed(1)} KB`,
    );
  }
}

async function processSpec(spec) {
  const rawPath = resolve(RAW_DIR, `${spec.name}.png`);
  if (!(await exists(rawPath))) {
    console.log(`  ${spec.name}: no raw image, skipped`);
    return;
  }
  if (PIXEL_ART) return processPixelArt(spec, rawPath);
  let base;
  if (spec.opaque) {
    let img = sharp(rawPath).removeAlpha();
    if (spec.crop) {
      const meta = await sharp(rawPath).metadata();
      const top = Math.round(meta.height * spec.crop[0]);
      const bottom = Math.round(meta.height * spec.crop[1]);
      img = img.extract({ left: 0, top, width: meta.width, height: bottom - top });
    }
    base = await img.png().toBuffer();
  } else {
    const { data, info } = await sharp(rawPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    chromaKey(data, info.width, info.height);
    base = await sharp(data, { raw: info }).trim({ threshold: 12 }).png().toBuffer();
  }
  for (const [file, width, variant] of spec.out) {
    const { data, info } = await sharp(base)
      .resize({ width, kernel: 'lanczos3' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    recolor(data, variant);
    let out = sharp(data, { raw: info });
    if (variant === 'opaque') out = out.removeAlpha();
    const buf = await out.webp({ quality: variant === 'opaque' ? 82 : 90, alphaQuality: 95, effort: 6 }).toBuffer();
    await writeFile(resolve(OUT_DIR, `${file}.webp`), buf);
    console.log(`  ${file}.webp  ${info.width}x${info.height}  ${(buf.length / 1024).toFixed(1)} KB`);
  }
}

// ---------------------------------------------------------------------- main

const args = argv;
const flag = (name) => args.includes(name);
const onlyArg = args.indexOf('--only');
const only = onlyArg >= 0 ? new Set(args[onlyArg + 1].split(',')) : null;
const selected = SPRITES.filter((s) => !only || only.has(s.name));

await mkdir(RAW_DIR, { recursive: true });
await mkdir(OUT_DIR, { recursive: true });

if (!flag('--process-only')) {
  const todo = [];
  for (const spec of selected) {
    if (flag('--force') || !(await exists(resolve(RAW_DIR, `${spec.name}.png`)))) todo.push(spec);
  }
  if (todo.length > 0 && !process.env.OPENAI_API_KEY) {
    console.error('OPENAI_API_KEY is not set.');
    process.exit(1);
  }
  console.log(`Generating ${todo.length} image(s) with ${MODEL} (quality ${QUALITY})`);
  const failures = [];
  const CONCURRENCY = 3;
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < todo.length) {
        const spec = todo[next++];
        try {
          const buf = await generate(spec);
          await writeFile(resolve(RAW_DIR, `${spec.name}.png`), buf);
          console.log(`  generated ${spec.name}`);
        } catch (e) {
          failures.push(e.message);
          console.error(`  FAILED ${e.message}`);
        }
      }
    }),
  );
  if (failures.length > 0) process.exitCode = 1;
}

console.log('Post-processing');
for (const spec of selected) await processSpec(spec);
