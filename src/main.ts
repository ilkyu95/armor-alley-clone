import { EnemyCommander } from './ai/enemyCommander';
import { Camera } from './core/camera';
import { Input } from './core/input';
import { Helicopter } from './entities/helicopter';
import { drawWorld } from './render/draw';
import { drawHud, type HudMessage } from './ui/hud';
import { MAX_ALTITUDE, PRICES, type UnitType } from './world/constants';
import { World } from './world/world';
import { clamp } from './core/math';

const UPDATE_HZ = 60;
const FIXED_DT = 1 / UPDATE_HZ;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

function resize(): void {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const input = new Input();
input.attach(canvas);
const camera = new Camera();

let world: World;
let player: Helicopter;
let enemy: EnemyCommander;
let paused = false;
let message: HudMessage | null = null;

function reset(seed: number): void {
  world = new World(seed);
  player = new Helicopter('left', world);
  world.helicopters.push(player);
  enemy = new EnemyCommander('right');
  paused = false;
  message = null;
}
reset(20260610);

function showMessage(text: string): void {
  message = { text, until: world.time + 2.2 };
}

const ORDER_KEYS: Array<[string, UnitType]> = [
  ['KeyT', 'tank'],
  ['KeyM', 'missileLauncher'],
  ['KeyV', 'van'],
  ['KeyI', 'infantry'],
];

const TYPE_NAME: Record<UnitType, string> = {
  tank: 'TANK',
  missileLauncher: 'MISSILE LAUNCHER',
  van: 'VAN',
  infantry: 'INFANTRY',
};

function update(dt: number): void {
  if (input.wasPressed('KeyP', 'Escape')) paused = !paused;
  if (world.status !== 'playing' && input.wasPressed('KeyR')) {
    reset((Date.now() & 0xffffff) | 1);
    input.endTick();
    return;
  }
  if (paused || world.status !== 'playing') {
    input.endTick();
    return;
  }

  // helicopter intents from mouse/keyboard (Armor Alley web controls)
  const mouse = camera.toWorld(input.mouseX, input.mouseY);
  player.target.x = mouse.x;
  player.target.y = clamp(mouse.y, 0, MAX_ALTITUDE);
  // wasPressed() included so a tap shorter than one update tick still registers
  player.firingGun =
    input.isDown('ShiftLeft', 'ShiftRight') ||
    input.mouseDown ||
    input.wasPressed('ShiftLeft', 'ShiftRight') ||
    input.wasClicked();
  player.droppingBomb =
    input.isDown('KeyZ', 'ControlLeft', 'ControlRight') ||
    input.wasPressed('KeyZ', 'ControlLeft', 'ControlRight');
  if (input.wasPressed('KeyX')) player.requestMissile = true;
  if (input.wasPressed('Space')) player.requestTrooper = true;
  if (input.wasPressed('KeyF')) {
    player.autoFlip = !player.autoFlip;
    showMessage(`AUTO-FLIP ${player.autoFlip ? 'ON' : 'OFF'}`);
  }

  for (const [code, type] of ORDER_KEYS) {
    if (input.wasPressed(code)) {
      if (world.order('left', type)) {
        showMessage(`${TYPE_NAME[type]} ORDERED (-${PRICES[type]})`);
      } else {
        showMessage(`INSUFFICIENT FUNDS — ${TYPE_NAME[type]} COSTS ${PRICES[type]}`);
      }
    }
  }

  enemy.update(world, dt);
  world.update(dt);

  if (player.missileFailed) showMessage('NO MISSILE TARGET / OUT OF MISSILES');

  input.endTick();
}

function render(): void {
  camera.update(canvas.width, canvas.height, player.x);
  drawWorld(ctx, camera, world, canvas.width, canvas.height);
  drawHud(ctx, camera, world, player, canvas.width, message, paused);
}

let last = performance.now();
let accumulator = 0;

function frame(now: number): void {
  // cap to avoid spiral of death after a background tab pause
  accumulator = Math.min(accumulator + (now - last) / 1000, 0.25);
  last = now;
  while (accumulator >= FIXED_DT) {
    update(FIXED_DT);
    accumulator -= FIXED_DT;
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
