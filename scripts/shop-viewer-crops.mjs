// Composes the shop gallery images from the vase masters.
//
//   node scripts/shop-viewer-crops.mjs [dir]
//
// [dir] holds one master per product. A file named 660, 28, 120, or 490 is
// used, and so are the exports from the centred crop:
//   660  product photos (1) 1
//   120  product photos (2) 1
//   28   product photos (3) 1
//   490  product photos 1
// With no dir, the script uses src/content/products/<slug>/viewer/master.webp.
//
// Each product stores the centre of the top face in its YAML, as thousandths
// of the image (viewer.face.x, viewer.face.y). The frames put that point on
// one line. Desktop also puts the top edge of every image on one line. A phone
// puts the bottom of every image on one line. viewer.smaller lines the phone
// frame up on a point above the real centre, so the vase scales down and reads
// a bit smaller. The stored point stays the real centre.
//
// The lines are fractions of the frame, measured from the 29 Nov 2026 layout
// references. A 2x export lands on the same picture.
//
// Writes viewer/master.webp plus viewer/{desktop,mobile}/src.webp.

import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CONTENT = join(ROOT, 'src/content/products');

const FRAMES = {
  desktop: { width: 2880, height: 1800 }, // 16:10 at 2x
  mobile: { width: 1170, height: 2085 }, // 390x695 at 3x
};

// Desktop reference frame was 680×425. Image tops sat at 15.4px, top faces at 289.7px.
// Phone reference frame was 556×993. Vase bottoms sat at 787px. The Type 28 top
// face sat at 458px, and that is the shared line. `smaller` aligns a point 2%
// of the image height above the real centre, which shortens the vase a little.
const LINES = {
  desktop: { top: 15.38 / 425, face: 289.66 / 425 },
  mobile: { bottom: 787 / 993, face: 458.41 / 993 },
};
const SMALLER = 0.02;

const NAMES = {
  '660': ['660', 'product photos (1) 1'],
  '120': ['120', 'product photos (2) 1'],
  '28': ['28', 'product photos (3) 1'],
  '490': ['490', 'product photos 1'],
};

const source = process.argv[2];
const incoming = new Map();
if (source) {
  if (!existsSync(source)) {
    console.error(`No directory ${source}`);
    process.exit(1);
  }
  const wanted = new Map();
  for (const [slug, names] of Object.entries(NAMES)) {
    for (const name of names) wanted.set(name, slug);
  }
  for (const file of readdirSync(source)) {
    const ext = extname(file).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) continue;
    const slug = wanted.get(basename(file, ext));
    if (slug) incoming.set(slug, join(source, file));
  }
}

function faceOf(slug) {
  const yaml = parse(readFileSync(join(CONTENT, slug, 'index.yaml'), 'utf8'));
  const face = yaml?.viewer?.face ?? {};
  const x = Number(face.x);
  const y = Number(face.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error(`${slug} is missing viewer.face.x and viewer.face.y`);
  }
  return { x: x / 1000, y: y / 1000, smaller: yaml?.viewer?.smaller === true };
}

function layoutFor(kind, frame, image, face) {
  const faceX = face.x * image.width;
  const faceY = face.y * image.height;
  if (kind === 'desktop') {
    const top = LINES.desktop.top * frame.height;
    const line = LINES.desktop.face * frame.height;
    const scale = (line - top) / faceY;
    return { scale, left: frame.width / 2 - faceX * scale, top };
  }
  const bottom = LINES.mobile.bottom * frame.height;
  const line = LINES.mobile.face * frame.height;
  const anchorY = face.smaller ? faceY - SMALLER * image.height : faceY;
  const scale = (bottom - line) / (image.height - anchorY);
  const height = image.height * scale;
  return { scale, left: frame.width / 2 - faceX * scale, top: bottom - height };
}

async function frameImage(master, kind, face) {
  const frame = FRAMES[kind];
  const image = await sharp(master).metadata();
  const place = layoutFor(kind, frame, image, face);
  const width = Math.max(1, Math.round(image.width * place.scale));
  const height = Math.max(1, Math.round(image.height * place.scale));
  const left = Math.round(place.left);
  const top = Math.round(place.top);

  const srcLeft = Math.max(0, -left);
  const srcTop = Math.max(0, -top);
  const destLeft = Math.max(0, left);
  const destTop = Math.max(0, top);
  const cropW = Math.min(width - srcLeft, frame.width - destLeft);
  const cropH = Math.min(height - srcTop, frame.height - destTop);
  if (cropW < 1 || cropH < 1) throw new Error(`${kind} crop is empty`);

  const art = await sharp(master)
    .resize(width, height, { kernel: 'lanczos3' })
    .extract({ left: srcLeft, top: srcTop, width: cropW, height: cropH })
    .toBuffer();

  return sharp({
    create: { width: frame.width, height: frame.height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  })
    .composite([{ input: art, left: destLeft, top: destTop }])
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toBuffer()
    .then((buf) => ({ buf, width, height, left, top }));
}

let made = 0;
for (const slug of Object.keys(NAMES)) {
  const face = faceOf(slug);
  const dir = join(CONTENT, slug, 'viewer');
  const masterPath = join(dir, 'master.webp');
  mkdirSync(dir, { recursive: true });
  if (incoming.has(slug)) {
    await sharp(incoming.get(slug)).webp({ quality: 95, alphaQuality: 100, effort: 6 }).toFile(masterPath);
  }
  if (!existsSync(masterPath)) {
    console.error(`${slug}: no master. Pass a directory, or add viewer/master.webp.`);
    process.exit(1);
  }
  for (const kind of ['desktop', 'mobile']) {
    const out = join(dir, kind);
    mkdirSync(out, { recursive: true });
    const { buf, width, height, left, top } = await frameImage(masterPath, kind, face);
    await sharp(buf).toFile(join(out, 'src.webp'));
    const frame = FRAMES[kind];
    console.log(`${slug} ${kind} ${frame.width}x${frame.height}, art ${width}x${height} at ${left},${top}${face.smaller && kind === 'mobile' ? ' (smaller)' : ''}`);
    made += 1;
  }
}

if (!made) {
  console.error('No vases written.');
  process.exit(1);
}
