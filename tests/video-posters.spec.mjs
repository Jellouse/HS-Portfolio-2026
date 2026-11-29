
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  autoPosterUrl,
  mediaPosterKey,
  posterDimensions,
  resolveVideoPoster,
} from '../src/lib/video-poster.mjs';

const MEDIA = 'https://humansize-media.schnettker-johann.workers.dev';
const sample = `${MEDIA}/projects/upc-renewables/upc-renewables-0-mvd429g3.mp4`;
const key = 'projects/upc-renewables/upc-renewables-0-mvd429g3.poster.webp';

assert.equal(mediaPosterKey(sample), key);
assert.equal(autoPosterUrl(sample), `/video-posters/${key}`);
assert.ok(existsSync(join('public/video-posters', key)), 'committed poster file');

const dims = posterDimensions(`/video-posters/${key}`);
assert.ok(dims && dims.width > 0 && dims.height > 0, 'meta dimensions');

assert.equal(
  resolveVideoPoster('/src/content/projects/demo/poster.jpg', sample),
  '/src/content/projects/demo/poster.jpg',
  'Keystatic poster wins',
);
assert.equal(resolveVideoPoster('', sample), `/video-posters/${key}`, 'auto when empty');
assert.equal(resolveVideoPoster(null, sample), `/video-posters/${key}`);

const meta = JSON.parse(readFileSync('src/lib/video-poster-meta.json', 'utf8'));
assert.ok(Object.keys(meta).length >= 40, 'meta covers the backfill');
for (const [posterKey, entry] of Object.entries(meta)) {
  assert.ok(existsSync(join('public/video-posters', posterKey)), posterKey);
  assert.equal(entry.source && mediaPosterKey(entry.source), posterKey);
}

console.log('video-posters: ok');
