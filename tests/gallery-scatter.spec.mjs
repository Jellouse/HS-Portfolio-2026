import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  layoutScatter,
  phoneChromeHoles,
  scatterComposition,
  scatterMaxOverlap,
  scatterOverlaps,
} from '../src/lib/gallery-scatter.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PROJECTS = join(ROOT, 'src/content/projects');

const GALLERIES = ['web', 'renders', 'product', 'space'];

function projectGalleryCounts() {
  const counts = Object.fromEntries(GALLERIES.map((id) => [id, 0]));
  for (const slug of readdirSync(PROJECTS)) {
    const file = join(PROJECTS, slug, 'index.yaml');
    let raw = '';
    try {
      raw = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (!/^published:\s*true\s*$/m.test(raw)) continue;
    const found = new Set();
    for (const match of raw.matchAll(/gallery:\s*(web|renders|product|space)/g)) {
      found.add(match[1]);
    }
    for (const id of found) counts[id] += 1;
  }
  return counts;
}

const failures = [];
const check = (ok, msg) => {
  if (!ok) failures.push(msg);
};

{
  const items = [
    { width: 1600, height: 1000 },
    { width: 900, height: 1200 },
    { width: 1400, height: 900 },
    { width: 800, height: 800 },
    { width: 1100, height: 1400 },
    { width: 1600, height: 900 },
  ];
  const board = { width: 1100, height: 700 };
  const poses = layoutScatter(items, board, { seed: 'analogue-store' });
  check(poses.length === items.length, `expected ${items.length} poses, got ${poses.length}`);
  check(scatterOverlaps(poses, 0).length === 0, 'desktop poses overlapped');
  check(scatterMaxOverlap(poses) <= 0.001, 'desktop maxOverlap not zero');
  for (const pose of poses) {
    check(pose.w > 0 && pose.h > 0, 'pose had empty size');
    check(Math.abs(pose.rot) <= 12.05, `desktop rotation out of range ${pose.rot}`);
  }
  const mid = scatterComposition(poses, board);
  check(Math.abs(mid.cx - board.width / 2) <= 2, `desktop cluster x ${mid.cx.toFixed(1)} not centred`);
  check(Math.abs(mid.cy - board.height / 2) <= 2, `desktop cluster y ${mid.cy.toFixed(1)} not centred`);
  check(mid.cover >= 0.24, `desktop pile too sparse: cover ${mid.cover.toFixed(2)}`);
  check(mid.cover <= 0.7, `desktop pile too dense: cover ${mid.cover.toFixed(2)}`);
  check(mid.aspect <= 2.05, `desktop cluster too belt-like: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.aspect >= 0.55, `desktop cluster too tall: aspect ${mid.aspect.toFixed(2)}`);
  const again = layoutScatter(items, board, { seed: 'analogue-store' });
  check(
    JSON.stringify(poses) === JSON.stringify(again),
    'layout was not deterministic for the same seed',
  );
}

{
  const tall = Array.from({ length: 12 }, (_, i) => ({
    width: 800 + (i % 3) * 200,
    height: 1000 + (i % 2) * 200,
  }));
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(tall, board, { seed: 'atomic-ski', holes });
  check(poses.length === tall.length, `phone board expected ${tall.length} poses`);
  check(scatterOverlaps(poses, 0).length === 0, 'phone poses overlapped');
  check(scatterMaxOverlap(poses) <= 0.001, 'phone maxOverlap not zero');
  for (const pose of poses) {
    check(Math.abs(pose.rot) <= 34.05, `phone rotation out of range ${pose.rot}`);
    for (const hole of holes) {
      const coversCentre =
        pose.x < hole.x + hole.w / 2 &&
        pose.x + pose.w > hole.x + hole.w / 2 &&
        pose.y < hole.y + hole.h / 2 &&
        pose.y + pose.h > hole.y + hole.h / 2;
      check(!coversCentre, `phone tile covered chrome hole centre at ${hole.x},${hole.y}`);
    }
  }
  const mid = scatterComposition(poses, board);
  check(Math.abs(mid.cx - board.width / 2) <= 12, `phone cluster x ${mid.cx.toFixed(1)} not centred`);
  check(Math.abs(mid.cy - board.height / 2) <= 56, `phone cluster y ${mid.cy.toFixed(1)} not centred`);
  check(mid.cover >= 0.28, `phone cluster too sparse: cover ${mid.cover.toFixed(2)}`);
  check(mid.cover <= 0.7, `phone cluster too dense: cover ${mid.cover.toFixed(2)}`);
  check(mid.clusterW >= 0.75, `phone cloud avoids the sides: ${mid.clusterW.toFixed(2)}`);
  check(mid.aspect >= 0.42, `phone cloud too spine-like: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.aspect <= 0.95, `phone cloud too belt-like: aspect ${mid.aspect.toFixed(2)}`);
}

{
  // Five landscape tiles must stay a field, not a stacked column, and never overlap.
  const five = Array.from({ length: 5 }, (_, i) => ({
    width: 1600,
    height: 1000 + (i % 2) * 80,
  }));
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(five, board, { seed: 'wework-growth', holes });
  check(poses.length === five.length, `five-tile phone expected ${five.length}`);
  check(scatterOverlaps(poses, 0).length === 0, 'five-tile phone overlapped');
  const mid = scatterComposition(poses, board);
  check(mid.aspect >= 0.45, `five landscape spine: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.clusterW >= 0.72, `five landscape avoids sides: ${mid.clusterW.toFixed(2)}`);
  check(mid.cover >= 0.24, `five landscape too sparse: cover ${mid.cover.toFixed(2)}`);
  const signs = poses.map((p) => Math.sign(p.rot) || 1);
  check(new Set(signs).size >= 2, 'five landscape rotations all lean one way');
}

{
  const seven = Array.from({ length: 7 }, (_, i) => ({
    width: 900 + (i % 4) * 180,
    height: 700 + (i % 3) * 220,
  }));
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(seven, board, { seed: 'analogue-counters', holes });
  check(poses.length === seven.length, `seven-tile phone expected ${seven.length}`);
  check(scatterOverlaps(poses, 0).length === 0, 'seven-tile phone overlapped');
  const mid = scatterComposition(poses, board);
  check(mid.cover >= 0.24, `seven-tile phone too sparse: cover ${mid.cover.toFixed(2)}`);
  check(mid.aspect >= 0.48, `seven-tile phone spine: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.clusterW >= 0.72, `seven-tile avoids sides: ${mid.clusterW.toFixed(2)}`);
}

{
  const few = [
    { width: 1400, height: 900 },
    { width: 900, height: 1200 },
    { width: 1100, height: 1100 },
    { width: 1600, height: 1000 },
  ];
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(few, board, { seed: 'analogue-store-space', holes });
  check(poses.length === few.length, `four-tile phone expected ${few.length}`);
  check(scatterOverlaps(poses, 0).length === 0, 'four-tile overlapped');
  const mid = scatterComposition(poses, board);
  check(Math.abs(mid.cx - board.width / 2) <= 14, `four-tile x ${mid.cx.toFixed(1)} not centred`);
  check(mid.clusterW >= 0.65, `four-tile pile too narrow: ${mid.clusterW.toFixed(2)}`);
}

{
  const many = Array.from({ length: 9 }, (_, i) => ({
    width: 900 + (i % 4) * 180,
    height: 700 + (i % 3) * 220,
  }));
  const board = { width: 1440, height: 820 };
  const poses = layoutScatter(many, board, { seed: 'ilgm-3-d-renders' });
  check(poses.length === many.length, `wide board expected ${many.length} poses`);
  check(scatterOverlaps(poses, 0).length === 0, 'wide board poses overlapped');
  const mid = scatterComposition(poses, board);
  check(mid.aspect <= 1.9, `wide cluster too belt-like: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.aspect >= 0.55, `wide cluster too tall: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.cover >= 0.2, `wide board too sparse: cover ${mid.cover.toFixed(2)}`);
}

{
  const counts = projectGalleryCounts();
  check(counts.web >= 2, `web should have multiple project pages, got ${counts.web}`);
  check(counts.renders >= 3, `renders should have multiple project pages, got ${counts.renders}`);
  check(counts.space >= 2, `space should have multiple project pages, got ${counts.space}`);
  check(counts.product >= 1, `product should have at least one project page, got ${counts.product}`);
  console.log('gallery page counts', counts);
}

if (failures.length) {
  console.error(`\ngallery-scatter: ${failures.length} failed`);
  for (const f of failures) console.error(`- ${f}`);
  process.exit(1);
}

console.log('\ngallery-scatter: ok');
assert.equal(failures.length, 0);
