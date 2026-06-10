// Verifies the single-file build works when opened via file:// (double-click).
// Run: node scripts/check-dist.mjs  (after npm run build)
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
});

await page.goto(pathToFileURL(resolve('dist/index.html')).href, { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.mouse.click(640, 360); // start from menu
await page.waitForTimeout(1500);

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
