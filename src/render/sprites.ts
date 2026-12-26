/**
 * Optional 8-bit pixel-art sprites ("enhanced" graphics). Render-layer only.
 *
 * Images live in src/assets/sprites/*.webp and are produced by
 * scripts/gen-sprites.mjs. The glob is resolved at build time, so the game
 * still builds and runs with no sprite files at all: every draw call falls
 * back to the classic vector shapes when its sprite is missing.
 */

export type GraphicsMode = 'classic' | 'enhanced';

const urls = import.meta.glob('../assets/sprites/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const images = new Map<string, HTMLImageElement>();

for (const [path, url] of Object.entries(urls)) {
  const name = path.slice(path.lastIndexOf('/') + 1, -'.webp'.length);
  const img = new Image();
  img.onload = () => images.set(name, img); // only usable once decoded
  img.src = url;
}

/** True when at least one sprite file was bundled (enhanced mode is meaningful). */
export const SPRITES_AVAILABLE = Object.keys(urls).length > 0;

export function getSprite(name: string): HTMLImageElement | undefined {
  return images.get(name);
}

const STORAGE_KEY = 'aa.graphics';

export function loadGraphicsMode(): GraphicsMode {
  if (!SPRITES_AVAILABLE) return 'classic';
  try {
    return localStorage.getItem(STORAGE_KEY) === 'classic' ? 'classic' : 'enhanced';
  } catch {
    return 'enhanced'; // storage blocked (e.g. some file:// contexts)
  }
}

export function saveGraphicsMode(mode: GraphicsMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* preference just won't persist */
  }
}

/** World units covered by one art pixel at scale 1 (sprites are drawn ~2 art pixels per unit). */
const UNITS_PER_CELL = 0.5;

/**
 * Screen pixels per art pixel for the current camera. Pixel art only survives
 * whole-number scaling (anything else makes one-pixel outlines uneven), so
 * this is 1, 2, 3…; on small canvases it drops to an exact half, which is
 * drawn smoothed (a clean 2:1 average).
 */
export function pixelScale(camScale: number): number {
  const ideal = camScale * UNITS_PER_CELL;
  return ideal < 0.7 ? 0.5 : Math.max(1, Math.round(ideal));
}

/**
 * Draws `img` at `k` screen pixels per art pixel, snapped to whole pixels.
 * (x, y) is the anchor point; anchorX/anchorY are 0..1 fractions of the
 * sprite (0.5, 1 = bottom-center). `flip` mirrors horizontally.
 * Returns the drawn height in screen pixels.
 */
export function blit(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  k: number,
  anchorX = 0.5,
  anchorY = 1,
  flip = false,
  rotation = 0,
): number {
  const width = img.naturalWidth * k;
  const height = img.naturalHeight * k;
  if (!flip && rotation === 0) {
    ctx.drawImage(img, Math.round(x - width * anchorX), Math.round(y - height * anchorY), width, height);
    return height;
  }
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (rotation !== 0) ctx.rotate(rotation);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, Math.round(-width * anchorX), Math.round(-height * anchorY), width, height);
  ctx.restore();
  return height;
}
