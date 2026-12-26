import type { Camera } from '../core/camera';
import type { Helicopter } from '../entities/helicopter';
import { SIDE_COLOR } from '../render/draw';
import { BASE_X, PRICES, WORLD_WIDTH, type Side, type UnitType } from '../world/constants';
import type { World } from '../world/world';

const RADAR_HEIGHT = 44;

const TYPE_LABEL: Record<UnitType, string> = {
  tank: 'TANK',
  missileLauncher: 'LAUNCHER',
  van: 'VAN',
  infantry: 'INFANTRY',
  engineer: 'ENGINEER',
};

export interface HudMessage {
  text: string;
  until: number; // world.time when it expires
}

export function drawHud(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  world: World,
  player: Helicopter,
  width: number,
  message: HudMessage | null,
  paused: boolean,
): void {
  drawRadar(ctx, cam, world, width);
  drawFundsAndQueue(ctx, world);
  drawSupplies(ctx, player, width);

  if (message && world.time < message.until) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.font = '16px monospace';
    ctx.textAlign = 'center';
    const w = ctx.measureText(message.text).width + 24;
    ctx.fillRect(width / 2 - w / 2, RADAR_HEIGHT + 14, w, 26);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(message.text, width / 2, RADAR_HEIGHT + 32);
    ctx.textAlign = 'left';
  }

  if (paused && world.status === 'playing') {
    overlay(ctx, width, ctx.canvas.height, 'PAUSED', 'Press P to resume');
  } else if (world.status !== 'playing') {
    const playerWon = world.status === 'leftWins';
    overlay(
      ctx,
      width,
      ctx.canvas.height,
      playerWon ? 'VICTORY!' : 'DEFEAT',
      playerWon ? 'Your van reached the enemy base. Press R to restart.' : 'Press R to restart.',
    );
  }
}

function drawRadar(ctx: CanvasRenderingContext2D, cam: Camera, world: World, width: number): void {
  ctx.fillStyle = 'rgba(10, 25, 12, 0.85)';
  ctx.fillRect(0, 0, width, RADAR_HEIGHT);
  ctx.strokeStyle = '#2f5a33';
  ctx.strokeRect(0.5, 0.5, width - 1, RADAR_HEIGHT - 1);

  const rx = (worldX: number) => (worldX / WORLD_WIDTH) * width;
  const midY = RADAR_HEIGHT * 0.62;

  // bases
  for (const side of ['left', 'right'] as Side[]) {
    ctx.fillStyle = SIDE_COLOR[side];
    ctx.fillRect(rx(BASE_X[side]) - 3, midY - 8, 6, 12);
  }

  // structures
  for (const b of world.bunkers) {
    if (b.dead) continue;
    ctx.fillStyle = b.side === 'neutral' ? '#9a9a8a' : SIDE_COLOR[b.side];
    ctx.fillRect(rx(b.x) - 2, midY - 4, 4, 4);
  }
  for (const t of world.turrets) {
    ctx.fillStyle = t.dead ? '#555' : t.side === 'neutral' ? '#9a9a8a' : SIDE_COLOR[t.side];
    ctx.fillRect(rx(t.x) - 1.5, midY - 6, 3, 6);
  }
  for (const bl of world.balloons) {
    if (bl.dead) continue;
    ctx.fillStyle = '#ddd';
    ctx.fillRect(rx(bl.x) - 1, midY - 12, 2, 2);
  }

  // ground units
  for (const u of world.units) {
    ctx.fillStyle = SIDE_COLOR[u.side];
    ctx.fillRect(rx(u.x) - 1.5, midY, 3, 4);
  }

  // helicopters (altitude shown on radar)
  for (const h of world.helicopters) {
    if (h.dead) continue;
    ctx.fillStyle = h.side === 'left' ? '#9fd4ff' : '#ffb3a6';
    const hy = midY - 4 - (h.y / 420) * (RADAR_HEIGHT * 0.45);
    ctx.beginPath();
    ctx.moveTo(rx(h.x), hy - 3);
    ctx.lineTo(rx(h.x) + 4, hy + 3);
    ctx.lineTo(rx(h.x) - 4, hy + 3);
    ctx.fill();
  }

  // current camera view window
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.strokeRect(rx(cam.x), 1.5, rx(cam.viewWidth), RADAR_HEIGHT - 3);
}

function drawFundsAndQueue(ctx: CanvasRenderingContext2D, world: World): void {
  const y = RADAR_HEIGHT + 18;
  ctx.font = '14px monospace';
  ctx.fillStyle = '#fff';
  ctx.fillText(`FUNDS ${world.funds.left}`, 10, y);

  const queue = world.queues.left;
  if (queue.length > 0) {
    const head = queue[0];
    const rest = queue.length - 1;
    ctx.fillStyle = '#d7e8d0';
    ctx.fillText(
      `BUILDING ${TYPE_LABEL[head.type]} ${head.timeLeft.toFixed(1)}s${rest > 0 ? ` (+${rest})` : ''}`,
      10,
      y + 18,
    );
  }

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '11px monospace';
  ctx.fillText(
    `ORDER: T tank(${PRICES.tank})  M launcher(${PRICES.missileLauncher})  V van(${PRICES.van})  I infantry(${PRICES.infantry})  E engineer(${PRICES.engineer})`,
    10,
    y + 36,
  );
}

function drawSupplies(ctx: CanvasRenderingContext2D, h: Helicopter, width: number): void {
  const x = width - 310;
  let y = RADAR_HEIGHT + 18;
  ctx.font = '13px monospace';

  // fuel bar
  ctx.fillStyle = '#fff';
  ctx.fillText('FUEL', x, y);
  ctx.fillStyle = '#000';
  ctx.fillRect(x + 48, y - 11, 120, 12);
  ctx.fillStyle = h.fuel < 25 ? '#e25822' : '#3fbf3f';
  ctx.fillRect(x + 48, y - 11, 120 * (h.fuel / 100), 12);

  y += 20;
  ctx.fillStyle = '#fff';
  ctx.fillText(
    `AMMO ${Math.floor(h.ammo)}  BOMB ${Math.floor(h.bombs)}  MSL ${Math.floor(h.missiles)}  MEN ${Math.floor(h.men)}`,
    x,
    y,
  );

  y += 20;
  ctx.fillText(`HP ${Math.max(0, Math.ceil(h.hp))}/${h.maxHp}`, x, y);
  if (h.dead) {
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`RESPAWN ${h.respawnTimer.toFixed(1)}s`, x + 90, y);
  }
}

export function drawMenu(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  difficulty: 'easy' | 'normal' | 'hard',
  graphics: 'classic' | 'enhanced' | null = null, // null: no sprites bundled, hide the option
): void {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 46px monospace';
  ctx.fillText('ARMOR ALLEY', width / 2, height / 2 - 110);
  ctx.fillStyle = '#fff';
  ctx.font = '15px monospace';

  const lines = [
    'Mouse: fly helicopter   Shift/Click: gun   Z: bomb   X: smart missile',
    'Space: paratrooper      T/M/V/I/E: order units      F: auto-flip   P: pause   G: graphics',
    'Get your VAN to the enemy base to win. Land on the H pad to rearm.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 - 56 + i * 22));

  ctx.font = '17px monospace';
  const opts: Array<['easy' | 'normal' | 'hard', string]> = [
    ['easy', '1 EASY'],
    ['normal', '2 NORMAL'],
    ['hard', '3 HARD'],
  ];
  opts.forEach(([key, label], i) => {
    ctx.fillStyle = key === difficulty ? '#ffd23e' : 'rgba(255,255,255,0.5)';
    ctx.fillText(key === difficulty ? `[ ${label} ]` : label, width / 2 + (i - 1) * 170, height / 2 + 40);
  });

  if (graphics) {
    ctx.font = '15px monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const mark = (m: string) => (m === graphics ? `[ ${m.toUpperCase()} ]` : m.toUpperCase());
    ctx.fillText(`G GRAPHICS:  ${mark('classic')}   ${mark('enhanced')}`, width / 2, height / 2 + 66);
  }

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px monospace';
  const blink = Math.floor(performance.now() / 500) % 2 === 0;
  if (blink) ctx.fillText('CLICK TO START', width / 2, height / 2 + 104);
  ctx.textAlign = 'left';
}

function overlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: string,
  subtitle: string,
): void {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 42px monospace';
  ctx.fillText(title, width / 2, height / 2 - 12);
  ctx.font = '16px monospace';
  ctx.fillText(subtitle, width / 2, height / 2 + 22);
  ctx.textAlign = 'left';
}
