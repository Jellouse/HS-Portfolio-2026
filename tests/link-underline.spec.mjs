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

const readLinks = () => {
  const links = [...document.querySelectorAll('main .summary a, main .text-block a, main .info-list a')];
  return links.map((link) => {
    const cs = getComputedStyle(link);
    return {
      text: (link.textContent || '').trim().slice(0, 32),
      deco: cs.textDecorationLine,
      thickness: cs.textDecorationThickness,
      offset: cs.textUnderlineOffset,
      bg: cs.backgroundImage,
      letters: link.querySelectorAll('.motion-letter, .reveal-word').length,
    };
  });
};

for (const [name, type] of [['chromium', chromium], ['webkit', webkit]]) {
  const b = await type.launch();
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  await pg.goto('http://127.0.0.1:4346/work/bodil-ouedraogo/', { waitUntil: 'load', timeout: 60000 });

  const during = await pg.waitForFunction(() => {
    const links = [...document.querySelectorAll('main .summary a')];
    if (!links.length) return null;
    return links.map((link) => {
      const cs = getComputedStyle(link);
      return {
        text: (link.textContent || '').trim().slice(0, 32),
        deco: cs.textDecorationLine,
        thickness: cs.textDecorationThickness,
        offset: cs.textUnderlineOffset,
        bg: cs.backgroundImage,
        letters: link.querySelectorAll('.motion-letter').length,
      };
    });
  }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);

  const badDuring = (during || []).filter(
    (link) =>
      !link.deco.includes('underline') ||
      link.thickness !== '1px' ||
      link.offset !== '3px' ||
      /linear-gradient/i.test(link.bg) ||
      link.letters,
  );
  if (!during?.length || badDuring.length) {
    failed = true;
    console.error(`${name}: native underline missing during intro ${JSON.stringify(badDuring.slice(0, 2))}`);
  } else {
    console.log(`${name}: ${during.length} summary links keep 1px / 3px underlines`);
  }

  await pg.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, {
    timeout: 20000,
  }).catch(() => {});
  await pg.evaluate(() => {
    const link = document.querySelector('main .text-block a, main .info-list a');
    link?.scrollIntoView({ block: 'center' });
  });
  await pg.waitForTimeout(900);

  const after = await pg.evaluate(readLinks);
  const badAfter = after.filter(
    (link) =>
      !link.deco.includes('underline') ||
      link.thickness !== '1px' ||
      link.offset !== '3px' ||
      /linear-gradient/i.test(link.bg) ||
      link.letters,
  );
  if (!after.length || badAfter.length) {
    failed = true;
    console.error(`${name}: underline drifted after the wipe ${JSON.stringify(badAfter.slice(0, 3))}`);
  } else {
    console.log(`${name}: ${after.length} links still native after the wipe`);
  }
  await b.close();
}
server.close();
process.exit(failed ? 1 : 0);
