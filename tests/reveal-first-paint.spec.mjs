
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

  const send = () => { res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file)); };
  extname(file) === '.woff2' ? setTimeout(send, 300) : send();
});
await new Promise((r) => server.listen(4344, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4344';
const URLS = ['/', '/work/industrial-bloom/', '/shop/', '/shop/660/'];
const SEL = "main :is(p,h1,h2,h3,h4,li,blockquote,figcaption,.caption,.project-summary), .site-footer :is(p,li)";
const SKIP = '.sr-only, [data-no-reveal], [data-no-reveal] *';

const probe = ({ SEL, SKIP }) => {
  const masked = (el) => {
    const clip = getComputedStyle(el).clipPath;
    return !!clip && clip !== 'none';
  };
  const bad = new Set();
  let frames = 0;
  const check = () => {
    frames += 1;
    let pending = 0;
    for (const el of document.querySelectorAll(SEL)) {
      if (el.matches(SKIP) || el.classList.contains('is-revealed') || masked(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.height || r.top > innerHeight || r.bottom < 0) continue;
      pending += 1;

      let o = 1;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      if (o > 0.05 && el.textContent.trim()) bad.add(el.tagName + ': ' + el.textContent.trim().slice(0, 40));
    }
    if (pending || frames < 3) requestAnimationFrame(check);
    else window.__firstPaint = { frames, bad: [...bad] };
  };
  requestAnimationFrame(check);
};

const browser = await chromium.launch();
const failures = [];
for (const [label, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobile', devices['iPhone 13']]]) {
  const ctx = await browser.newContext({ ...opts });
  const page = await ctx.newPage();
  await page.addInitScript(probe, { SEL, SKIP });
  for (const url of URLS) {
    await page.goto(BASE + url, { waitUntil: 'load' });
    const res = await page.waitForFunction(() => window.__firstPaint, null, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => null);
    if (!res) { failures.push(`${label} ${url}: text never split`); continue; }
    if (res.bad.length) failures.push(`${label} ${url}: shown sharp before reveal: ${res.bad.slice(0, 3).join(' | ')}`);
    await page.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, {
      timeout: 15000,
    }).catch(() => {});
    const hidden = await page.evaluate(({ SEL, SKIP }) => [...document.querySelectorAll(SEL)].filter((el) => {
      if (el.matches(SKIP)) return false;
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom > innerHeight * 0.7 || r.bottom < 0) return false;
      const style = getComputedStyle(el);
      const clip = style.clipPath;
      const closed = !!clip && clip !== 'none';
      return Number(style.opacity) < 0.99 || closed;
    }).length, { SEL, SKIP });
    if (hidden) failures.push(`${label} ${url}: ${hidden} first-screen text blocks still masked`);
    console.log(`${failures.length ? '' : 'ok   '}${label} ${url} (${res.frames} frames)`);
  }
  await ctx.close();
}
for (const [label, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobile', devices['iPhone 13']]]) {
  const ctx = await browser.newContext({ ...opts });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const bad = [];
    let started = false;
    const masked = (el) => {
      const clip = getComputedStyle(el).clipPath;
      return !!clip && clip !== 'none';
    };
    const check = () => {
      for (const el of document.querySelectorAll('.project-hero .project-summary p')) {
        if (el.classList.contains('is-motion-ready') || el.classList.contains('is-clip-play')) started = true;
        let opacity = 1;
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity) || 0;
        if (!started && !masked(el) && getComputedStyle(el).visibility === 'visible' && opacity > 0.05 && el.textContent.trim())
          bad.push(el.textContent.trim().slice(0, 40));
      }
      if (!started) requestAnimationFrame(check);
      else window.__heroStart = [...new Set(bad)];
    };
    requestAnimationFrame(check);
  });
  await page.goto(BASE + '/work/film-pod/', { waitUntil: 'load' });
  const shown = await page.waitForFunction(() => window.__heroStart, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);
  if (!shown) failures.push(`${label} /work/film-pod/: summary never joined the intro`);
  else if (shown.length) failures.push(`${label} /work/film-pod/: summary visible before intro: ${shown[0]}`);
  else console.log(`ok   ${label} /work/film-pod/ summary hidden until intro`);
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(BASE + '/work/film-pod/', { waitUntil: 'load' });
  const vis = await page.evaluate(() => {
    const read = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).visibility : 'missing';
    };
    return { h1: read('.project-hero h1'), summary: read('.project-summary p') };
  });
  if (vis.h1 !== 'visible' || vis.summary !== 'visible') failures.push(`no-js hero text hidden (${vis.h1}, ${vis.summary})`);
  else console.log('ok   no-js hero text visible');
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(BASE + '/work/film-pod/', { waitUntil: 'commit' });
  await page.waitForSelector('.project-summary p');
  const vis = await page.evaluate(() => ({
    intro: document.documentElement.classList.contains('is-letter-intro'),
    h1: getComputedStyle(document.querySelector('.project-hero h1')).visibility,
    summary: getComputedStyle(document.querySelector('.project-summary p')).visibility,
  }));
  if (vis.intro || vis.h1 !== 'visible' || vis.summary !== 'visible') failures.push(`reduced-motion hero jumped (${JSON.stringify(vis)})`);
  else console.log('ok   reduced-motion hero text visible');
  await ctx.close();
}

await browser.close();
server.close();
if (failures.length) { failures.forEach((f) => console.log('FAIL ' + f)); console.log('reveal-first-paint FAIL'); process.exit(1); }
console.log('reveal-first-paint OK');
