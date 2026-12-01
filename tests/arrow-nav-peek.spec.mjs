import { chromium, devices } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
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
await new Promise((r) => server.listen(4367, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4367/';

const failures = [];
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures.push(label); };

const peekState = () => {
  const root = document.querySelector('[data-nav-peek]');
  const left = document.querySelector('[data-nav-peek-left]');
  const right = document.querySelector('[data-nav-peek-right]');
  const entries = (el) =>
    el && !el.hidden
      ? [...el.querySelectorAll('a')].map((a) => ({ title: a.textContent || '', href: a.getAttribute('href') || '' }))
      : [];
  const leftEntries = entries(left);
  const rightEntries = entries(right);
  return {
    hidden: !root || root.hidden,
    left: leftEntries.map((item) => item.title),
    right: rightEntries.map((item) => item.title),
    leftHrefs: leftEntries.map((item) => item.href),
    rightHrefs: rightEntries.map((item) => item.href),
    leftAlign: left ? getComputedStyle(left).textAlign : '',
    rightAlign: right ? getComputedStyle(right).textAlign : '',
    color: left ? getComputedStyle(left).color : '',
  };
};

const browser = await chromium.launch();
const targets = [
  { name: 'desktop', options: { viewport: { width: 1440, height: 900 } } },
  { name: 'iphone', options: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } } },
];

for (const target of targets) {
  const tag = target.name;
  const context = await browser.newContext({ ...target.options, colorScheme: 'light' });
  const page = await context.newPage();
  await page.route(/\/_vercel\/(insights|speed-insights)\//, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const nav = document.querySelector('[data-arrow-nav]');
    return nav && nav.classList.contains('is-controls') && !nav.classList.contains('is-intro');
  }, null, { timeout: 20000 });

  const landing = await page.evaluate(peekState);
  check(landing.hidden, `${tag}: peek hidden on landing`);

  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.screen === 'physical', null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const physical = await page.evaluate(peekState);
  check(!physical.hidden, `${tag}: peek visible on Physical`);
  check(physical.left.includes('Industrial Bloom'), `${tag}: Product titles include Industrial Bloom (${physical.left.join(', ')})`);
  check(physical.right.includes('Analogue Store'), `${tag}: Space titles include Analogue Store (${physical.right.join(', ')})`);
  check(physical.right.includes('Analogue stickers'), `${tag}: Space titles include Analogue stickers`);
  check(physical.leftHrefs.includes('/work/industrial-bloom/'), `${tag}: Industrial Bloom links to project (${physical.leftHrefs.join(', ')})`);
  check(physical.rightHrefs.includes('/work/analogue-counters/'), `${tag}: Analogue Store links to project (${physical.rightHrefs.join(', ')})`);
  check(physical.leftAlign === 'left', `${tag}: left list is left-aligned`);
  check(physical.rightAlign === 'right', `${tag}: right list is right-aligned`);
  check(physical.color === 'rgba(0, 0, 0, 0.4)' || physical.color.includes('0.4'), `${tag}: peek uses muted color (${physical.color})`);

  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.screen === 'landing', null, { timeout: 10000 });
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.screen === 'digital', null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const digital = await page.evaluate(peekState);
  check(!digital.hidden, `${tag}: peek visible on Digital`);
  check(digital.left.length > 0, `${tag}: Web titles present (${digital.left.join(', ')})`);
  check(digital.right.length > 0, `${tag}: 3D titles present (${digital.right.join(', ')})`);

  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.kind === 'gallery', null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const gallery = await page.evaluate(peekState);
  check(gallery.hidden, `${tag}: peek hidden in gallery`);

  await context.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('arrow-nav-peek: ok');
