import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const root = [join(ROOT, '.vercel', 'output', 'static'), join(ROOT, 'dist', 'client')].find((d) => existsSync(join(d, 'index.html')));
if (!root) { console.error('Run npm run build first.'); process.exit(1); }
const server = createServer((req, res) => {
  let path = decodeURIComponent((req.url || '/').split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  const file = [join(root, path), join(root, path, 'index.html')].find((f) => f.startsWith(root) && existsSync(f) && statSync(f).isFile());
  if (!file) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(4362, '127.0.0.1', r));

const failures = [];
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures.push(label); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.route(/\/_vercel\/(insights|speed-insights)\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
await page.goto('http://127.0.0.1:4362/', { waitUntil: 'load' });
await page.waitForFunction(() => {
  const nav = document.querySelector('[data-arrow-nav]');
  return nav && nav.dataset.ready === '1' && nav.classList.contains('is-intro');
}, null, { timeout: 10000 });

const before = await page.evaluate(() => {
  const nav = document.querySelector('[data-arrow-nav]');
  return {
    screen: nav?.dataset.screen,
    intro: nav?.classList.contains('is-intro') || false,
    controls: nav?.classList.contains('is-controls') || false,
  };
});
check(before.screen === 'landing' && before.intro, `pressed while intro still running (screen ${before.screen}, intro ${before.intro})`);

const t0 = Date.now();
await page.keyboard.press('ArrowLeft');
await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.screen === 'digital', null, { timeout: 5000 });
const waited = Date.now() - t0;
const after = await page.evaluate(() => {
  const nav = document.querySelector('[data-arrow-nav]');
  return { screen: nav?.dataset.screen, intro: nav?.classList.contains('is-intro') || false };
});
check(after.screen === 'digital', `left arrow opens Digital (screen ${after.screen})`);
check(!after.intro, 'intro class is gone after the key');
check(waited < 2500, `travel started before the intro would have finished (${waited}ms)`);

await browser.close();
server.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('arrow-nav-intro-keys: ok');
