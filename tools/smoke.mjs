// Single-checkout smoke test. Serve only the same assets as the app preview.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { isAllowedPreviewFile } from './preview.mjs';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json'
};
const server = createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  // Offline HTML has no declared icon. Satisfy Chromium's automatic root icon request.
  if (file === 'favicon.ico') return res.writeHead(204).end();
  if (isAllowedPreviewFile(file)) {
    try {
      const bytes = await readFile(new URL('../' + file, import.meta.url));
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' }).end(bytes);
      return;
    } catch { /* Missing assets fail below. */ }
  }
  res.writeHead(404).end();
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/';
const errors = [];
let browser;
try {
  browser = await chromium.launch();
  for (const [width, height] of [[1280, 800], [390, 844], [844, 390]]) {
    const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.location().url + ': ' + m.text()); });
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('#boardSvg > *').first().waitFor({ state: 'attached' });
    assert.ok(await page.isVisible('#boardSvg'));
    const problems = await page.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('overflow');
      if (/\{\{[^}]+\}\}|\$\{[^}]+\}|\bundefined\b/.test(document.body.innerText)) issues.push('placeholder');
      const buttons = [...document.querySelectorAll('button, select')].filter(b => b.getClientRects().length);
      for (const [i, button] of buttons.entries()) {
        const a = button.getBoundingClientRect();
        const x = a.left + a.width / 2, y = a.top + a.height / 2;
        if (x >= 0 && x < innerWidth && y >= 0 && y < innerHeight && !button.disabled &&
            !button.contains(document.elementFromPoint(x, y))) issues.push('obscured ' + button.id);
        for (const other of buttons.slice(i + 1)) {
          const b = other.getBoundingClientRect();
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) {
            issues.push('overlap ' + button.id + '/' + other.id);
          }
        }
      }
      return issues;
    });
    assert.deepEqual(problems, [], width + 'px: ' + problems.join(', '));
    await page.evaluate(() => localStorage.setItem('dots-and-boxes-brilliant-state-v1', '{bad'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('#helpBtn');
    await page.waitForSelector('#helpDialog[open]');
    await page.keyboard.press('Escape');
    await page.goto(url + 'offline.html', { waitUntil: 'networkidle' });
    await page.context().setOffline(true);
    await page.click('#shareBtn');
    await page.waitForSelector('#shareDialog[open]');
    await page.keyboard.press('Escape');
    await page.locator('#evalBtn').evaluate(b => {
      for (let i = 0; i < 8; i++) b.click();
    });
    await page.click('#helpBtn');
    await page.waitForSelector('#helpDialog[open]');
    assert.ok(await page.isVisible('#boardSvg'));
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS desktop and mobile portrait/landscape, storage recovery, offline and rapid clicks');
} finally {
  await browser?.close();
  server.close();
}
