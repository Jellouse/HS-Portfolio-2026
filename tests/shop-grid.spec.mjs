// /shop is a fullscreen vase gallery: one product per screen, edge to edge,
// controls on the page margins, and the mobile crop below 760.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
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
await new Promise((r) => server.listen(4341, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4341';

const failures = [];
const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures.push(label); };

const browser = await chromium.launch();
const read = (page) => page.evaluate(() => {
  const nav = document.querySelector('[data-arrow-nav]');
  const gallery = document.querySelector('[data-nav-gallery]');
  const img = document.querySelector('[data-nav-photo]');
  const pill = document.querySelector('[data-nav-project]');
  const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
  return {
    screen: nav?.dataset.screen,
    kind: nav?.dataset.kind,
    cover: nav?.classList.contains('is-cover'),
    gallery: box(gallery),
    photo: box(img),
    src: img?.currentSrc || '',
    natural: [img?.naturalWidth || 0, img?.naturalHeight || 0],
    pill: (pill?.textContent || '').replace(/\s+/g, ' ').trim(),
    pillBox: pill ? box(pill) : [0, 0, 0, 0],
    href: pill?.getAttribute('href') || '',
    dots: (() => {
      const el = document.querySelector('[data-nav-dots]');
      if (!el || el.hidden || getComputedStyle(el).display === 'none') return 0;
      return el.querySelectorAll('.arrow-dot').length;
    })(),
    on: [...document.querySelectorAll('.arrow-dot')].indexOf(document.querySelector('.arrow-dot.is-on')),
    back: box(document.querySelector('[data-dir="up"]')),
    prev: box(document.querySelector('[data-dir="left"]')),
    next: box(document.querySelector('[data-dir="right"]')),
  };
});

for (const [name, vp, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['phone', { width: 390, height: 695 }, true]]) {
  const page = await browser.newPage({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  await page.goto(`${BASE}/shop/`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.screen === 'shop', null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const first = await read(page);

  check(first.screen === 'shop' && first.kind === 'gallery', `${name}: /shop opens the shop gallery`);
  check(first.cover === true, `${name}: gallery is fullscreen`);
  const layout = await page.evaluate(() => {
    const r = document.documentElement.getBoundingClientRect();
    return [Math.round(r.width), Math.round(r.height)];
  });
  check(
    first.gallery[0] === 0 && first.gallery[1] === 0 && first.gallery[2] === layout[0] && first.gallery[3] === layout[1],
    `${name}: gallery covers the viewport (${first.gallery.join('x')})`,
  );
  if (!mobile) {
    check(
      first.photo[1] + first.photo[3] > vp.height,
      `${name}: the vase continues past the frame (${first.photo.join('x')})`,
    );
  }
  check(first.dots === 0, `${name}: no gallery indicator`);
  check(/^Type \d+ \d+€$/.test(first.pill) && first.href.startsWith('/shop/'), `${name}: pill reads "${first.pill}" -> ${first.href}`);

  const pad = mobile ? 20 : 48;
  const gapX = (start, end, size) => Math.round(start + (end - start - size) / 2);
  const prevX = mobile
    ? gapX(0, first.pillBox[0], first.prev[2])
    : Math.round(vp.width * 0.13 - first.prev[2] / 2);
  const nextX = mobile
    ? gapX(first.pillBox[0] + first.pillBox[2], vp.width, first.next[2])
    : Math.round(vp.width - vp.width * 0.13 - first.next[2] / 2);
  check(first.prev[0] === prevX, `${name}: previous sits in its side gap (${first.prev[0]}, expected ${prevX})`);
  check(first.next[0] === nextX, `${name}: next sits in its side gap (${first.next[0]}, expected ${nextX})`);
  check(first.back[1] === pad, `${name}: back sits ${pad}px from the top (${first.back[1]})`);

  check(first.natural[0] > 0 && first.natural[1] > first.natural[0], `${name}: uncropped portrait (${first.natural.join('x')})`);

  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  const second = await read(page);
  check(second.src !== first.src, `${name}: next moves to the second vase`);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(500);
  check((await read(page)).src === first.src, `${name}: previous returns to the first vase`);

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.pathname === '/', null, { timeout: 10000 });
  check(true, `${name}: back leaves the shop`);

  await page.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\nshop gallery: ${failures.length} failed`);
  process.exit(1);
}
console.log('\nshop gallery: ok');
