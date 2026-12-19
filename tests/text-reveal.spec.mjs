import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ALLOW = '.site-header, .skip, .sr-only, [data-no-reveal], .shop-head, .shop-button, .shop-buy-bar, .contact-menu, [data-contact], [role="dialog"], .hero-dials';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const root = [join(ROOT, '.vercel', 'output', 'static'), join(ROOT, 'dist', 'client')].find((d) => existsSync(join(d, 'index.html')));
if (!root) { console.error('Run npm run build first.'); process.exit(1); }

const pages = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== '_astro') walk(p); }
    else if (name === 'index.html') pages.push('/' + relative(root, dir).replace(/\\/g, '/') + (dir === root ? '' : '/'));
  }
})(root);
const urls = pages.map((p) => p.replace(/^\/\//, '/')).filter((p) => !/^\/(canvas|keystatic)/.test(p)).sort();

const server = createServer((req, res) => {
  let path = decodeURIComponent((req.url || '/').split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  const file = [join(root, path), join(root, path, 'index.html')].find((f) => f.startsWith(root) && existsSync(f) && statSync(f).isFile());
  if (!file) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(4331, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4331';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const failures = [];
let checked = 0;

for (const url of urls) {
  await page.goto(BASE + url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, { timeout: 20000 }).catch(() => {});

  const blocks = await page.evaluate((ALLOW) => {
    const closed = (el) => {
      const clip = getComputedStyle(el).clipPath || '';
      if (!clip || clip === 'none') return false;
      const match = /inset\(([^)]+)\)/.exec(clip);
      if (!match) return true;
      const parts = match[1].trim().split(/\s+/);
      const right = parts.length >= 2 ? parts[1] : parts[0];
      const left = parts.length === 4 ? parts[3] : '0px';
      const width = el.getBoundingClientRect().width;
      const px = (value) => (value.endsWith('%') ? (parseFloat(value) / 100) * width : parseFloat(value));
      return width - px(left) - px(right) < 4;
    };
    const out = [];
    let id = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!/\S/.test(n.textContent)) continue;
      const el = n.parentElement;
      if (!el || el.closest(ALLOW) || el.closest('script, style, noscript, svg, template')) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (r.top + scrollY < innerHeight) continue;
      const mask = el.closest('[data-clip-arm]');
      const stable = mask?.parentElement || el.closest('.is-revealed') || el;
      if (seen.has(stable)) continue;
      seen.add(stable);
      stable.dataset.revealTest = String(++id);
      const probe = mask || stable;
      const style = getComputedStyle(probe);
      out.push({
        id,
        text: (stable.textContent || '').trim().slice(0, 50),
        host: !!(mask || stable.classList.contains('is-revealed')),
        armed: !!mask,
        mask: mask ? closed(mask) : false,
        opacity: +style.opacity,
        filter: style.filter,
        transform: style.transform,
      });
    }
    return out;
  }, ALLOW);

  for (const b of blocks) {
    checked += 1;
    if (!b.host || !b.armed) failures.push(`${url}: no clip reveal on "${b.text}"`);
    else if (!b.mask) failures.push(`${url}: "${b.text}" not masked to its text before entry`);
    else if (/blur\((?!0px)/.test(b.filter) || b.opacity < 0.99) failures.push(`${url}: "${b.text}" still fades (${b.opacity}, ${b.filter})`);
  }

  for (const b of blocks.filter((x) => x.armed)) {
    await page.evaluate((id) => {
      const el = document.querySelector(`[data-reveal-test="${id}"]`);
      el?.scrollIntoView({ block: 'center' });
    }, b.id);
    const end = await page.waitForFunction((id) => {
      const el = document.querySelector(`[data-reveal-test="${id}"]`);
      if (!el) return false;
      const mask = el.querySelector('[data-clip-arm]');
      if (mask) return false;
      const style = getComputedStyle(el);
      const clip = style.clipPath;
      const open = !clip || clip === 'none';
      const still = !/blur\((?!0px)/.test(style.filter) && +style.opacity > 0.99;
      return open && still;
    }, b.id, { timeout: 4000 }).then(() => true).catch(() => false);
    if (!end) failures.push(`${url}: "${b.text}" did not finish the clip wipe`);
  }
  console.log(`${url}: ${blocks.length} below-the-fold text blocks`);
}

await browser.close();
server.close();
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`text reveal OK: ${checked} blocks on ${urls.length} pages`);
