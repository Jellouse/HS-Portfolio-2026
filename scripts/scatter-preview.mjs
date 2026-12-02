#!/usr/bin/env node
/**
 * Render scatter layouts to an HTML board for visual self-test.
 * Usage: node scripts/scatter-preview.mjs [out.html]
 */
import { writeFileSync } from 'node:fs';
import { layoutScatter, phoneChromeHoles, scatterMaxOverlap, scatterOverlaps } from '../src/lib/gallery-scatter.mjs';

const out = process.argv[2] || '/tmp/scatter-preview.html';

const boards = [
  {
    label: 'phone-5 landscape (WeWork-like)',
    seed: 'wework-growth',
    board: { width: 350, height: 828 },
    phone: true,
    items: Array.from({ length: 5 }, (_, i) => ({
      width: 1600,
      height: 1000 + (i % 2) * 80,
    })),
  },
  {
    label: 'phone-7 mixed',
    seed: 'analogue-counters',
    board: { width: 350, height: 828 },
    phone: true,
    items: Array.from({ length: 7 }, (_, i) => ({
      width: 900 + (i % 4) * 180,
      height: 700 + (i % 3) * 220,
    })),
  },
  {
    label: 'phone-12 heavy',
    seed: 'atomic-ski',
    board: { width: 350, height: 828 },
    phone: true,
    items: Array.from({ length: 12 }, (_, i) => ({
      width: 800 + (i % 3) * 200,
      height: 1000 + (i % 2) * 200,
    })),
  },
  {
    label: 'desktop-6',
    seed: 'analogue-store',
    board: { width: 1100, height: 700 },
    phone: false,
    items: [
      { width: 1600, height: 1000 },
      { width: 900, height: 1200 },
      { width: 1400, height: 900 },
      { width: 800, height: 800 },
      { width: 1100, height: 1400 },
      { width: 1600, height: 900 },
    ],
  },
];

const hues = [12, 32, 48, 160, 200, 260, 300, 340];

function metrics(poses, board) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let area = 0;
  for (const p of poses) {
    area += p.w * p.h;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x + p.w);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y + p.h);
  }
  return {
    cover: area / (board.width * board.height),
    aspect: (maxX - minX) / Math.max(1, maxY - minY),
    contacts: scatterOverlaps(poses, 0).length,
    maxOverlap: scatterMaxOverlap(poses),
    width: maxX - minX,
  };
}

const sections = boards.map((entry) => {
  const holes = entry.phone ? phoneChromeHoles(entry.board) : [];
  const poses = layoutScatter(entry.items, entry.board, { seed: entry.seed, holes });
  const m = metrics(poses, entry.board);
  const tiles = poses
    .map((p, i) => {
      const hue = hues[i % hues.length];
      return `<div class="tile" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;transform:rotate(${p.rot}deg);background:hsl(${hue} 55% 72%);z-index:${i + 1}">${i + 1}</div>`;
    })
    .join('');
  const holeSvg = holes
    .map(
      (h) =>
        `<div class="hole" style="left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px"></div>`,
    )
    .join('');
  return `<section>
    <h2>${entry.label}</h2>
    <p>cover ${m.cover.toFixed(2)} · aspect ${m.aspect.toFixed(2)} · contacts ${m.contacts} · maxOverlap ${m.maxOverlap.toFixed(2)} · width ${Math.round(m.width)}</p>
    <div class="board" style="width:${entry.board.width}px;height:${entry.board.height}px">${holeSvg}${tiles}</div>
  </section>`;
});

const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Scatter preview</title>
<style>
  body{margin:24px;font:14px/1.4 ui-sans-serif,system-ui;background:#eee;color:#111}
  section{margin:0 0 40px}
  .board{position:relative;background:#fff;overflow:hidden;border:1px solid #ddd;margin-top:8px}
  .tile{position:absolute;border-radius:15px;box-shadow:0 4px 18px rgba(0,0,0,.08);display:grid;place-items:center;font:600 13px/1 ui-sans-serif;color:#222;transform-origin:center}
  .hole{position:absolute;background:rgba(0,0,0,.06);outline:1px dashed rgba(0,0,0,.2);pointer-events:none}
</style></head><body>
<h1>Scatter layout preview</h1>
${sections.join('\n')}
</body></html>`;

writeFileSync(out, html);
console.log(`wrote ${out}`);
for (const entry of boards) {
  const holes = entry.phone ? phoneChromeHoles(entry.board) : [];
  const poses = layoutScatter(entry.items, entry.board, { seed: entry.seed, holes });
  const m = metrics(poses, entry.board);
  console.log(entry.label, {
    cover: +m.cover.toFixed(3),
    aspect: +m.aspect.toFixed(2),
    contacts: m.contacts,
    maxOverlap: +m.maxOverlap.toFixed(3),
    width: Math.round(m.width),
  });
}
