import { chromium, webkit } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const root = [join(ROOT, '.vercel', 'output', 'static'), join(ROOT, 'dist', 'client')].find((d) =>
  existsSync(join(d, 'index.html')),
);
if (!root) {
  console.error('Run npm run build first.');
  process.exit(1);
}
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = [join(root, p), join(root, p, 'index.html')].find(
    (path) => path.startsWith(root) && existsSync(path) && statSync(path).isFile(),
  );
  if (!f) {
    r.writeHead(404);
    return r.end();
  }
  r.writeHead(200, { 'content-type': M[extname(f)] || '' });
  r.end(readFileSync(f));
}).listen(4346);
let failed = false;
for (const [name, type] of [['chromium', chromium], ['webkit', webkit]]) {
  const b = await type.launch();
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  await pg.goto('http://127.0.0.1:4346/work/bodil-ouedraogo/', { waitUntil: 'load', timeout: 60000 });

  const mid = await pg.waitForFunction(() => {
    const links = [...document.querySelectorAll('.project-summary a')];
    const link = links.find((a) => a.querySelector('.case-glyph.is-on') && a.querySelector('.case-glyph:not(.is-on)'));
    if (!link) return null;
    const on = link.querySelector('.case-glyph.is-on:not(.is-space)');
    const off = [...link.querySelectorAll('.case-glyph:not(.is-on)')].find((g) => !g.classList.contains('is-space'));
    if (!on || !off) return null;
    const acs = getComputedStyle(link);
    const onCs = getComputedStyle(on);
    const offCs = getComputedStyle(off);
    return {
      text: (link.textContent || '').trim().slice(0, 24),
      linkDeco: acs.textDecorationLine,
      onDeco: onCs.textDecorationLine,
      onThickness: onCs.textDecorationThickness,
      onOffset: onCs.textUnderlineOffset,
      offVis: offCs.visibility,
      offDeco: offCs.textDecorationLine,
    };
  }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);

  if (!mid) {
    failed = true;
    console.error(`${name}: no mid-reveal case link`);
  } else if (
    mid.linkDeco.includes('underline') ||
    !mid.onDeco.includes('underline') ||
    mid.onThickness !== '1px' ||
    mid.onOffset !== '3px' ||
    mid.offVis !== 'hidden'
  ) {
    failed = true;
    console.error(`${name}: typewriter underline wrong: ${JSON.stringify(mid)}`);
  } else {
    console.log(`${name}: typewriter underline on revealed glyphs (${mid.text}, 1px / 3px)`);
  }

  await pg.evaluate(async () => {
    const step = Math.max(240, Math.round(innerHeight * 0.7));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await pg.waitForFunction(() => !document.querySelector('.project .case-glyph'), null, { timeout: 45000 }).catch(() => {});
  await pg.waitForTimeout(300);

  const settled = await pg.evaluate(() => {
    const links = [...document.querySelectorAll('.project-summary a, .info-list a, .text-block a')];
    return links.map((a) => {
      const cs = getComputedStyle(a);
      return {
        text: (a.textContent || '').trim().slice(0, 24),
        deco: cs.textDecorationLine,
        thickness: cs.textDecorationThickness,
        offset: cs.textUnderlineOffset,
        glyphs: a.querySelectorAll('.case-glyph').length,
      };
    });
  });
  const bad = settled.filter((link) => !link.deco.includes('underline') || link.thickness !== '1px' || link.offset !== '3px' || link.glyphs);
  if (!settled.length || bad.length) {
    failed = true;
    console.error(`${name}: settled underlines wrong: ${JSON.stringify(bad.length ? bad : settled)}`);
  } else {
    console.log(`${name}: ${settled.length} settled links, native 1px / 3px underline`);
  }
  await b.close();
}
server.close();
process.exit(failed ? 1 : 0);
