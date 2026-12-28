
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';

const SPECS = [
  ['a11y', 'tests/a11y.spec.mjs'],
  ['intro', 'tests/intro-face.spec.mjs'],
  ['intro-layout', 'tests/intro-layout.spec.mjs'],
  ['type-scale', 'tests/type-scale.spec.mjs'],
  ['design', 'tests/design-check.spec.mjs'],
  ['intro-nav', 'tests/intro-nav.spec.mjs'],
  ['arrow-intro-keys', 'tests/arrow-nav-intro-keys.spec.mjs'],
  ['viewport-height', 'tests/viewport-height.spec.mjs'],
  ['edge-bg', 'tests/edge-bg.spec.mjs'],
  ['contact', 'tests/contact.spec.mjs'],
  ['keystatic', 'tests/keystatic-smoke.spec.mjs'],
  ['taps', 'tests/mobile-taps.spec.mjs'],
  ['scroll', 'tests/mobile-scroll.spec.mjs'],
  ['reveal', 'tests/text-reveal.spec.mjs'],
  ['case-typewriter', 'tests/case-typewriter.spec.mjs'],
  ['intro-blur', 'tests/intro-blur.spec.mjs'],
  ['reveal-first-paint', 'tests/reveal-first-paint.spec.mjs'],
  ['footer-faces', 'tests/footer-faces.spec.mjs'],
  ['link-underline', 'tests/link-underline.spec.mjs'],
  ['vt', 'tests/view-transition.spec.mjs'],
  ['about-services', 'tests/contact-ask.spec.mjs'],
  ['landing-face', 'tests/landing-face-settle.spec.mjs'],
  ['face-glance', 'tests/face-glance.spec.mjs'],
  ['hscroll', 'tests/no-hscroll.spec.mjs'],
  ['shop-grid', 'tests/shop-grid.spec.mjs'],
  ['canvas-pages', 'tests/canvas-pages.spec.mjs'],
  ['canvas', 'tests/canvas-auth.spec.mjs'],
  ['shop', 'tests/shop-checkout.spec.mjs'],
  ['project-sections', 'tests/project-sections.spec.mjs'],
  ['project-pages', 'tests/project-pages.spec.mjs'],
  ['project-images', 'tests/project-images.spec.mjs'],
  ['content', 'tests/content-integrity.spec.mjs'],
  ['agent-index', 'tests/agent-index.spec.mjs'],
  ['scroll-media', 'tests/scroll-media-visible.spec.mjs'],
  ['media-opacity', 'tests/media-opacity-monotonic.spec.mjs'],
  ['brand-intro-hover', 'tests/brand-intro-hover.spec.mjs'],
  ['nav-intro-once', 'tests/nav-intro-once.spec.mjs'],
  ['touch-guard', 'tests/touch-scroll-guard.mjs'],
  ['gallery-scatter', 'tests/gallery-scatter.spec.mjs'],
];

const words = process.argv.slice(2);
const todo = words.length ? SPECS.filter(([n]) => words.some((w) => n.includes(w))) : SPECS;
if (!todo.length) { console.error(`no spec matches ${words.join(' ')}`); process.exit(1); }
const workers = Math.max(1, Number(process.env.TEST_WORKERS) || Math.min(6, Math.floor(cpus().length / 2)));

const run = ([name, file]) =>
  new Promise((done) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [file], { env: process.env });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => {
      const s = ((Date.now() - t0) / 1000).toFixed(1);
      process.stdout.write(`\n--- ${name} (${s}s, ${code === 0 ? 'ok' : 'FAILED'}) ---\n${out}`);
      done({ name, code, s });
    });
  });

const t0 = Date.now();
const queue = [...todo];
const results = [];
await Promise.all(
  Array.from({ length: Math.min(workers, queue.length) }, async () => {
    while (queue.length) results.push(await run(queue.shift()));
  }),
);
const failed = results.filter((r) => r.code !== 0);
console.log(`\n${results.length} specs, ${workers} workers, ${((Date.now() - t0) / 1000).toFixed(1)}s wall`);
for (const r of results.sort((a, b) => b.s - a.s)) console.log(`  ${r.code === 0 ? 'ok  ' : 'FAIL'} ${r.name} ${r.s}s`);
if (failed.length) { console.error(`FAILED: ${failed.map((r) => r.name).join(', ')}`); process.exit(1); }
