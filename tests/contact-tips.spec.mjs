import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speakBubblePath } from '../src/scripts/speak-bubble.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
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
await new Promise((r) => server.listen(4361, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:4361';

const DETAILS = {
  'Retail store':
    'Custom shop fittings, displays and lighting in aluminium extrusion, 3D print and wood. On site across Europe.',
  Prototype: 'Physical mockups and test parts from sketch to working object, in 3D print, aluminium or wood.',
  '3D Printing': 'Custom parts, displays and small runs printed in house, alone or combined with other materials.',
  '3D Render': 'Product and space renders for campaigns, pitches and web.',
  Website: 'Bespoke websites, campaign pages, shops and web apps, designed and built end to end.',
  Other: 'Anything outside those boxes, or a mix of physical and digital work.',
};

const failures = [];
const must = (ok, message) => {
  if (!ok) failures.push(message);
};

const ready = (page) =>
  page.waitForFunction(
    () => {
      const nav = document.querySelector('[data-arrow-nav]');
      return nav && nav.classList.contains('is-controls') && !nav.classList.contains('is-intro');
    },
    null,
    { timeout: 25000 },
  );

const stepIs = (page, step) =>
  page.waitForFunction((want) => document.querySelector('.contact-panel')?.dataset.step === want, step, {
    timeout: 6000,
  });

const tipState = (page) =>
  page.evaluate(() => {
    const tip = document.querySelector('#contact-service-tip');
    const pill = document.querySelector('.contact-option[aria-describedby="contact-service-tip"]');
    const box = tip && !tip.hidden ? tip.getBoundingClientRect() : null;
    const heading = document.querySelector('.contact-ask-title')?.getBoundingClientRect();
    return {
      hidden: !tip || tip.hidden || getComputedStyle(tip).display === 'none',
      role: tip?.getAttribute('role') || '',
      text: tip?.querySelector('.contact-speak-copy')?.textContent?.trim() || '',
      described: pill?.dataset.service || '',
      dir: tip?.dataset.dir || '',
      path: tip?.querySelector('path')?.getAttribute('d') || '',
      fill: tip ? getComputedStyle(tip.querySelector('path')).fill : '',
      left: box ? box.left : 0,
      right: box ? box.right : 0,
      top: box ? box.top : 0,
      bottom: box ? box.bottom : 0,
      headingBottom: heading ? heading.bottom : 0,
      headingOpacity: heading ? getComputedStyle(document.querySelector('.contact-ask-title')).opacity : '1',
      overlap: (() => {
        if (!box) return false;
        const caret = Math.round(parseFloat(getComputedStyle(tip).getPropertyValue('--speak-caret')) || 8);
        const dir = tip.dataset.dir;
        const visual = {
          left: dir === 'left' ? box.left - caret : box.left,
          right: dir === 'right' ? box.right + caret : box.right,
          top: dir === 'up' ? box.top - caret : box.top,
          bottom: dir === 'down' ? box.bottom + caret : box.bottom,
        };
        return [...document.querySelectorAll('.contact-option')].some((chip) => {
          if (chip === pill) return false;
          const other = chip.getBoundingClientRect();
          return visual.left < other.right && visual.right > other.left && visual.top < other.bottom && visual.bottom > other.top;
        });
      })(),
      vw: innerWidth,
      vh: innerHeight,
    };
  });

const digitalPath = speakBubblePath(148, 24, 8);
must(
  digitalPath ===
    'M 12 8 H 66 C 66 8 70.8 3.84 72.4 1.6 Q 74 0.4 75.6 1.6 C 77.2 3.84 82 8 82 8 H 136 A 12 12 0 0 1 148 20 V 20 A 12 12 0 0 1 136 32 H 12 A 12 12 0 0 1 0 20 V 20 A 12 12 0 0 1 12 8 Z',
  'the default speak bubble path changed',
);
const shifted = speakBubblePath(200, 48, 8, { dir: 'up', cx: 40, radius: 15 });
must(shifted.includes('Q 40 '), `a shifted caret did not land on cx 40 (${shifted})`);
must(shifted.includes('A 15 15'), `a multi-line bubble kept a pill radius (${shifted})`);
const down = speakBubblePath(200, 48, 8, { dir: 'down', cx: 40, radius: 15 });
must(down.includes('Q 40 '), `a downward caret did not land on cx 40 (${down})`);
const left = speakBubblePath(200, 48, 8, { dir: 'left', cy: 24, radius: 15 });
must(left.includes('Q 0.4 24') || left.includes('Q 0.40 24'), `a left caret did not land on cy 24 (${left})`);
const right = speakBubblePath(200, 48, 8, { dir: 'right', cy: 24, radius: 15 });
must(right.includes('Q 207.6 24') || right.includes('207.6'), `a right caret did not land on cy 24 (${right})`);

const browser = await chromium.launch();

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/?t=12:00`, { waitUntil: 'load' });
  await ready(page);
  await page.click('[data-arrow-nav] [data-dir="down"]');
  await page.waitForSelector('[data-contact]', { timeout: 8000 });
  await stepIs(page, '1');
  await page.mouse.move(20, 20);
  await page.hover('[data-service="Retail store"]');
  await page.waitForFunction(() => {
    const tip = document.querySelector('#contact-service-tip');
    return tip && !tip.hidden;
  });
  let tip = await tipState(page);
  must(!tip.hidden, 'desktop hover did not show the Retail store tooltip');
  must(tip.role === 'tooltip', `tooltip role is ${tip.role}`);
  must(tip.text === DETAILS['Retail store'], `Retail store tooltip reads ${tip.text}`);
  must(tip.described === 'Retail store', `aria-describedby is on ${tip.described}`);
  must(tip.dir === 'right', `Retail store tooltip caret points ${tip.dir}, not right`);
  must(!tip.overlap, 'Retail store tooltip covers another service chip');
  must(tip.left >= 16 && tip.right <= tip.vw - 16, `Retail store tooltip clips (${tip.left}–${tip.right} of ${tip.vw})`);
  must(tip.bottom <= tip.vh - 16, `Retail store tooltip clips the bottom (${tip.bottom} of ${tip.vh})`);
  must(tip.path.length > 20, 'Retail store tooltip has no speech-bubble path');
  const dayFill = await page.evaluate(() => {
    const tip = document.querySelector('#contact-service-tip path');
    const chip = document.querySelector('[data-service="Prototype"]');
    return {
      fill: tip ? getComputedStyle(tip).fill : '',
      chip: chip ? getComputedStyle(chip).backgroundColor : '',
    };
  });
  must(dayFill.fill === dayFill.chip, `day tooltip fill ${dayFill.fill} does not match the chip ${dayFill.chip}`);

  await page.hover('[data-service="Website"]');
  await page.waitForFunction(
    (want) => document.querySelector('#contact-service-tip .contact-speak-copy')?.textContent?.trim() === want,
    DETAILS.Website,
  );
  tip = await tipState(page);
  must(tip.text === DETAILS.Website, `Website tooltip reads ${tip.text}`);
  must(tip.described === 'Website', `Website aria-describedby is on ${tip.described}`);
  must(tip.dir === 'left', `Website tooltip caret points ${tip.dir}, not left`);
  must(!tip.overlap, 'Website tooltip covers another service chip');

  await page.hover('[data-service="Prototype"]');
  await page.waitForFunction(
    (want) => document.querySelector('#contact-service-tip .contact-speak-copy')?.textContent?.trim() === want,
    DETAILS.Prototype,
  );
  await page.waitForTimeout(200);
  tip = await tipState(page);
  must(tip.dir === 'down', `Prototype tooltip caret points ${tip.dir}, not down`);
  must(!tip.overlap, 'Prototype tooltip covers another service chip');
  if (tip.top < tip.headingBottom) {
    must(Number(tip.headingOpacity) === 0, `Prototype tooltip overlaps the heading and the heading opacity is ${tip.headingOpacity}`);
  }

  await page.hover('[data-service="Other"]');
  await page.waitForFunction(
    (want) => document.querySelector('#contact-service-tip .contact-speak-copy')?.textContent?.trim() === want,
    DETAILS.Other,
  );
  tip = await tipState(page);
  must(tip.text === DETAILS.Other, `Other tooltip reads ${tip.text}`);
  must(tip.dir === 'up', `Other tooltip caret points ${tip.dir}, not up`);
  must(!tip.overlap, 'Other tooltip covers another service chip');
  must(tip.left >= 16 && tip.right <= tip.vw - 16, `Other tooltip clips (${tip.left}–${tip.right})`);

  await page.mouse.move(20, 20);
  await page.waitForFunction(() => document.querySelector('#contact-service-tip')?.hidden);
  tip = await tipState(page);
  must(tip.hidden, 'leaving the pill left the tooltip open');
  must(!tip.described, 'leaving the pill kept aria-describedby');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.contact-panel')?.dataset.state === 'closed', null, {
    timeout: 8000,
  });
  await page.focus('[data-arrow-nav] [data-dir="down"]');
  await page.keyboard.press('Enter');
  await stepIs(page, '1');
  await page.waitForFunction(() => document.activeElement?.classList.contains('contact-option'));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => {
    const tip = document.querySelector('#contact-service-tip');
    return tip && !tip.hidden;
  });
  tip = await tipState(page);
  must(!tip.hidden, 'keyboard focus did not show a tooltip');
  must(DETAILS[tip.described] === tip.text, `focus tooltip copy does not match ${tip.described}`);
  must(tip.role === 'tooltip', 'focus tooltip lost its role');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.contact-panel')?.dataset.state === 'closed', null, {
    timeout: 8000,
  });
  tip = await tipState(page);
  must(tip.hidden, 'Escape left the tooltip open');

  await page.click('[data-arrow-nav] [data-dir="down"]');
  await stepIs(page, '1');
  await page.mouse.move(20, 20);
  await page.hover('[data-service="3D Render"]');
  await page.waitForFunction(() => {
    const tip = document.querySelector('#contact-service-tip');
    return tip && !tip.hidden;
  });
  await page.click('[data-service="3D Render"]');
  await stepIs(page, '2');
  tip = await tipState(page);
  must(tip.hidden, 'picking a service left the tooltip open');

  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/?t=23:00`, { waitUntil: 'load' });
  await ready(page);
  await page.click('[data-arrow-nav] [data-dir="down"]');
  await stepIs(page, '1');
  await page.mouse.move(20, 20);
  await page.hover('[data-service="Website"]');
  await page.waitForFunction(() => {
    const tip = document.querySelector('#contact-service-tip');
    return tip && !tip.hidden;
  });
  const night = await page.evaluate(() => {
    const tip = document.querySelector('#contact-service-tip path');
    const chip = document.querySelector('.contact-option:not(:hover)');
    return {
      ink: document.documentElement.dataset.skyInk,
      fill: tip ? getComputedStyle(tip).fill : '',
      chip: chip ? getComputedStyle(chip).backgroundColor : '',
      color: getComputedStyle(document.querySelector('#contact-service-tip')).color,
    };
  });
  must(night.ink === 'white', `night sky ink is ${night.ink}`);
  must(night.fill && night.fill !== 'none', `night tooltip fill is ${night.fill}`);
  must(night.fill === night.chip, `night tooltip fill ${night.fill} does not match the chip ${night.chip}`);
  await context.close();
}

{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await ready(page);
  await page.tap('[data-arrow-nav] [data-dir="down"]');
  await page.waitForSelector('[data-contact]', { timeout: 8000 });
  await stepIs(page, '1');
  const before = await tipState(page);
  must(before.hidden, 'a phone open left a tooltip on screen');
  await page.tap('[data-service="Other"]');
  await stepIs(page, '2');
  const after = await page.evaluate(() => ({
    step: document.querySelector('.contact-panel')?.dataset.step,
    hidden: document.querySelector('#contact-service-tip')?.hidden ?? true,
    overflow: document.documentElement.scrollWidth > innerWidth,
  }));
  must(after.step === '2', `a phone tap landed on step ${after.step}`);
  must(after.hidden, 'a phone tap left a sticky tooltip');
  must(!after.overflow, 'the phone contact step overflowed sideways');
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await ready(page);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('[data-arrow-nav]')?.dataset.screen === 'digital', null, {
    timeout: 8000,
  });
  await page.waitForFunction(() => {
    const bubble = document.querySelector('[data-arrow-nav] .arrow-speak-bubble');
    const path = bubble?.querySelector('path')?.getAttribute('d') || '';
    return path.length > 20;
  });
  const digital = await page.evaluate(() => {
    const bubble = document.querySelector('[data-arrow-nav] .arrow-speak-bubble');
    const path = bubble?.querySelector('path')?.getAttribute('d') || '';
    const height = bubble?.offsetHeight || 0;
    const radius = height / 2;
    return {
      name: bubble?.querySelector('.arrow-speak-name')?.textContent?.trim(),
      now: bubble?.querySelector('.arrow-speak-now')?.textContent?.trim(),
      path,
      radius,
      pill: path.includes(`A ${radius} ${radius}`),
    };
  });
  must(digital.name === 'Meditation room', `Digital bubble name is ${digital.name}`);
  must(digital.now === 'out now', `Digital bubble status is ${digital.now}`);
  must(digital.pill, `Digital bubble is no longer a pill (${digital.path})`);
  await context.close();
}

{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/?t=12:00`, { waitUntil: 'load' });
  await ready(page);
  await page.tap('[data-arrow-nav] [data-dir="down"]');
  await page.waitForSelector('[data-contact]', { timeout: 8000 });
  await stepIs(page, '1');
  await page.waitForTimeout(600);
  const cdp = await context.newCDPSession(page);
  const touch = async (type, service) => {
    if (type === 'touchEnd' || type === 'touchCancel') return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [] });
    const pt = await page.evaluate((s) => {
      const r = document.querySelector(`[data-service="${s}"]`).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, service);
    return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [pt] });
  };
  const press = async (service) => {
    await touch('touchStart', service);
    await page.waitForTimeout(450);
    const tip = await tipState(page);
    const pill = await page.evaluate((s) => {
      const r = document.querySelector(`[data-service="${s}"]`).getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }, service);
    const caret = await page.evaluate(() => Math.round(parseFloat(getComputedStyle(document.querySelector('#contact-service-tip') || document.documentElement).getPropertyValue('--speak-caret')) || 8));
    must(!tip.hidden, `a phone press on ${service} did not show the tooltip`);
    must(tip.text === DETAILS[service], `phone ${service} tooltip reads ${tip.text}`);
    must(tip.described === service, `phone ${service} aria-describedby is on ${tip.described}`);
    const visual = {
      left: tip.dir === 'left' ? tip.left - caret : tip.left,
      right: tip.dir === 'right' ? tip.right + caret : tip.right,
      top: tip.dir === 'up' ? tip.top - caret : tip.top,
      bottom: tip.dir === 'down' ? tip.bottom + caret : tip.bottom,
    };
    must(visual.left >= 16 && visual.right <= 390 - 16, `phone ${service} tooltip clips (${visual.left}–${visual.right} of 390)`);
    must(visual.top >= 0 && visual.bottom <= 844, `phone ${service} tooltip clips vertically`);
    must(tip.dir === 'up' || tip.dir === 'down', `phone ${service} tooltip caret points ${tip.dir}, not up or down`);
    const coversPill = visual.left < pill.right && visual.right > pill.left && visual.top < pill.bottom && visual.bottom > pill.top;
    must(!coversPill, `phone ${service} tooltip covers the pressed pill`);
    // Only the stretched tail may cross the gap between top-row pills; the bubble body must stay clear.
    const bodyOverlap = await page.evaluate(() => {
      const tip = document.querySelector('#contact-service-tip');
      const pill = document.querySelector('.contact-option[aria-describedby="contact-service-tip"]');
      const b = tip.getBoundingClientRect();
      return [...document.querySelectorAll('.contact-option')].some((chip) => {
        if (chip === pill) return false;
        const o = chip.getBoundingClientRect();
        return b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top;
      });
    });
    must(!bodyOverlap, `phone ${service} tooltip body covers another service chip`);
    if (tip.top < tip.headingBottom && visual.bottom > tip.headingBottom - 40) {
      must(Number(tip.headingOpacity) < 0.05, `phone ${service} tooltip sits on the heading (opacity ${tip.headingOpacity})`);
    }
    console.log(`phone ${service}: dir ${tip.dir} box ${Math.round(visual.left)}–${Math.round(visual.right)} x ${Math.round(visual.top)}–${Math.round(visual.bottom)} heading ${tip.headingOpacity}`);
  };
  for (const service of ['Retail store', 'Prototype', '3D Printing', '3D Render', 'Website', 'Other']) {
    await press(service);
    await touch('touchCancel');
    await page.waitForTimeout(150);
    const up = await tipState(page);
    must(up.hidden, `a phone pointercancel on ${service} left the tooltip open`);
    must((await page.evaluate(() => document.querySelector('.contact-panel')?.dataset.step)) === '1', `a cancelled press on ${service} advanced the step`);
  }
  await press('Website');
  await touch('touchCancel');
  await page.waitForTimeout(150);
  must((await tipState(page)).hidden, 'a phone pointercancel left the tooltip open');
  await press('Prototype');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(150);
  must((await tipState(page)).hidden, 'a window blur left the pressed tooltip open');
  await touch('touchCancel');
  await page.waitForTimeout(150);
  const sel = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.contact-option'));
    return { us: cs.userSelect, callout: cs.webkitTouchCallout };
  });
  must(sel.us === 'none', `service pills allow text selection (${sel.us})`);
  await page.tap('[data-service="Other"]');
  await stepIs(page, '2');
  must((await tipState(page)).hidden, 'a phone tap to step 2 left the tooltip open');
  await context.close();
}

await browser.close();
server.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('contact-tips: pass');
