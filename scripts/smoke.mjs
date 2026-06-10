// Headless smoke test: load the game, play a few seconds, screenshot.
// Run: node scripts/smoke.mjs  (dev server must be on :5173)
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
});

await page.goto('http://localhost:5173', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.screenshot({ path: 'scripts/smoke-0-menu.png' });

// start the game from the menu (click; difficulty defaults to normal)
await page.mouse.move(640, 360);
await page.mouse.click(640, 360);
await page.waitForTimeout(500);

// fly the helicopter with the mouse (AA-style control)
await page.mouse.move(900, 250);
await page.waitForTimeout(1500);

// fire the gun (Shift), order a tank (T), a van (V), an engineer (E)
await page.keyboard.down('Shift');
await page.waitForTimeout(700);
await page.keyboard.up('Shift');
await page.keyboard.press('t');
await page.keyboard.press('v');
await page.keyboard.press('e');
await page.waitForTimeout(1200);

await page.screenshot({ path: 'scripts/smoke-1.png' });

// drop a bomb and a paratrooper while flying right
await page.mouse.move(1100, 200);
await page.keyboard.press('z');
await page.keyboard.press(' ');
await page.waitForTimeout(1500);
await page.screenshot({ path: 'scripts/smoke-2.png' });

// canvas should have non-uniform pixels (i.e., something rendered)
const rendered = await page.evaluate(() => {
  const c = document.getElementById('game');
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const first = [d[0], d[1], d[2]];
  for (let i = 4; i < d.length; i += 4) {
    if (d[i] !== first[0] || d[i + 1] !== first[1] || d[i + 2] !== first[2]) return true;
  }
  return false;
});

console.log(JSON.stringify({ rendered, errors }, null, 2));
await browser.close();
process.exit(errors.length === 0 && rendered ? 0 : 1);
