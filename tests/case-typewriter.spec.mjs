import { chromium, devices } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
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
await new Promise((r) => server.listen(4352, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4352';

const browser = await chromium.launch();
const failures = [];

async function midReveal(page, label) {
  await page.goto(BASE + '/work/industrial-bloom/', { waitUntil: 'load' });
  const state = await page.waitForFunction(() => {
    const summary = document.querySelector('.project-summary p');
    if (!summary) return null;
    const glyphs = [...summary.querySelectorAll('.case-glyph')].filter((g) => !g.classList.contains('is-space'));
    if (glyphs.length < 8) return null;
    const on = glyphs.filter((g) => g.classList.contains('is-on'));
    const off = glyphs.filter((g) => !g.classList.contains('is-on'));
    if (!on.length || !off.length) return null;
    const sample = on[0];
    const cs = getComputedStyle(sample);
    const lines = new Map();
    for (const glyph of glyphs) {
      const top = Math.round(glyph.getBoundingClientRect().top);
      const key = [...lines.keys()].find((t) => Math.abs(t - top) <= 4) ?? top;
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push(glyph);
    }
    const lineProgress = [...lines.values()].map((line) => ({
      len: line.length,
      on: line.filter((g) => g.classList.contains('is-on')).length,
    }));
    return {
      on: on.length,
      off: off.length,
      opacity: cs.opacity,
      filter: cs.filter,
      transform: cs.transform,
      clip: cs.clipPath,
      lineProgress,
    };
  }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);

  if (!state) {
    failures.push(`${label}: summary never reached a mid-reveal`);
    return;
  }
  if (state.opacity !== '1' || (state.filter && state.filter !== 'none') || (state.clip && state.clip !== 'none')) {
    failures.push(`${label}: mid-reveal glyph is not a whole pop (${JSON.stringify(state)})`);
  }
  if (state.lineProgress.length > 1) {
    const step = Math.max(...state.lineProgress.map((line) => line.on));
    const drifted = state.lineProgress.filter((line) => Math.abs(line.on - Math.min(step, line.len)) > 1);
    if (drifted.length) failures.push(`${label}: lines not advancing together (${JSON.stringify(state.lineProgress)})`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  if (overflow) failures.push(`${label}: horizontal overflow during reveal`);
  else console.log(`ok   ${label} mid-reveal ${state.on} on / ${state.off} off`);
}

async function settled(page, label) {
  await page.evaluate(async () => {
    const step = Math.max(240, Math.round(innerHeight * 0.7));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await page.waitForFunction(() => !document.querySelector('.project .case-glyph'), null, { timeout: 30000 }).catch(() => {});
  const done = await page.evaluate(() => {
    const summary = document.querySelector('.project-summary p');
    const title = document.querySelector('.project-hero h1');
    return {
      glyphs: document.querySelectorAll('.project .case-glyph').length,
      summary: summary ? getComputedStyle(summary).visibility : 'missing',
      title: title ? getComputedStyle(title).visibility : 'missing',
      blur: summary ? getComputedStyle(summary).filter : '',
    };
  });
  if (done.glyphs || done.summary !== 'visible' || done.title !== 'visible') {
    failures.push(`${label}: settled state wrong (${JSON.stringify(done)})`);
  } else console.log(`ok   ${label} settled native text`);
}

for (const [label, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobile', devices['iPhone 13']]]) {
  const ctx = await browser.newContext({ ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await midReveal(page, label);
  await settled(page, label);
  if (errors.length) failures.push(`${label}: console ${errors[0]}`);
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'load' });
  const home = await page.evaluate(() => ({
    glyphs: document.querySelectorAll('.case-glyph').length,
    project: !!document.querySelector('article.project'),
  }));
  if (home.glyphs || home.project) failures.push(`homepage picked up case typewriter (${JSON.stringify(home)})`);
  else console.log('ok   homepage has no case typewriter');
  await page.goto(BASE + '/shop/', { waitUntil: 'load' });
  const shop = await page.evaluate(() => document.querySelectorAll('.case-glyph').length);
  if (shop) failures.push('shop gallery picked up case typewriter');
  else console.log('ok   shop has no case typewriter');
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(BASE + '/work/industrial-bloom/', { waitUntil: 'load' });
  const vis = await page.evaluate(() => ({
    glyphs: document.querySelectorAll('.case-glyph').length,
    title: getComputedStyle(document.querySelector('.project-hero h1')).visibility,
    summary: getComputedStyle(document.querySelector('.project-summary p')).visibility,
  }));
  if (vis.glyphs || vis.title !== 'visible' || vis.summary !== 'visible') failures.push(`reduced-motion hid case text (${JSON.stringify(vis)})`);
  else console.log('ok   reduced-motion case text visible');
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) { failures.forEach((f) => console.log('FAIL ' + f)); console.log('case-typewriter FAIL'); process.exit(1); }
console.log('case-typewriter OK');
