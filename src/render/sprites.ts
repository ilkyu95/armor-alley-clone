/**
 * Optional painted sprites ("enhanced" graphics). Render-layer only.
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

/**
 * Draws `img` scaled to `width` screen pixels (height follows the aspect
 * ratio). (x, y) is the anchor point; anchorX/anchorY are 0..1 fractions of
 * the sprite (0.5, 1 = bottom-center). `flip` mirrors horizontally.
 */
export function blit(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  anchorX = 0.5,
  anchorY = 1,
  flip = false,
  rotation = 0,
): void {
  const height = (width * img.naturalHeight) / img.naturalWidth;
  if (!flip && rotation === 0) {
    ctx.drawImage(img, x - width * anchorX, y - height * anchorY, width, height);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  if (rotation !== 0) ctx.rotate(rotation);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -width * anchorX, -height * anchorY, width, height);
  ctx.restore();
}
