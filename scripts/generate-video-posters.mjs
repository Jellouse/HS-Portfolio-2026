
/**
 * Extract a first-frame WebP for every humansize-media video that has no
 * Keystatic / process still poster. Writes public/video-posters/... and
 * refreshes src/lib/video-poster-meta.json. Does not touch videos that
 * already have a manual poster in YAML.
 *
 * Usage: node scripts/generate-video-posters.mjs
 * Optional: --force regenerates even when the webp already exists.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const force = process.argv.includes('--force');
const MEDIA = 'https://humansize-media.schnettker-johann.workers.dev/';
const VIDEO_EXT = /\.(mp4|webm|mov)$/i;
const outRoot = join(root, 'public/video-posters');
const metaPath = join(root, 'src/lib/video-poster-meta.json');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.ya?ml$/i.test(name)) out.push(path);
  }
  return out;
}

function posterKey(videoUrl) {
  if (!videoUrl.startsWith(MEDIA) || !VIDEO_EXT.test(videoUrl.split(/[?#]/)[0])) return '';
  return videoUrl.slice(MEDIA.length).split(/[?#]/)[0].replace(VIDEO_EXT, '.poster.webp');
}

/** @type {Map<string, { needsAuto: boolean, sources: string[] }>} */
const videos = new Map();

function note(url, hasManual, source) {
  if (!url || !String(url).startsWith(MEDIA)) return;
  const cur = videos.get(url) || { needsAuto: true, sources: [] };
  if (hasManual) cur.needsAuto = false;
  cur.sources.push(source);
  videos.set(url, cur);
}

function isVideoPath(value) {
  return typeof value === 'string' && VIDEO_EXT.test(value.trim().split(/[?#]/)[0]);
}

for (const file of walk(join(root, 'src/content'))) {
  const rel = file.slice(root.length + 1);
  const doc = parse(readFileSync(file, 'utf8'));

  for (const [i, block] of (doc?.blocks || []).entries()) {
    if (block?.discriminant === 'video' && block.value?.src) {
      note(block.value.src, Boolean(block.value.poster), `${rel} video[${i}]`);
    }
    if (block?.discriminant === 'process') {
      for (const [j, item] of (block.value?.images || []).entries()) {
        const video = item.video || (isVideoPath(item.src) ? item.src : '');
        if (!video) continue;
        const manual = Boolean(item.poster) || (item.src && !isVideoPath(item.src));
        note(video, manual, `${rel} process[${i}].${j}`);
      }
    }
  }

  for (const [i, image] of (doc?.images || []).entries()) {
    if (image?.discriminant === 'project' && image.value?.video) {
      note(image.value.video, Boolean(image.value.src), `${rel} service-project[${i}]`);
    }
    const src = image?.value?.src;
    if (src && isVideoPath(src)) note(src, false, `${rel} service-src[${i}]`);
  }
}

const need = [...videos.entries()].filter(([, info]) => info.needsAuto);
const skipped = [...videos.entries()].filter(([, info]) => !info.needsAuto);
console.log(`videos with manual poster (left alone): ${skipped.length}`);
console.log(`videos needing auto poster: ${need.length}`);

const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
const tmpDir = join(root, '.cache/video-posters');
mkdirSync(tmpDir, { recursive: true });

let wrote = 0;
let failed = 0;

for (const [url] of need) {
  const key = posterKey(url);
  if (!key) continue;
  const dest = join(outRoot, key);
  mkdirSync(dirname(dest), { recursive: true });

  if (!force && existsSync(dest) && meta[key]?.width) {
    continue;
  }

  const id = createHash('sha1').update(url).digest('hex').slice(0, 12);
  const raw = join(tmpDir, `${id}.png`);
  const result = spawnSync(
    'ffmpeg',
    ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '0', '-i', url, '-frames:v', '1', '-update', '1', raw],
    { encoding: 'utf8' },
  );
  if (result.status !== 0 || !existsSync(raw)) {
    console.error(`FAIL ${url}\n${result.stderr || result.stdout || 'ffmpeg failed'}`);
    failed += 1;
    continue;
  }

  const image = sharp(raw).rotate();
  const { width, height } = await image.metadata();
  const maxEdge = 2000;
  const resized =
    Math.max(width || 0, height || 0) > maxEdge
      ? image.resize({
          width: width >= height ? maxEdge : undefined,
          height: height > width ? maxEdge : undefined,
          fit: 'inside',
          withoutEnlargement: true,
        })
      : image;
  await resized.webp({ quality: 82, effort: 4 }).toFile(dest);
  const finalMeta = await sharp(dest).metadata();
  meta[key] = {
    width: finalMeta.width,
    height: finalMeta.height,
    source: url,
  };
  wrote += 1;
  console.log(`ok ${key} (${finalMeta.width}×${finalMeta.height})`);
}

const sorted = Object.fromEntries(Object.entries(meta).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(metaPath, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`wrote ${wrote} posters, ${failed} failed, meta entries ${Object.keys(sorted).length}`);
if (failed) process.exit(1);
