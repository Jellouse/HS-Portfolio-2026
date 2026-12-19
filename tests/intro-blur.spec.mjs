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
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const root = [join(ROOT, '.vercel', 'output', 'static'), join(ROOT, 'dist', 'client')].find((d) =>
  existsSync(join(d, 'index.html')),
);
if (!root) {
  console.error('Run npm run build first.');
  process.exit(1);
}

const server = createServer((req, res) => {
  let path = decodeURIComponent((req.url || '/').split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  const file = [join(root, path), join(root, path, 'index.html')].find(
    (f) => f.startsWith(root) && existsSync(f) && statSync(f).isFile(),
  );
  if (!file) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(4348, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4348';

const browser = await chromium.launch();
const failures = [];

async function check(page, label) {
  await page.goto(BASE + '/work/industrial-bloom/', { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, {
    timeout: 20000,
  });

  const settled = await page.evaluate(() => {
    const summary = document.querySelector('.project-hero .project-summary p');
    if (!summary) return { ok: false, reason: 'no summary' };
    const style = getComputedStyle(summary);
    const lines = Math.round(summary.getBoundingClientRect().height / parseFloat(style.lineHeight));
    return {
      ok:
        (!style.clipPath || style.clipPath === 'none') &&
        !/blur\((?!0px)/.test(style.filter) &&
        Number(style.opacity) > 0.99 &&
        (style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)') &&
        !summary.querySelector('.motion-letter, .reveal-word') &&
        lines >= 2,
      clip: style.clipPath,
      filter: style.filter,
      opacity: style.opacity,
      transform: style.transform,
      lines,
    };
  });
  if (!settled.ok) {
    failures.push(`${label}: summary did not settle as a block wipe (${JSON.stringify(settled)})`);
    return;
  }
  console.log(`${label}: summary open, ${settled.lines} lines, no blur`);

  const armed = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('[data-clip-arm]')].filter((el) => {
      const top = el.getBoundingClientRect().top;
      return top > innerHeight * 0.5;
    });
    const el = blocks[0];
    if (!el) return null;
    const style = getComputedStyle(el);
    const clip = style.clipPath || '';
    const match = /inset\(([^)]+)\)/.exec(clip);
    const parts = match ? match[1].trim().split(/\s+/) : [];
    const right = parts.length > 1 ? parts[1] : '';
    return {
      text: (el.textContent || '').trim().slice(0, 32),
      clip,
      right,
      filter: style.filter,
      opacity: Number(style.opacity),
    };
  });
  if (!armed) {
    failures.push(`${label}: no below-fold block waiting to wipe`);
    return;
  }
  const hidden = armed.right.endsWith('%') ? parseFloat(armed.right) > 90 : /100%|inset/.test(armed.clip);
  if (!hidden || /blur\((?!0px)/.test(armed.filter) || armed.opacity < 0.99) {
    failures.push(`${label}: "${armed.text}" not held as a sharp mask (${armed.clip}, ${armed.filter})`);
  } else {
    console.log(`${label}: "${armed.text}" masked until entry`);
  }

  await page.evaluate(() => {
    const el = document.querySelector('[data-clip-arm]');
    el.scrollIntoView({ block: 'center' });
  });
  const opened = await page
    .waitForFunction(() => {
      const el = document.querySelector('main p, main li, main h2');
      const host = document.querySelector('[data-reveal-open]') || [...document.querySelectorAll('main :is(p, li, h2, .caption)')].find((node) => {
        const top = node.getBoundingClientRect().top;
        return top > 40 && top < innerHeight * 0.7 && !node.closest('[data-no-reveal], .sr-only');
      });
      if (!host) return false;
      host.dataset.revealOpen = '1';
      const style = getComputedStyle(host);
      return (!style.clipPath || style.clipPath === 'none') && !/blur\((?!0px)/.test(style.filter);
    }, null, { timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  if (!opened) failures.push(`${label}: entered block did not finish the wipe`);
  else console.log(`${label}: entered block finished open`);

  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(200);
  const atRest = await page.evaluate(() => {
    for (const el of document.querySelectorAll('.project-hero .project-summary p, .project-hero h1')) {
      const style = getComputedStyle(el);
      if (style.clipPath && style.clipPath !== 'none') return { text: el.textContent.slice(0, 24), clip: style.clipPath };
      if (/blur\((?!0px)/.test(style.filter) || Number(style.opacity) < 0.99) {
        return { text: el.textContent.slice(0, 24), filter: style.filter, opacity: style.opacity };
      }
    }
    return null;
  });
  if (atRest) failures.push(`${label}: hero copy closed again at scroll 0 (${JSON.stringify(atRest)})`);
  else console.log(`${label}: hero stays open`);
}

for (const [label, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
]) {
  const page = await browser.newPage({ viewport, reducedMotion: 'no-preference' });
  await check(page, label);
  await page.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('intro clip OK');
