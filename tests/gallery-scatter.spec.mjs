import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layoutScatter, phoneChromeHoles, scatterOverlaps } from '../src/lib/gallery-scatter.mjs';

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

const clusterCenter = (poses) => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pose of poses) {
    const rad = (pose.rot * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const bw = pose.w * c + pose.h * s;
    const bh = pose.w * s + pose.h * c;
    const cx = pose.x + pose.w / 2;
    const cy = pose.y + pose.h / 2;
    minX = Math.min(minX, cx - bw / 2);
    maxX = Math.max(maxX, cx + bw / 2);
    minY = Math.min(minY, cy - bh / 2);
    maxY = Math.max(maxY, cy + bh / 2);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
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
  const overlaps = scatterOverlaps(poses, 8);
  check(overlaps.length === 0, `poses overlapped: ${JSON.stringify(overlaps)}`);
  for (const pose of poses) {
    check(pose.w > 0 && pose.h > 0, 'pose had empty size');
    check(Math.abs(pose.rot) <= 5.05, `desktop rotation out of range ${pose.rot}`);
  }
  const mid = clusterCenter(poses);
  check(Math.abs(mid.cx - board.width / 2) <= 2, `desktop cluster x ${mid.cx.toFixed(1)} not centred`);
  check(Math.abs(mid.cy - board.height / 2) <= 2, `desktop cluster y ${mid.cy.toFixed(1)} not centred`);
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
  // Full-bleed phone board with chrome holes (matches live paint).
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(tall, board, { seed: 'atomic-ski', holes });
  check(poses.length === tall.length, `phone board expected ${tall.length} poses`);
  check(scatterOverlaps(poses, 0).length === 0, `phone poses overlapped: ${JSON.stringify(scatterOverlaps(poses, 0))}`);
  for (const pose of poses) {
    check(Math.abs(pose.rot) <= 8.05, `phone rotation out of range ${pose.rot}`);
    for (const hole of holes) {
      // Tiles may kiss a hole edge but should not cover its centre.
      const coversCentre =
        pose.x < hole.x + hole.w / 2 &&
        pose.x + pose.w > hole.x + hole.w / 2 &&
        pose.y < hole.y + hole.h / 2 &&
        pose.y + pose.h > hole.y + hole.h / 2;
      check(!coversCentre, `phone tile covered chrome hole centre at ${hole.x},${hole.y}`);
    }
  }
  const mid = clusterCenter(poses);
  check(Math.abs(mid.cx - board.width / 2) <= 8, `phone cluster x ${mid.cx.toFixed(1)} not centred`);
  check(Math.abs(mid.cy - board.height / 2) <= 40, `phone cluster y ${mid.cy.toFixed(1)} not centred`);
  let area = 0;
  let maxW = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const cxs = [];
  const cys = [];
  for (const pose of poses) {
    area += pose.w * pose.h;
    maxW = Math.max(maxW, pose.w);
    minX = Math.min(minX, pose.x);
    maxX = Math.max(maxX, pose.x + pose.w);
    minY = Math.min(minY, pose.y);
    maxY = Math.max(maxY, pose.y + pose.h);
    cxs.push(pose.x + pose.w / 2);
    cys.push(pose.y + pose.h / 2);
  }
  const cover = area / (board.width * board.height);
  const spreadX = Math.max(...cxs) - Math.min(...cxs);
  const spreadY = Math.max(...cys) - Math.min(...cys);
  const cloudAspect = (maxX - minX) / Math.max(1, maxY - minY);
  check(cover >= 0.18, `phone cluster too sparse: cover ${cover.toFixed(2)}`);
  check(maxW >= 80, `phone tiles still boxed small: maxW ${maxW}`);
  check(spreadX >= 100, `phone cloud too narrow: spread ${spreadX.toFixed(0)}`);
  check(spreadY >= 140, `phone cloud too short: spread ${spreadY.toFixed(0)}`);
  check(cloudAspect >= 0.5, `phone cloud too spine-like: aspect ${cloudAspect.toFixed(2)}`);
  check(cloudAspect <= 1.45, `phone cloud too belt-like: aspect ${cloudAspect.toFixed(2)}`);
  // Must use the side bands — the old L/R holes left a ~120px-wide corridor.
  check(maxX - minX >= board.width * 0.7, `phone cloud avoids the sides: width ${Math.round(maxX - minX)}`);
}

{
  // Seven-item phone page (Analogue Store) should stay clear and fairly large.
  const seven = Array.from({ length: 7 }, (_, i) => ({
    width: 900 + (i % 4) * 180,
    height: 700 + (i % 3) * 220,
  }));
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(seven, board, { seed: 'analogue-counters', holes });
  check(poses.length === seven.length, `seven-tile phone expected ${seven.length}`);
  check(scatterOverlaps(poses, 6).length === 0, 'seven-tile phone overlapped');
  const maxW = Math.max(...poses.map((p) => p.w));
  check(maxW >= 110, `seven-tile phone still boxed: maxW ${maxW}`);
  const minY = Math.min(...poses.map((p) => p.y));
  const maxY = Math.max(...poses.map((p) => p.y + p.h));
  check(minY < 160, `seven-tile phone never reaches above buttons: minY ${minY}`);
  // Bottom chrome hole is fixed; tiles wrap beside it, not through it.
  check(maxY > board.height * 0.55, `seven-tile phone stays too high: maxY ${maxY}`);
}

{
  // Wide desktop with many tiles must not collapse into one long centre row.
  const many = Array.from({ length: 9 }, (_, i) => ({
    width: 900 + (i % 4) * 180,
    height: 700 + (i % 3) * 220,
  }));
  const board = { width: 1440, height: 820 };
  const poses = layoutScatter(many, board, { seed: 'ilgm-3-d-renders' });
  check(poses.length === many.length, `wide board expected ${many.length} poses`);
  check(scatterOverlaps(poses, 8).length === 0, 'wide board poses overlapped');
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pose of poses) {
    minX = Math.min(minX, pose.x);
    maxX = Math.max(maxX, pose.x + pose.w);
    minY = Math.min(minY, pose.y);
    maxY = Math.max(maxY, pose.y + pose.h);
  }
  const aspect = (maxX - minX) / Math.max(1, maxY - minY);
  check(aspect <= 1.7, `wide cluster too belt-like: aspect ${aspect.toFixed(2)}`);
  check(aspect >= 0.55, `wide cluster too tall: aspect ${aspect.toFixed(2)}`);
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
