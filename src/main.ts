import { EnemyCommander } from './ai/enemyCommander';
import { HeliPilot } from './ai/heliPilot';
import { Sfx } from './audio/sfx';
import { Camera } from './core/camera';
import { Input } from './core/input';
import { clamp } from './core/math';
import { Helicopter } from './entities/helicopter';
import { drawWorld } from './render/draw';
import {
  loadGraphicsMode,
  saveGraphicsMode,
  SPRITES_AVAILABLE,
  type GraphicsMode,
} from './render/sprites';
import { drawHud, drawMenu, type HudMessage } from './ui/hud';
import { MAX_ALTITUDE, PRICES, type Difficulty, type UnitType } from './world/constants';
import { World, type GameEvent } from './world/world';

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
const sfx = new Sfx();

let phase: 'menu' | 'playing' = 'menu';
let difficulty: Difficulty = 'normal';
let world: World;
let player: Helicopter;
let commander: EnemyCommander;
let pilot: HeliPilot;
let paused = false;
let message: HudMessage | null = null;
let shake = 0;
let jinglePlayed = false;
let graphics: GraphicsMode = loadGraphicsMode();

/** G switches between classic vector shapes and painted sprites (render-only). */
function pollGraphicsToggle(): void {
  if (!SPRITES_AVAILABLE || !input.wasPressed('KeyG')) return;
  graphics = graphics === 'enhanced' ? 'classic' : 'enhanced';
  saveGraphicsMode(graphics);
  if (phase === 'playing') showMessage(`GRAPHICS: ${graphics.toUpperCase()}`);
}

function newWorld(seed: number): void {
  world = new World(seed, difficulty);
  world.loadMap();
  player = new Helicopter('left', world);
  world.helicopters.push(player);
  const enemyHeli = new Helicopter('right', world);
  world.helicopters.push(enemyHeli);
  commander = new EnemyCommander('right');
  pilot = new HeliPilot(enemyHeli, world.difficulty);
  paused = false;
  message = null;
  shake = 0;
  jinglePlayed = false;
}
newWorld(20260610); // menu backdrop world; replaced on start

function showMessage(text: string): void {
  message = { text, until: world.time + 2.2 };
}

const ORDER_KEYS: Array<[string, UnitType]> = [
  ['KeyT', 'tank'],
  ['KeyM', 'missileLauncher'],
  ['KeyV', 'van'],
  ['KeyI', 'infantry'],
  ['KeyE', 'engineer'],
];

const TYPE_NAME: Record<UnitType, string> = {
  tank: 'TANK',
  missileLauncher: 'MISSILE LAUNCHER',
  van: 'VAN',
  infantry: 'INFANTRY',
  engineer: 'ENGINEER',
};

function updateMenu(): void {
  pollGraphicsToggle();
  if (input.wasPressed('Digit1')) difficulty = 'easy';
  if (input.wasPressed('Digit2')) difficulty = 'normal';
  if (input.wasPressed('Digit3')) difficulty = 'hard';
  if (input.wasClicked()) {
    sfx.init(); // user gesture unlocks audio
    newWorld((Date.now() & 0xffffff) | 1);
    phase = 'playing';
  }
  input.endTick();
}

function updateGame(dt: number): void {
  pollGraphicsToggle();
  if (input.wasPressed('KeyP', 'Escape')) paused = !paused;
  if (world.status !== 'playing' && input.wasPressed('KeyR')) {
    phase = 'menu';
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

  commander.update(world, dt);
  pilot.update(world, dt);
  world.update(dt);
  handleEvents(world.drainEvents());

  if (player.missileFailed) showMessage('NO MISSILE TARGET / OUT OF MISSILES');

  input.endTick();
}

function handleEvents(events: GameEvent[]): void {
  const viewMin = camera.x - 250;
  const viewMax = camera.x + camera.viewWidth + 250;
  for (const e of events) {
    if (e.type === 'win') {
      if (!jinglePlayed) {
        jinglePlayed = true;
        sfx.jingle(world.status === 'leftWins');
      }
      continue;
    }
    if (e.x < viewMin || e.x > viewMax) continue; // off-screen: silent
    sfx.play(e.type);
    if (e.type === 'explosion') {
      shake = Math.min(14, shake + 5);
    }
  }
}

function render(): void {
  camera.update(canvas.width, canvas.height, player.x);

  shake *= 0.86;
  const ox = (Math.random() - 0.5) * shake; // render-only jitter, not game logic
  const oy = (Math.random() - 0.5) * shake;
  ctx.save();
  ctx.translate(ox, oy);
  drawWorld(ctx, camera, world, canvas.width, canvas.height, graphics);
  ctx.restore();

  if (phase === 'menu') {
    drawMenu(ctx, canvas.width, canvas.height, difficulty, SPRITES_AVAILABLE ? graphics : null);
  } else {
    drawHud(ctx, camera, world, player, canvas.width, message, paused);
  }
}

let last = performance.now();
let accumulator = 0;

function frame(now: number): void {
  // cap to avoid spiral of death after a background tab pause
  accumulator = Math.min(accumulator + (now - last) / 1000, 0.25);
  last = now;
  while (accumulator >= FIXED_DT) {
    if (phase === 'menu') updateMenu();
    else updateGame(FIXED_DT);
    accumulator -= FIXED_DT;
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
