#!/usr/bin/env node
/**
 * Self-validate scatter against the johann.space Analogue Store reference composition.
 * Uses the same tile count + aspect mix as the reference, packs on a phone board,
 * and checks density / overlap / rotation / cluster placement.
 *
 * Exit 0 only when every gate passes. Writes a side-by-side preview HTML.
 *
 * Usage: node scripts/scatter-ref-validate.mjs [out.html]
 */
import { writeFileSync } from 'node:fs';
import {
  layoutScatter,
  phoneChromeHoles,
  scatterComposition,
} from '../src/lib/gallery-scatter.mjs';

const out = process.argv[2] || '/opt/cursor/artifacts/scatter-trace/ref-validate.html';

// True aspects recovered from the clean phone PNG (AABB + fill).
export const REF_ITEMS = [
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

// Targets from the clean phone reference (750×1344), scaled to this board.
const GATES = {
  overlaps: 0,
  coverMin: 0.33,
  coverMax: 0.55,
  clusterWMin: 0.82,
  clusterHMin: 0.7,
  clusterHMax: 0.92,
  aspectMin: 0.5,
  aspectMax: 0.85,
  centerXMax: 28,
  centerYMax: 140,
  rotAbsMax: 34.05,
  rotAbsMinPeak: 8,
};

const board = { width: 750, height: 1344 };
const holes = phoneChromeHoles(board, { control: 56, pad: 28 });
const poses = layoutScatter(REF_ITEMS, board, { seed: 'analogue-store-ref', holes });
const comp = scatterComposition(poses, board);

const failures = [];
const check = (ok, msg) => {
  if (!ok) failures.push(msg);
};

check(poses.length === REF_ITEMS.length, `expected ${REF_ITEMS.length} poses, got ${poses.length}`);
check(comp.overlaps === GATES.overlaps, `overlaps ${comp.overlaps} (want ${GATES.overlaps})`);
check(comp.maxOverlap <= 0.001, `maxOverlap ${comp.maxOverlap.toFixed(3)} (want 0)`);
check(comp.cover >= GATES.coverMin, `cover ${comp.cover.toFixed(3)} < ${GATES.coverMin}`);
check(comp.cover <= GATES.coverMax, `cover ${comp.cover.toFixed(3)} > ${GATES.coverMax}`);
check(comp.clusterW >= GATES.clusterWMin, `clusterW ${comp.clusterW.toFixed(3)} < ${GATES.clusterWMin}`);
check(comp.clusterH >= GATES.clusterHMin, `clusterH ${comp.clusterH.toFixed(3)} < ${GATES.clusterHMin}`);
check(comp.clusterH <= GATES.clusterHMax, `clusterH ${comp.clusterH.toFixed(3)} > ${GATES.clusterHMax}`);
check(comp.aspect >= GATES.aspectMin, `aspect ${comp.aspect.toFixed(3)} < ${GATES.aspectMin}`);
check(comp.aspect <= GATES.aspectMax, `aspect ${comp.aspect.toFixed(3)} > ${GATES.aspectMax}`);
check(
  Math.abs(comp.cx - board.width / 2) <= GATES.centerXMax,
  `cluster x ${comp.cx.toFixed(1)} off centre`,
);
check(
  Math.abs(comp.cy - board.height / 2) <= GATES.centerYMax,
  `cluster y ${comp.cy.toFixed(1)} off centre`,
);
check(comp.rotAbsMax <= GATES.rotAbsMax + 0.05, `rotAbsMax ${comp.rotAbsMax.toFixed(1)} too wild`);
check(
  comp.rotAbsMax >= GATES.rotAbsMinPeak,
  `rotAbsMax ${comp.rotAbsMax.toFixed(1)} too flat (want some tilt)`,
);

const hues = [12, 32, 48, 160, 200, 260, 300, 340, 80, 20];
const tiles = poses
  .map((p, i) => {
    const hue = hues[i % hues.length];
    return `<div class="tile" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;transform:rotate(${p.rot}deg);background:hsl(${hue} 55% 72%);z-index:${i + 1};border-radius:8px">${i + 1}</div>`;
  })
  .join('');
const holeSvg = holes
  .map(
    (h) =>
      `<div class="hole" style="left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px"></div>`,
  )
  .join('');

const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Scatter ref validate</title>
<style>
  body{margin:24px;font:14px/1.4 ui-sans-serif,system-ui;background:#111;color:#eee}
  .row{display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start}
  figure{margin:0}
  figcaption{margin:8px 0;color:#bbb}
  .board{position:relative;width:${board.width}px;height:${board.height}px;background:#fff;overflow:hidden}
  .tile{position:absolute;box-shadow:0 4px 18px rgba(0,0,0,.08);display:grid;place-items:center;font:600 13px/1 ui-sans-serif;color:#222;transform-origin:center}
  .hole{position:absolute;background:rgba(0,0,0,.06);outline:1px dashed rgba(0,0,0,.2)}
  .ref{width:${board.width}px;height:auto;border:1px solid #333}
  .pass{color:#6d6}.fail{color:#f66}
  pre{background:#1a1a1a;padding:12px;border-radius:8px;overflow:auto}
</style></head><body>
<h1>Scatter reference self-validation</h1>
<p class="${failures.length ? 'fail' : 'pass'}">${failures.length ? `${failures.length} failed` : 'all gates passed'}</p>
<div class="row">
  <figure>
    <figcaption>Reference (johann.space)</figcaption>
    <img class="ref" src="./ref-phone.png" alt="reference">
  </figure>
  <figure>
    <figcaption>Packed result (${REF_ITEMS.length} tiles, same aspect mix)</figcaption>
    <div class="board">${holeSvg}${tiles}</div>
  </figure>
</div>
<pre>${JSON.stringify({ composition: comp, failures }, null, 2)}</pre>
</body></html>`;

writeFileSync(out, html);

console.log('composition', {
  cover: +comp.cover.toFixed(3),
  clusterW: +comp.clusterW.toFixed(3),
  clusterH: +comp.clusterH.toFixed(3),
  aspect: +comp.aspect.toFixed(3),
  overlaps: comp.overlaps,
  maxOverlap: +comp.maxOverlap.toFixed(3),
  rot: [+comp.rotMin.toFixed(1), +comp.rotMax.toFixed(1)],
  center: [+comp.cx.toFixed(1), +comp.cy.toFixed(1)],
});
console.log(`wrote ${out}`);

if (failures.length) {
  console.error('\nscatter-ref-validate: failed');
  for (const f of failures) console.error(`- ${f}`);
  process.exit(1);
}

console.log('\nscatter-ref-validate: ok');
