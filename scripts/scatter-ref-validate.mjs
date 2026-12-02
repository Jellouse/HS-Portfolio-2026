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

const out = process.argv[2] || '/opt/cursor/artifacts/scatter-ref-validate.html';

// Measured from the reference screenshot: 10 tiles, landscape majority + squares.
// Aspects mirror the Analogue Store collage (3:2, 5:4, 1:1, 4:3).
export const REF_ITEMS = [
  { width: 1500, height: 1000 }, // 3:2 landscape
  { width: 1250, height: 1000 }, // 5:4 landscape
  { width: 1000, height: 1000 }, // square
  { width: 1500, height: 1000 }, // 3:2
  { width: 1000, height: 1000 }, // square (steep rot candidate)
  { width: 1333, height: 1000 }, // 4:3
  { width: 1500, height: 1000 }, // 3:2
  { width: 1000, height: 1000 }, // square
  { width: 1500, height: 1000 }, // 3:2
  { width: 1250, height: 1000 }, // 5:4
];

// Targets from reference measurement (phone white board ~350×~780 usable).
const GATES = {
  overlaps: 0,
  // ~0.44 of the white gallery band ≈ ~0.34–0.40 of the full phone frame.
  coverMin: 0.33,
  coverMax: 0.55,
  clusterWMin: 0.82,
  clusterHMin: 0.58,
  clusterHMax: 0.88,
  // Portrait board: reference cluster is wide and tall (~0.5–0.7 W/H).
  aspectMin: 0.45,
  aspectMax: 0.85,
  centerXMax: 18,
  centerYMax: 48,
  rotAbsMax: 30,
  rotAbsMinPeak: 8,
};

const board = { width: 350, height: 828 };
const holes = phoneChromeHoles(board);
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
    <img class="ref" src="/home/ubuntu/.cursor/projects/agent-repos-HS-Portfolio-2026/assets/01a235e3-52a9-7921-9d1c-96b78732cf74.jpg" alt="reference">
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
