// Product detail strips. Type 120 opts into the crop layout. The other
// products keep the equal-card strip, with no crop cards and no side arrows.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
};
const root = [join(ROOT, '.vercel', 'output', 'static'), join(ROOT, 'dist', 'client')].find((d) => existsSync(join(d, 'index.html')));
if (!root) {
  console.error('Run npm run build first.');
  process.exit(1);
}

const server = createServer((req, res) => {
  let path = decodeURIComponent((req.url || '/').split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  const file = [join(root, path), join(root, path, 'index.html')].find((f) => f.startsWith(root) && existsSync(f) && statSync(f).isFile());
  if (!file) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(4351, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4351';

const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures.push(label);
};

const browser = await chromium.launch();

const readStrip = (page) =>
  page.evaluate(() => {
    const detail = document.querySelector('.shop-detail');
    const cards = [...document.querySelectorAll('.shop-card:not([data-clone])')];
    const hero = cards.find((card) => card.classList.contains('is-hero'));
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const arrows = [...document.querySelectorAll('.shop-strip-arrow')].map((el) => ({
      hidden: getComputedStyle(el).display === 'none',
      box: box(el),
    }));
    return {
      layout: detail?.getAttribute('data-layout') || 'strip',
      cards: cards.map((card) => ({
        hero: card.classList.contains('is-hero'),
        crop: card.getAttribute('data-crop') || '',
        label: (card.querySelector('.shop-card-label')?.textContent || '').trim(),
        src: card.querySelector('img')?.currentSrc || card.querySelector('img')?.getAttribute('src') || '',
        box: box(card),
      })),
      hero: hero ? box(hero) : null,
      arrows,
      buy: (document.querySelector('[data-buy]')?.textContent || '').replace(/\s+/g, ' ').trim(),
      back: !!document.querySelector('[data-project-back]'),
    };
  });

{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/shop/120/?t=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const view = await readStrip(page);
  check(view.layout === 'crops', '120 desktop uses the crop layout');
  check(view.cards.length === 3, `120 desktop has three cards (${view.cards.length})`);
  check(view.cards[0]?.crop === 'bottom' && view.cards[0]?.label === 'Laser cut cork base', '120 left card is the cork crop');
  check(view.cards[1]?.hero && view.cards[1]?.label === 'Type 120', '120 middle card is the hero');
  check(view.cards[2]?.crop === 'top' && view.cards[2]?.label === 'Solid aluminium', '120 right card is the aluminium crop');
  check(view.cards.every((card) => /master|avif|webp/.test(card.src)), '120 cards use the master render');
  check(!view.cards.some((card) => /detail\/images/.test(card.src)), '120 no longer uses the dark detail photos');
  check(view.hero && Math.abs(view.hero.w - 324) <= 2 && Math.abs(view.hero.h - 500) <= 2, `120 hero is 324x500 (${view.hero?.w}x${view.hero?.h})`);
  const trackMid = await page.evaluate(() => {
    const track = document.querySelector('[data-shop-track]');
    const r = track.getBoundingClientRect();
    return r.left + track.clientWidth / 2;
  });
  check(view.hero && Math.abs(view.hero.x + view.hero.w / 2 - trackMid) <= 2, `120 hero is centred (${view.hero?.x})`);
  check(view.cards[0] && Math.abs(view.cards[0].box.w - 568) <= 2, `120 side card is 568 wide (${view.cards[0]?.box.w})`);
  check(view.cards[0] && view.cards[0].box.x < 0, `120 left card runs off the viewport (${view.cards[0]?.box.x})`);
  check(view.cards[2] && view.cards[2].box.x + view.cards[2].box.w > 1440, '120 right card runs off the viewport');
  check(view.arrows.length === 2 && view.arrows.every((arrow) => !arrow.hidden), '120 desktop shows both arrows');
  check(view.arrows[0] && Math.abs(view.arrows[0].box.x + view.arrows[0].box.w / 2 - 68) <= 3, `120 left arrow sits near 68px (${view.arrows[0]?.box.x})`);
  check(view.back, '120 keeps the back button');
  check(/Buy/.test(view.buy), `120 keeps the buy bar (${view.buy})`);

  const before = await page.evaluate(() => document.querySelector('[data-shop-track]')?.scrollLeft || 0);
  await page.click('[data-shop-step="right"]');
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => {
    const track = document.querySelector('[data-shop-track]');
    const current = document.querySelector('.shop-card[aria-current="true"]:not([data-clone])');
    return { left: track?.scrollLeft || 0, label: current?.querySelector('.shop-card-label')?.textContent || '' };
  });
  check(after.left > before + 40, '120 right arrow moves the strip');
  check(after.label === 'Solid aluminium', `120 right arrow centres the next card (${after.label})`);
  await page.close();
}

{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/shop/120/?t=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const view = await readStrip(page);
  check(view.layout === 'crops', '120 phone uses the crop layout');
  check(view.hero && view.hero.w > 280 && view.hero.w < 330, `120 phone keeps a single-card strip (${view.hero?.w})`);
  check(view.arrows.every((arrow) => arrow.hidden), '120 phone hides the arrows');
  const labels = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.shop-card:not([data-clone])')];
    return cards.map((card) => {
      const label = card.querySelector('.shop-card-label');
      const img = card.querySelector('img');
      if (!label || !img) return { onVase: false };
      const a = label.getBoundingClientRect();
      const b = img.getBoundingClientRect();
      const cx = a.left + a.width / 2;
      const cy = a.top + a.height / 2;
      if (cx < b.left || cx > b.right || cy < b.top || cy > b.bottom) return { onVase: false, label: label.textContent.trim() };
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const x = Math.round(((cx - b.left) / b.width) * img.naturalWidth);
      const y = Math.round(((cy - b.top) / b.height) * img.naturalHeight);
      const alpha = ctx.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data[3];
      return { onVase: alpha > 16, label: label.textContent.trim(), alpha };
    });
  });
  check(labels.every((item) => !item.onVase), `120 phone labels sit off the vase (${JSON.stringify(labels)})`);
  await page.close();
}

for (const slug of ['660', '28', '490']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/shop/${slug}/?t=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const view = await readStrip(page);
  check(view.layout === 'strip', `${slug} keeps the equal-card strip`);
  check(view.arrows.length === 0, `${slug} has no crop-layout arrows`);
  check(view.cards.every((card) => !card.crop), `${slug} cards are not vase crops`);
  const widths = view.cards.map((card) => card.box.w);
  check(widths.length > 0 && widths.every((w) => Math.abs(w - widths[0]) <= 1), `${slug} cards stay the same width (${widths.join(',')})`);
  await page.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
