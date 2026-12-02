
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

  // Letter intro: native underline on each letter (currentColor), same 1px / 3px as finished links.
  const letterPhase = await pg.waitForFunction(() => {
    const letter = document.querySelector('main a .motion-letter');
    if (!letter) return null;
    const link = letter.closest('a');
    if (!link) return null;
    const acs = getComputedStyle(link);
    const lcs = getComputedStyle(letter);
    return {
      text: (link.textContent || '').trim().slice(0, 24),
      linkDeco: acs.textDecorationLine,
      linkBg: acs.backgroundImage,
      letterDeco: lcs.textDecorationLine,
      letterThickness: lcs.textDecorationThickness,
      letterOffset: lcs.textUnderlineOffset,
      letterColor: lcs.color,
      letterDecoColor: lcs.textDecorationColor,
    };
  }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);

  if (!letterPhase) {
    failed = true;
    console.error(`${name}: no letter-intro link letters`);
  } else if (
    letterPhase.linkDeco.includes('underline') ||
    /linear-gradient/i.test(letterPhase.linkBg) ||
    !letterPhase.letterDeco.includes('underline') ||
    letterPhase.letterThickness !== '1px' ||
    letterPhase.letterOffset !== '3px'
  ) {
    failed = true;
    console.error(`${name}: letter-intro underline wrong: ${JSON.stringify(letterPhase)}`);
  } else {
    console.log(`${name}: letter-intro underline on letters (${letterPhase.text}, 1px / 3px)`);
  }

  await pg.waitForSelector('.is-split a.reveal-word', { timeout: 45000 });
  await pg.waitForFunction(() => document.documentElement.classList.contains('is-letter-intro-done'), null, {
    timeout: 45000,
  }).catch(() => {});
  await pg.waitForTimeout(300);

  const missing = await pg.evaluate(() =>
    [...document.querySelectorAll('.is-split a.reveal-word')]
      .filter((a) => {
        const cs = getComputedStyle(a);
        const deco = cs.textDecorationLine.includes('underline');
        const bg = /linear-gradient/i.test(cs.backgroundImage);
        return deco || !bg;
      })
      .map((a) => a.textContent.trim()),
  );

  const probe = await pg.evaluate(() => {
    const links = [...document.querySelectorAll('.is-split a.reveal-word')];
    const link = links.find((a) => a.getBoundingClientRect().width > 40) || links[0];
    if (!link) return null;
    link.scrollIntoView({ block: 'end' });
    return true;
  });
  if (!probe) {
    failed = true;
    console.error(`${name}: no split links`);
    await b.close();
    continue;
  }
  await pg.waitForTimeout(200);

  const tracking = await pg.evaluate(() => {
    const links = [...document.querySelectorAll('.is-split a.reveal-word')];
    const link =
      links.find((a) => {
        const top = a.getBoundingClientRect().top;
        const reveal = Number(a.style.getPropertyValue('--reveal') || '1');
        return top > 0 && top < innerHeight && reveal > 0.05 && reveal < 0.95;
      }) || links.find((a) => a.getBoundingClientRect().width > 40) || links[0];
    if (!link) return { ok: false, reason: 'no link' };

    const read = () => {
      const cs = getComputedStyle(link);
      const size = cs.backgroundSize;
      const match = /^([\d.]+)px\s+/.exec(size) || /^([\d.]+)%\s+/.exec(size);
      const widthPx = match && size.includes('px') ? Number(match[1]) : null;
      const widthPct = match && size.includes('%') ? Number(match[1]) : null;
      return {
        size,
        widthPx,
        widthPct,
        deco: cs.textDecorationLine,
        boxW: link.getBoundingClientRect().width,
      };
    };

    link.style.setProperty('--reveal', '0.25');
    const low = read();
    link.style.setProperty('--reveal', '0.8');
    const high = read();
    link.style.removeProperty('--reveal');

    const lowW = low.widthPct ?? (low.widthPx != null && low.boxW ? (low.widthPx / low.boxW) * 100 : null);
    const highW = high.widthPct ?? (high.widthPx != null && high.boxW ? (high.widthPx / high.boxW) * 100 : null);
    if (lowW == null || highW == null) return { ok: false, reason: 'no background width', low, high };
    if (!(lowW < highW) || Math.abs(lowW - 25) > 8 || Math.abs(highW - 80) > 8) {
      return { ok: false, reason: 'background width does not track --reveal', low, high, lowW, highW };
    }
    if (low.deco.includes('underline') || high.deco.includes('underline')) {
      return { ok: false, reason: 'native underline still on', low, high };
    }
    return { ok: true, lowW, highW };
  });

  const count = await pg.locator('.is-split a.reveal-word').count();
  if (!count || missing.length) {
    failed = true;
    console.error(`${name}: ${count} links, bad underline on: ${missing.join(' | ')}`);
  } else if (!tracking?.ok) {
    failed = true;
    console.error(`${name}: underline reveal failed: ${JSON.stringify(tracking)}`);
  } else {
    console.log(`${name}: ${count} split links, underline tracks --reveal (${tracking.lowW.toFixed(0)}% → ${tracking.highW.toFixed(0)}%)`);
  }
  await b.close();
}
server.close();
process.exit(failed ? 1 : 0);
