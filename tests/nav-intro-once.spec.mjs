import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const root = new URL('../.vercel/output/static/', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  let path = decodeURIComponent(req.url.split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  const file = join(root, path);
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || '' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(4343, '127.0.0.1', r));

let fail = 0;
const check = (ok, msg) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + msg);
  if (!ok) fail = 1;
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:4343/work/industrial-bloom/', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, {
  timeout: 25000,
});
await page.waitForTimeout(200);

const heroState = () =>
  page.evaluate(() => {
    const parseBlur = (filter) => {
      const match = /blur\(([-\d.]+)px\)/.exec(filter || '');
      return match ? Number(match[1]) : 0;
    };
    const read = (el) => {
      if (!el) return null;
      const style = getComputedStyle(el);
      return {
        opacity: Number(style.opacity),
        blur: parseBlur(style.filter),
        clip: style.clipPath,
        letters: el.querySelectorAll('.motion-letter').length,
        running: el.getAnimations().filter((anim) => anim.playState === 'running').length,
      };
    };
    return {
      title: read(document.querySelector('.project-hero h1')),
      summary: read(document.querySelector('.project-hero .project-summary p')),
    };
  });

const open = (sample, name) => {
  const clear = !sample?.clip || sample.clip === 'none';
  check(!!sample && sample.blur < 0.5 && sample.opacity > 0.99 && clear, `${name} open after intro (${sample?.clip}, blur ${sample?.blur})`);
  check(!!sample && sample.letters === 0, `${name} is not split into letters`);
  check(!!sample && sample.running === 0, `${name} clip is finished`);
};

const before = await heroState();
open(before.title, 'title');
open(before.summary, 'summary');

await page.evaluate(() => scrollTo(0, Math.round(innerHeight * 0.7)));
await page.waitForTimeout(400);
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(400);

const after = await heroState();
open(after.title, 'title after scroll');
open(after.summary, 'summary after scroll');

await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, {
  timeout: 25000,
});
await page.waitForTimeout(200);
const reloaded = await heroState();
open(reloaded.title, 'title after reload');
open(reloaded.summary, 'summary after reload');

await browser.close();
server.close();
console.log(fail ? 'nav-intro-once FAIL' : 'nav-intro-once OK');
process.exit(fail);
