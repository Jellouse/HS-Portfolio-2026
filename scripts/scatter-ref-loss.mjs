#!/usr/bin/env node
/**
 * Trace-backed loss between layoutScatter and the clean Analogue Store references.
 *
 * Features are taken from segmented PNGs (phone 750×1344, desktop 1440×900).
 * Exit 0 when phone + desktop loss are under the gate. Writes a comparison HTML.
 *
 * Usage: node scripts/scatter-ref-loss.mjs [out.html]
 */
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  layoutScatter,
  phoneChromeHoles,
  scatterComposition,
  scatterFeatures,
  scatterLoss,
} from '../src/lib/gallery-scatter.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const outDir = '/opt/cursor/artifacts/scatter-trace';
const outHtml = process.argv[2] || join(outDir, 'loss-compare.html');

mkdirSync(outDir, { recursive: true });

const phoneRef = JSON.parse(readFileSync(join(outDir, 'phone-features.json'), 'utf8'));
const deskRef = JSON.parse(readFileSync(join(outDir, 'desktop-features.json'), 'utf8'));

// True aspects recovered from AABB + fill on the clean PNGs.
export const PHONE_REF_ITEMS = [
  { width: 1790, height: 1000 },
  { width: 1300, height: 1000 },
  { width: 850, height: 1000 },
  { width: 1690, height: 1000 },
  { width: 1020, height: 1000 },
  { width: 1670, height: 1000 },
  { width: 1790, height: 1000 },
  { width: 1280, height: 1000 },
  { width: 1730, height: 1000 },
  { width: 1300, height: 1000 },
];

export const DESKTOP_REF_ITEMS = [
  { width: 1790, height: 1000 },
  { width: 830, height: 1000 },
  { width: 1790, height: 1000 },
  { width: 1680, height: 1000 },
  { width: 1670, height: 1000 },
  { width: 1720, height: 1000 },
  { width: 1300, height: 1000 },
  { width: 870, height: 1000 },
  { width: 740, height: 1000 },
  { width: 1290, height: 1000 },
];

const GATES = {
  phoneLossMax: 0.9,
  desktopLossMax: 1.2,
};

function packPhone() {
  const board = { width: phoneRef.board[0], height: phoneRef.board[1] };
  const holes = phoneChromeHoles(board, { control: 56, pad: 28 });
  const poses = layoutScatter(PHONE_REF_ITEMS, board, {
    seed: 'analogue-store-ref',
    holes,
  });
  return { board, holes, poses, comp: scatterComposition(poses, board) };
}

function packDesktop() {
  const board = { width: deskRef.board[0], height: deskRef.board[1] };
  const poses = layoutScatter(DESKTOP_REF_ITEMS, board, {
    seed: 'analogue-store-desktop',
  });
  return { board, poses, comp: scatterComposition(poses, board) };
}

const phone = packPhone();
const desk = packDesktop();

const phoneFeat = scatterFeatures(phone.poses, phone.board);
const deskFeat = scatterFeatures(desk.poses, desk.board);
const phoneLoss = scatterLoss(phoneFeat, phoneRef.features);
const deskLoss = scatterLoss(deskFeat, deskRef.features);

const failures = [];
if (phoneLoss.total > GATES.phoneLossMax) {
  failures.push(`phone loss ${phoneLoss.total.toFixed(3)} > ${GATES.phoneLossMax}`);
}
if (deskLoss.total > GATES.desktopLossMax) {
  failures.push(`desktop loss ${deskLoss.total.toFixed(3)} > ${GATES.desktopLossMax}`);
}
if (phone.comp.overlaps > 0) failures.push(`phone overlaps ${phone.comp.overlaps}`);
if (desk.comp.overlaps > 0) failures.push(`desktop overlaps ${desk.comp.overlaps}`);

const hues = [12, 32, 48, 160, 200, 260, 300, 340, 80, 20];
const tileHtml = (poses) =>
  poses
    .map((p, i) => {
      const hue = hues[i % hues.length];
      return `<div class="tile" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;transform:rotate(${p.rot}deg);background:hsl(${hue} 55% 72%);z-index:${i + 1}">${i + 1}</div>`;
    })
    .join('');

try {
  copyFileSync(
    join(
      root,
      '..',
      '..',
      'home/ubuntu/.cursor/projects/agent-repos-HS-Portfolio-2026/assets/02f49ae3-7c61-41eb-9dfb-80392ad11edc.png',
    ),
    join(outDir, 'ref-phone.png'),
  );
} catch {
  // already copied into artifacts by the tracer
}

const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Scatter loss compare</title>
<style>
  body{margin:24px;font:14px/1.4 ui-sans-serif,system-ui;background:#111;color:#eee}
  .row{display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start}
  figure{margin:0}
  figcaption{margin:8px 0;color:#bbb}
  .board{position:relative;background:#fff;overflow:hidden;box-shadow:0 0 0 1px #333}
  .tile{position:absolute;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.08);display:grid;place-items:center;font:600 13px/1 ui-sans-serif;color:#222;transform-origin:center}
  .ref{display:block;border:1px solid #333}
  .pass{color:#6d6}.fail{color:#f66}
  pre{background:#1a1a1a;padding:12px;border-radius:8px;overflow:auto;max-width:960px}
  h2{margin:28px 0 8px;font-size:16px}
</style></head><body>
<h1>Scatter reference loss</h1>
<p class="${failures.length ? 'fail' : 'pass'}">${failures.length ? `${failures.length} failed` : 'all gates passed'}</p>

<h2>Phone (${phone.board.width}×${phone.board.height}) — loss ${phoneLoss.total.toFixed(3)}</h2>
<div class="row">
  <figure>
    <figcaption>Reference</figcaption>
    <img class="ref" src="./ref-phone.png" width="${phone.board.width}" alt="phone reference">
  </figure>
  <figure>
    <figcaption>Packed (same count + aspects)</figcaption>
    <div class="board" style="width:${phone.board.width}px;height:${phone.board.height}px">${tileHtml(phone.poses)}</div>
  </figure>
</div>

<h2>Desktop (${desk.board.width}×${desk.board.height}) — loss ${deskLoss.total.toFixed(3)}</h2>
<div class="row">
  <figure>
    <figcaption>Reference</figcaption>
    <img class="ref" src="./ref-desktop.png" width="${Math.round(desk.board.width / 2)}" alt="desktop reference">
  </figure>
  <figure>
    <figcaption>Packed (same count + aspects)</figcaption>
    <div class="board" style="width:${Math.round(desk.board.width / 2)}px;height:${Math.round(desk.board.height / 2)}px;transform-origin:top left">
      <div style="width:${desk.board.width}px;height:${desk.board.height}px;transform:scale(0.5);transform-origin:top left">${tileHtml(desk.poses)}</div>
    </div>
  </figure>
</div>

<pre>${JSON.stringify(
  {
    phone: { loss: phoneLoss, composition: phone.comp, features: phoneFeat },
    desktop: { loss: deskLoss, composition: desk.comp, features: deskFeat },
    failures,
  },
  null,
  2,
)}</pre>
</body></html>`;

writeFileSync(outHtml, html);

console.log('phone loss', phoneLoss.total.toFixed(3), phoneLoss.parts);
console.log('desktop loss', deskLoss.total.toFixed(3), deskLoss.parts);
console.log('phone composition', {
  cover: +phone.comp.cover.toFixed(3),
  clusterW: +phone.comp.clusterW.toFixed(3),
  clusterH: +phone.comp.clusterH.toFixed(3),
  overlaps: phone.comp.overlaps,
  rot: [phone.comp.rotMin, phone.comp.rotMax],
});
console.log('desktop composition', {
  cover: +desk.comp.cover.toFixed(3),
  clusterW: +desk.comp.clusterW.toFixed(3),
  clusterH: +desk.comp.clusterH.toFixed(3),
  overlaps: desk.comp.overlaps,
  rot: [desk.comp.rotMin, desk.comp.rotMax],
});
console.log(`wrote ${outHtml}`);

if (failures.length) {
  console.error('\nscatter-ref-loss: failed');
  for (const f of failures) console.error(`- ${f}`);
  process.exit(1);
}
console.log('\nscatter-ref-loss: ok');
