import { clamp } from './core/math';

const WORLD_WIDTH = 8000;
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

// M0 placeholder state: a "helicopter" dot drifting across the battlefield
// to prove the fixed-timestep loop and camera scroll work end to end.
const state = {
  heliX: 200,
  heliY: 200,
  cameraX: 0,
};

function update(dt: number): void {
  state.heliX = clamp(state.heliX + 60 * dt, 0, WORLD_WIDTH);
  state.cameraX = clamp(state.heliX - canvas.width / 2, 0, WORLD_WIDTH - canvas.width);
}

function render(): void {
  const w = canvas.width;
  const h = canvas.height;
  const groundY = h - 80;

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, '#7ec8e3');
  sky.addColorStop(1, '#cfeef7');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, groundY);

  // ground
  ctx.fillStyle = '#5a8f3c';
  ctx.fillRect(0, groundY, w, h - groundY);

  // world-position markers every 500 units so scrolling is visible
  ctx.fillStyle = '#3c6428';
  ctx.font = '12px monospace';
  for (let x = 0; x <= WORLD_WIDTH; x += 500) {
    const sx = x - state.cameraX;
    if (sx < -50 || sx > w + 50) continue;
    ctx.fillRect(sx, groundY - 10, 2, 10);
    ctx.fillText(String(x), sx + 4, groundY - 2);
  }

  // placeholder helicopter
  const hx = state.heliX - state.cameraX;
  ctx.fillStyle = '#222';
  ctx.fillRect(hx - 16, state.heliY - 6, 32, 12);
  ctx.fillRect(hx - 22, state.heliY - 10, 44, 2);

  ctx.fillStyle = '#000';
  ctx.fillText(`x=${state.heliX.toFixed(0)} cam=${state.cameraX.toFixed(0)}`, 10, 20);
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
