import type { Camera } from '../core/camera';
import type { Helicopter } from '../entities/helicopter';
import type { Projectile } from '../entities/projectiles';
import type { Balloon, Bunker, Turret } from '../entities/structures';
import type { GroundUnit } from '../entities/units';
import {
  BASE_X,
  PAD_HALF_WIDTH,
  PAD_X,
  WORLD_WIDTH,
  type Side,
  type StructureSide,
} from '../world/constants';
import type { World } from '../world/world';
import { blit, getSprite, pixelScale, type GraphicsMode } from './sprites';

export const SIDE_COLOR: Record<Side, string> = { left: '#3b82d9', right: '#c94434' };
const STRUCT_COLOR: Record<StructureSide, string> = {
  left: '#3b82d9',
  right: '#c94434',
  neutral: '#8a8a7a',
};

/** Current frame's graphics mode; set by drawWorld, read by sprite(). */
let enhanced = false;
/** Screen pixels per sprite art pixel this frame (see pixelScale). */
let px = 1;

/** Sprite for `name` when enhanced graphics are on and the image is ready. */
function sprite(name: string): HTMLImageElement | undefined {
  return enhanced ? getSprite(name) : undefined;
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  world: World,
  width: number,
  height: number,
  mode: GraphicsMode = 'classic',
): void {
  enhanced = mode === 'enhanced';
  px = pixelScale(cam.scale);
  ctx.imageSmoothingEnabled = px < 1; // keep pixel art crisp at whole-number scales
  ctx.imageSmoothingQuality = 'high';
  drawBackground(ctx, cam, width, height);
  drawBases(ctx, cam);
  for (const b of world.bunkers) drawBunker(ctx, cam, b);
  for (const t of world.turrets) drawTurret(ctx, cam, t);
  for (const b of world.balloons) drawBalloon(ctx, cam, b, world.time);
  for (const u of world.units) drawUnit(ctx, cam, u);
  for (const h of world.helicopters) if (!h.dead) drawHelicopter(ctx, cam, h);
  for (const p of world.projectiles) drawProjectile(ctx, cam, p);
  for (const e of world.explosions) {
    const t = e.age / e.duration;
    const boom = sprite('explosion');
    if (boom) {
      ctx.globalAlpha = Math.min(1, (1 - t) * 1.6);
      // grows in whole-pixel-scale steps
      const size = e.radius * (1.2 + 2.2 * t) * cam.scale;
      const k = px * Math.max(1, Math.round(size / (boom.naturalWidth * px)));
      blit(ctx, boom, cam.sx(e.x), cam.sy(e.y), k, 0.5, 0.5);
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = t < 0.4 ? '#ffd23e' : '#e25822';
    ctx.beginPath();
    ctx.arc(cam.sx(e.x), cam.sy(e.y), e.radius * (0.4 + t) * cam.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawBackground(ctx: CanvasRenderingContext2D, cam: Camera, width: number, height: number): void {
  if (drawPaintedBackground(ctx, cam, width, height)) return;
  const sky = ctx.createLinearGradient(0, 0, 0, cam.groundScreenY);
  sky.addColorStop(0, '#6fb7dd');
  sky.addColorStop(1, '#cfeaf5');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, cam.groundScreenY);

  ctx.fillStyle = '#5a8f3c';
  ctx.fillRect(0, cam.groundScreenY, width, height - cam.groundScreenY);
  ctx.fillStyle = '#4a7a30';
  ctx.fillRect(0, cam.groundScreenY, width, 3 * cam.scale);

  // distance ticks every 1000 world units
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let x = 0; x <= WORLD_WIDTH; x += 1000) {
    const sx = cam.sx(x);
    if (sx < -10 || sx > width + 10) continue;
    ctx.fillRect(sx, cam.groundScreenY, 2, 8 * cam.scale);
  }
}

/** Painted sky/ground. Returns false when the sprites aren't available. */
function drawPaintedBackground(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  width: number,
  height: number,
): boolean {
  const sky = sprite('bg_sky');
  const ground = sprite('ground');
  if (!sky || !ground) return false;
  const gy = cam.groundScreenY;
  // sky: flat colour from the art's top-left pixel, then the scenery strip
  // anchored to the ground line; distant scenery scrolls slower (parallax)
  ctx.drawImage(sky, 0, 0, 1, 1, 0, 0, width, gy);
  const skyK = Math.max(1, Math.round(px * 4)); // distant scenery: chunkier pixels than units
  const skyTop = gy - sky.naturalHeight * skyK;
  // (stars go on after the hills so they can be limited to the open sky above them)
  tileMirrored(ctx, sky, -cam.x * cam.scale * 0.25, skyTop, skyK, width);
  drawNightSky(ctx, cam, skyTop, skyK, width);
  // ground: dirt colour from the art's bottom-left pixel, grass strip on top
  ctx.drawImage(ground, 0, ground.naturalHeight - 1, 1, 1, 0, gy, width, height - gy);
  const groundK = Math.max(1, Math.round(px * 2));
  tileMirrored(ctx, ground, -cam.x * cam.scale, gy - groundK, groundK, width);
  return true;
}

/** Cheap deterministic 0..1 hash (render-only; never feeds game logic). */
function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Stars and a moon as whole art pixels above the hill art; they drift very slowly. */
function drawNightSky(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  skyTop: number,
  k: number,
  width: number,
): void {
  const limit = skyTop + k * 20; // open sky reaches a little into the art's plain top rows
  const cell = Math.max(2, k); // one star = one sky art pixel
  const period = 1600; // star field repeats every `period` screen px
  const scroll = cam.x * cam.scale * 0.05;
  for (let i = 0; i < 90; i++) {
    const sx = (((hash01(i) * period - scroll) % period) + period) % period;
    const sy = hash01(i + 500) * limit;
    const bright = hash01(i + 900);
    ctx.fillStyle = bright > 0.8 ? '#ffffff' : bright > 0.4 ? '#aab4e8' : '#5d689e';
    for (let x = sx; x < width; x += period) {
      ctx.fillRect(Math.floor(x / cell) * cell, Math.floor(sy / cell) * cell, cell, cell);
    }
  }
  // blocky crescent moon, fixed on screen
  const m = cell * 2;
  const mx = Math.floor((width * 0.78) / m) * m;
  const my = Math.floor((limit * 0.22) / m) * m;
  for (let r = -4; r <= 4; r++) {
    for (let c = -4; c <= 4; c++) {
      if (c * c + r * r > 17) continue; // outside the disc
      if ((c - 2) * (c - 2) + (r + 1) * (r + 1) <= 11) continue; // bitten out by the shadow
      ctx.fillStyle = '#f2ecc0';
      ctx.fillRect(mx + c * m, my + r * m, m, m);
    }
  }
}

/**
 * Tiles `img` horizontally at `k` screen pixels per art pixel, mirroring every
 * other tile so the seams always match even though the art isn't seamless.
 */
function tileMirrored(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  offsetX: number,
  y: number,
  k: number,
  width: number,
  rows = img.naturalHeight, // only the top `rows` art rows are drawn
): void {
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  const w = img.naturalWidth * k;
  const h = rows * k;
  y = Math.round(y);
  const first = Math.floor(-offsetX / w);
  for (let i = first; offsetX + i * w < width; i++) {
    const x = Math.round(offsetX + i * w);
    if (i % 2 === 0) {
      ctx.drawImage(img, 0, 0, img.naturalWidth, rows, x, y, w, h);
    } else {
      ctx.save();
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, img.naturalWidth, rows, 0, 0, w, h);
      ctx.restore();
    }
  }
  ctx.imageSmoothingEnabled = smooth;
}

function drawFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  footY: number,
  topY: number,
  s: number,
  color: string,
): void {
  ctx.strokeStyle = '#2b2b2b';
  ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.beginPath();
  ctx.moveTo(x, footY);
  ctx.lineTo(x, topY);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, topY);
  ctx.lineTo(x + 15 * s, topY + 4.5 * s);
  ctx.lineTo(x, topY + 9 * s);
  ctx.fill();
}

function drawBases(ctx: CanvasRenderingContext2D, cam: Camera): void {
  for (const side of ['left', 'right'] as Side[]) {
    const s = cam.scale;
    const bx = cam.sx(BASE_X[side]);
    const gy = cam.groundScreenY;
    const baseImg = sprite(`base_${side}`);
    if (baseImg) {
      // art faces right (toward the enemy for the left side)
      blit(ctx, baseImg, bx, gy + px, px * 2, 0.5, 1, side === 'right');
    } else {
      // building
      ctx.fillStyle = '#7d7464';
      ctx.fillRect(bx - 45 * s, gy - 40 * s, 90 * s, 40 * s);
      ctx.fillStyle = '#665e50';
      ctx.fillRect(bx - 45 * s, gy - 48 * s, 90 * s, 8 * s);
      // flag
      ctx.strokeStyle = '#333';
      ctx.lineWidth = Math.max(1, 2 * s);
      ctx.beginPath();
      ctx.moveTo(bx, gy - 48 * s);
      ctx.lineTo(bx, gy - 86 * s);
      ctx.stroke();
      ctx.fillStyle = SIDE_COLOR[side];
      ctx.fillRect(bx, gy - 86 * s, 26 * s, 14 * s);
    }

    // landing pad
    const padX = cam.sx(PAD_X[side]);
    const padImg = sprite('pad');
    if (padImg) {
      // the art's width rarely matches the pad: draw its left end and its right
      // end, each cropped to half the pad, so the beacons sit on the pad's edges
      const cells = Math.min(padImg.naturalWidth, Math.ceil((PAD_HALF_WIDTH * s) / px) + 4);
      const w = cells * px;
      const h = padImg.naturalHeight * px;
      const cx = Math.round(padX);
      const top = Math.round(gy + px - h);
      ctx.drawImage(padImg, 0, 0, cells, padImg.naturalHeight, cx - w, top, w, h);
      ctx.drawImage(padImg, padImg.naturalWidth - cells, 0, cells, padImg.naturalHeight, cx, top, w, h);
      continue;
    }
    ctx.fillStyle = '#555';
    ctx.fillRect(padX - PAD_HALF_WIDTH * s, gy - 4 * s, PAD_HALF_WIDTH * 2 * s, 4 * s);
    ctx.fillStyle = '#ffd23e';
    ctx.font = `${Math.max(8, 10 * s)}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('H', padX, gy - 8 * s);
    ctx.textAlign = 'left';
  }
}

function drawBunker(ctx: CanvasRenderingContext2D, cam: Camera, b: Bunker): void {
  const s = cam.scale;
  const x = cam.sx(b.x);
  const gy = cam.groundScreenY;
  const bunkerImg = sprite(b.dead ? 'bunker_rubble' : 'bunker');
  if (bunkerImg) {
    const h = blit(ctx, bunkerImg, x, gy + px, px);
    if (!b.dead) drawFlag(ctx, x + 10 * s, gy - h * 0.9, gy - h * 0.9 - 20 * s, s, STRUCT_COLOR[b.side]);
    return;
  }
  if (b.dead) {
    // rubble mound
    ctx.fillStyle = '#6b6557';
    ctx.beginPath();
    ctx.moveTo(x - 20 * s, gy);
    ctx.lineTo(x, gy - 8 * s);
    ctx.lineTo(x + 20 * s, gy);
    ctx.fill();
    return;
  }
  // dome bunker
  ctx.fillStyle = '#7d7464';
  ctx.beginPath();
  ctx.arc(x, gy, 21 * s, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#4a443a';
  ctx.fillRect(x - 5 * s, gy - 8 * s, 10 * s, 8 * s); // doorway
  // ownership flag
  ctx.strokeStyle = '#333';
  ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.beginPath();
  ctx.moveTo(x + 14 * s, gy - 14 * s);
  ctx.lineTo(x + 14 * s, gy - 34 * s);
  ctx.stroke();
  ctx.fillStyle = STRUCT_COLOR[b.side];
  ctx.fillRect(x + 14 * s, gy - 34 * s, 13 * s, 8 * s);
}

function drawTurret(ctx: CanvasRenderingContext2D, cam: Camera, t: Turret): void {
  const s = cam.scale;
  const x = cam.sx(t.x);
  const gy = cam.groundScreenY;
  const turretImg = sprite(t.dead ? 'turret_dead' : `turret_${t.side}`);
  let spriteH = 0;
  if (turretImg) {
    // art aims up-right; the right side's turrets face the other way
    spriteH = blit(ctx, turretImg, x, gy + px, px, 0.5, 1, t.side === 'right');
  } else {
    const color = t.dead ? '#5a5a5a' : STRUCT_COLOR[t.side];
    // base pedestal
    ctx.fillStyle = '#4a443a';
    ctx.fillRect(x - 9 * s, gy - 12 * s, 18 * s, 12 * s);
    // rotating head + barrel
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, gy - 14 * s, 7 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, gy - 14 * s);
    ctx.rotate(t.dead ? 0.9 : -0.5); // disabled turret droops
    ctx.fillRect(0, -1.5 * s, 16 * s, 3 * s);
    ctx.restore();
  }
  if (!t.dead && t.hp < t.maxHp) {
    ctx.fillStyle = '#000';
    const barY = turretImg ? gy - spriteH - 6 * s : gy - 30 * s;
    ctx.fillRect(x - 10 * s, barY, 20 * s, 3 * s);
    ctx.fillStyle = '#3fbf3f';
    ctx.fillRect(x - 10 * s, barY, 20 * s * (t.hp / t.maxHp), 3 * s);
  }
}

function drawBalloon(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  b: Balloon,
  time: number,
): void {
  if (b.dead) return;
  const s = cam.scale;
  const x = cam.sx(b.x);
  const bob = Math.sin(time * 1.3 + b.x) * 4; // visual only; collision uses b.y
  const y = cam.sy(b.y + b.h / 2) + bob * s;
  // tether chain
  ctx.strokeStyle = sprite(`balloon_${b.side}`) ? 'rgba(170,180,210,0.6)' : 'rgba(40,40,40,0.55)';
  ctx.lineWidth = Math.max(1, 1 * s);
  ctx.beginPath();
  ctx.moveTo(x, y + 12 * s);
  ctx.lineTo(x, cam.groundScreenY);
  ctx.stroke();
  const balloonImg = sprite(`balloon_${b.side}`);
  if (balloonImg) {
    blit(ctx, balloonImg, x, y, px, 0.5, 0.5);
    return;
  }
  // gas bag + fins
  ctx.fillStyle = STRUCT_COLOR[b.side];
  ctx.beginPath();
  ctx.ellipse(x, y, 14 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x - 12 * s, y, 4 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawUnit(ctx: CanvasRenderingContext2D, cam: Camera, u: GroundUnit): void {
  const s = cam.scale;
  const x = cam.sx(u.x);
  const gy = cam.groundScreenY;
  const color = SIDE_COLOR[u.side];
  ctx.fillStyle = color;

  const unitImg = sprite(`${u.type}_${u.side}`);
  let spriteH = 0;
  if (unitImg) {
    // art faces right; the right side advances leftward
    spriteH = blit(ctx, unitImg, x, gy + px, px, 0.5, 1, u.side === 'right');
  } else switch (u.type) {
    case 'tank': {
      ctx.fillRect(x - 18 * s, gy - 12 * s, 36 * s, 8 * s); // hull
      ctx.fillRect(x - 8 * s, gy - 17 * s, 16 * s, 6 * s); // turret
      const dir = u.side === 'left' ? 1 : -1;
      ctx.fillRect(x + (dir > 0 ? 8 : -24) * s, gy - 15 * s, 16 * s, 2.5 * s); // barrel
      ctx.fillStyle = '#2c2c2c';
      ctx.fillRect(x - 18 * s, gy - 5 * s, 36 * s, 5 * s); // treads
      break;
    }
    case 'missileLauncher': {
      ctx.fillRect(x - 15 * s, gy - 9 * s, 30 * s, 6 * s);
      ctx.save();
      ctx.translate(x, gy - 9 * s);
      ctx.rotate(u.side === 'left' ? -0.6 : 0.6);
      ctx.fillRect(-3 * s, -14 * s, 6 * s, 14 * s); // tilted missile rack
      ctx.restore();
      ctx.fillStyle = '#2c2c2c';
      ctx.fillRect(x - 15 * s, gy - 4 * s, 30 * s, 4 * s);
      break;
    }
    case 'van': {
      ctx.fillRect(x - 16 * s, gy - 16 * s, 24 * s, 13 * s); // box
      ctx.fillRect(x + 8 * s, gy - 11 * s, 8 * s, 8 * s); // cab
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.arc(x - 9 * s, gy - 3 * s, 3 * s, 0, Math.PI * 2);
      ctx.arc(x + 9 * s, gy - 3 * s, 3 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'infantry':
    case 'engineer': {
      ctx.fillRect(x - 2 * s, gy - 10 * s, 4 * s, 7 * s); // body
      // engineers wear a yellow hard hat
      ctx.fillStyle = u.type === 'engineer' ? '#ffd23e' : color;
      ctx.beginPath();
      ctx.arc(x, gy - 12 * s, 2.5 * s, 0, Math.PI * 2); // head
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(x - 3 * s, gy - 3 * s, 2 * s, 3 * s); // legs
      ctx.fillRect(x + 1 * s, gy - 3 * s, 2 * s, 3 * s);
      break;
    }
  }

  // health bar when damaged
  if (u.hp < u.maxHp) {
    const barY = unitImg ? gy - spriteH - 6 * s : gy - 24 * s;
    ctx.fillStyle = '#000';
    ctx.fillRect(x - 14 * s, barY, 28 * s, 3 * s);
    ctx.fillStyle = '#3fbf3f';
    ctx.fillRect(x - 14 * s, barY, 28 * s * Math.max(0, u.hp / u.maxHp), 3 * s);
  }
}

function drawHelicopter(ctx: CanvasRenderingContext2D, cam: Camera, h: Helicopter): void {
  const s = cam.scale;
  const x = cam.sx(h.x);
  const y = cam.sy(h.y + h.h / 2); // body center
  const heliImg = sprite(`heli_${h.side}`);
  if (heliImg) {
    // art faces right (no tilt: rotating pixel art would smear it)
    blit(ctx, heliImg, x, y, px, 0.5, 0.5, h.facing < 0);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(h.facing, 1);

  ctx.fillStyle = SIDE_COLOR[h.side];
  // fuselage
  ctx.beginPath();
  ctx.ellipse(0, 0, 16 * s, 7 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // tail boom + rotor
  ctx.fillRect(-30 * s, -2 * s, 16 * s, 3 * s);
  ctx.fillRect(-32 * s, -8 * s, 3 * s, 8 * s);
  // cockpit window
  ctx.fillStyle = '#cfeaf5';
  ctx.beginPath();
  ctx.ellipse(8 * s, -2 * s, 5 * s, 3.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // skids
  ctx.strokeStyle = '#2c2c2c';
  ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.beginPath();
  ctx.moveTo(-12 * s, 9 * s);
  ctx.lineTo(12 * s, 9 * s);
  ctx.stroke();
  // main rotor (spin illusion via stretch)
  ctx.strokeStyle = '#222';
  ctx.beginPath();
  ctx.moveTo(-20 * s, -10 * s);
  ctx.lineTo(20 * s, -10 * s);
  ctx.stroke();

  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, cam: Camera, p: Projectile): void {
  const s = cam.scale;
  const x = cam.sx(p.x);
  const y = cam.sy(p.y);
  switch (p.kind) {
    case 'bullet':
      ctx.fillStyle = '#ffe28a';
      ctx.fillRect(x - 2 * s, y - 1 * s, 4 * s, 2 * s);
      break;
    case 'shell':
      ctx.fillStyle = enhanced ? '#c9ced8' : '#333'; // light on the night sky
      ctx.fillRect(x - 3 * s, y - 2 * s, 6 * s, 3 * s);
      break;
    case 'bomb':
      ctx.fillStyle = enhanced ? '#b4bac6' : '#222';
      ctx.beginPath();
      ctx.ellipse(x, y, 3 * s, 5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'missile': {
      const angle = Math.atan2(-p.vy, p.vx); // screen y is inverted
      const missileImg = sprite('missile');
      if (missileImg) {
        blit(ctx, missileImg, x, y, px, 0.6, 0.5, false, angle);
        break;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = '#444';
      ctx.fillRect(-7 * s, -2 * s, 14 * s, 4 * s);
      ctx.fillStyle = '#ff9d2e';
      ctx.fillRect(-12 * s, -1.5 * s, 5 * s, 3 * s); // exhaust
      ctx.restore();
      break;
    }
    case 'paratrooper': {
      const paraImg = sprite(`paratrooper_${p.side}`);
      if (paraImg) {
        blit(ctx, paraImg, x, y + 2 * s, px, 0.5, 1);
        break;
      }
      ctx.strokeStyle = '#eee';
      ctx.lineWidth = Math.max(1, 1.5 * s);
      ctx.beginPath();
      ctx.arc(x, y - 10 * s, 8 * s, Math.PI, 0); // canopy
      ctx.stroke();
      ctx.fillStyle = SIDE_COLOR[p.side];
      ctx.fillRect(x - 2 * s, y - 6 * s, 4 * s, 8 * s);
      break;
    }
  }
}
