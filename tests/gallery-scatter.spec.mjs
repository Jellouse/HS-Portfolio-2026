import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  layoutScatter,
  phoneChromeHoles,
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

const clusterMetrics = (poses) => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let area = 0;
  const cxs = [];
  const cys = [];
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
    area += pose.w * pose.h;
    cxs.push(cx);
    cys.push(cy);
  }
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width: maxX - minX,
    height: maxY - minY,
    aspect: (maxX - minX) / Math.max(1, maxY - minY),
    area,
    spreadX: Math.max(...cxs) - Math.min(...cxs),
    spreadY: Math.max(...cys) - Math.min(...cys),
    maxW: Math.max(...poses.map((p) => p.w)),
    minY: Math.min(...poses.map((p) => p.y)),
    maxY: Math.max(...poses.map((p) => p.y + p.h)),
  };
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
  const peak = scatterMaxOverlap(poses);
  check(peak <= 0.24, `desktop overlap too deep: ${peak.toFixed(2)}`);
  for (const pose of poses) {
    check(pose.w > 0 && pose.h > 0, 'pose had empty size');
    check(Math.abs(pose.rot) <= 16.05, `desktop rotation out of range ${pose.rot}`);
  }
  const mid = clusterMetrics(poses);
  check(Math.abs(mid.cx - board.width / 2) <= 2, `desktop cluster x ${mid.cx.toFixed(1)} not centred`);
  check(Math.abs(mid.cy - board.height / 2) <= 2, `desktop cluster y ${mid.cy.toFixed(1)} not centred`);
  const cover = mid.area / (board.width * board.height);
  check(cover >= 0.24, `desktop pile too sparse: cover ${cover.toFixed(2)}`);
  check(cover <= 0.7, `desktop pile too dense: cover ${cover.toFixed(2)}`);
  check(mid.aspect <= 1.75, `desktop cluster too belt-like: aspect ${mid.aspect.toFixed(2)}`);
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
  const peak = scatterMaxOverlap(poses);
  check(peak <= 0.3, `phone overlap too deep: ${peak.toFixed(2)}`);
  for (const pose of poses) {
    check(Math.abs(pose.rot) <= 24.05, `phone rotation out of range ${pose.rot}`);
    for (const hole of holes) {
      const coversCentre =
        pose.x < hole.x + hole.w / 2 &&
        pose.x + pose.w > hole.x + hole.w / 2 &&
        pose.y < hole.y + hole.h / 2 &&
        pose.y + pose.h > hole.y + hole.h / 2;
      check(!coversCentre, `phone tile covered chrome hole centre at ${hole.x},${hole.y}`);
    }
  }
  const mid = clusterMetrics(poses);
  check(Math.abs(mid.cx - board.width / 2) <= 10, `phone cluster x ${mid.cx.toFixed(1)} not centred`);
  check(Math.abs(mid.cy - board.height / 2) <= 48, `phone cluster y ${mid.cy.toFixed(1)} not centred`);
  const cover = mid.area / (board.width * board.height);
  check(cover >= 0.24, `phone cluster too sparse: cover ${cover.toFixed(2)}`);
  check(cover <= 0.72, `phone cluster too dense: cover ${cover.toFixed(2)}`);
  check(mid.maxW >= 80, `phone tiles still boxed small: maxW ${mid.maxW}`);
  check(mid.spreadX >= 140, `phone cloud too narrow: spread ${mid.spreadX.toFixed(0)}`);
  check(mid.spreadY >= 180, `phone cloud too short: spread ${mid.spreadY.toFixed(0)}`);
  check(mid.aspect >= 0.52, `phone cloud too spine-like: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.aspect <= 1.45, `phone cloud too belt-like: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.width >= board.width * 0.68, `phone cloud avoids the sides: width ${Math.round(mid.width)}`);
  check(mid.spreadX >= board.width * 0.4, `phone centres too centred: ${mid.spreadX.toFixed(0)}`);
}

{
  // Five landscape tiles must not collapse into a vertical staircase.
  const five = Array.from({ length: 5 }, (_, i) => ({
    width: 1600,
    height: 1000 + (i % 2) * 80,
  }));
  const board = { width: 350, height: 828 };
  const holes = phoneChromeHoles(board);
  const poses = layoutScatter(five, board, { seed: 'wework-growth', holes });
  check(poses.length === five.length, `five-tile phone expected ${five.length}`);
  check(scatterMaxOverlap(poses) <= 0.3, 'five-tile phone overlap too deep');
  const mid = clusterMetrics(poses);
  check(mid.aspect >= 0.72, `five landscape spine: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.spreadX >= 110, `five landscape too narrow: ${mid.spreadX.toFixed(0)}`);
  check(mid.width >= board.width * 0.68, `five landscape avoids sides: ${Math.round(mid.width)}`);
  const cover = mid.area / (board.width * board.height);
  check(cover >= 0.22, `five landscape too sparse: cover ${cover.toFixed(2)}`);
  check(mid.height <= board.height * 0.58, `five landscape too tall: ${Math.round(mid.height)}`);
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
  check(scatterMaxOverlap(poses) <= 0.3, 'seven-tile phone overlap too deep');
  const mid = clusterMetrics(poses);
  check(mid.maxW >= 110, `seven-tile phone still boxed: maxW ${mid.maxW}`);
  check(mid.minY < 220, `seven-tile phone never reaches above buttons: minY ${mid.minY}`);
  check(mid.maxY > board.height * 0.55, `seven-tile phone stays too high: maxY ${mid.maxY}`);
  check(mid.aspect >= 0.55, `seven-tile phone spine: aspect ${mid.aspect.toFixed(2)}`);
  const cover = mid.area / (board.width * board.height);
  check(cover >= 0.26, `seven-tile phone too sparse: cover ${cover.toFixed(2)}`);
  check(mid.spreadX >= board.width * 0.35, `seven-tile centres too centred: ${mid.spreadX.toFixed(0)}`);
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
  const mid = clusterMetrics(poses);
  check(Math.abs(mid.cx - board.width / 2) <= 12, `four-tile x ${mid.cx.toFixed(1)} not centred`);
  check(mid.spreadX >= 90, `four-tile pile too narrow: ${mid.spreadX.toFixed(0)}`);
  check(scatterMaxOverlap(poses) <= 0.3, 'four-tile overlap too deep');
  check(mid.aspect >= 0.62, `four-tile spine: aspect ${mid.aspect.toFixed(2)}`);
}

{
  const many = Array.from({ length: 9 }, (_, i) => ({
    width: 900 + (i % 4) * 180,
    height: 700 + (i % 3) * 220,
  }));
  const board = { width: 1440, height: 820 };
  const poses = layoutScatter(many, board, { seed: 'ilgm-3-d-renders' });
  check(poses.length === many.length, `wide board expected ${many.length} poses`);
  check(scatterMaxOverlap(poses) <= 0.24, 'wide board overlap too deep');
  const mid = clusterMetrics(poses);
  check(mid.aspect <= 1.9, `wide cluster too belt-like: aspect ${mid.aspect.toFixed(2)}`);
  check(mid.aspect >= 0.55, `wide cluster too tall: aspect ${mid.aspect.toFixed(2)}`);
  const cover = mid.area / (board.width * board.height);
  check(cover >= 0.2, `wide board too sparse: cover ${cover.toFixed(2)}`);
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
