
import meta from './video-poster-meta.json' with { type: 'json' };

const VIDEO_EXT = /\.(mp4|webm|mov)$/i;
const MEDIA_HOST = 'https://humansize-media.schnettker-johann.workers.dev/';
const MEDIA_HOSTS = [MEDIA_HOST, 'http://humansize-media.schnettker-johann.workers.dev/'];

/** @param {string} value */
export function isRemoteVideoUrl(value) {
  if (typeof value !== 'string') return false;
  const src = value.trim();
  return MEDIA_HOSTS.some((host) => src.startsWith(host)) && VIDEO_EXT.test(src.split(/[?#]/)[0]);
}

/**
 * R2 object key for the auto poster next to a media video, e.g.
 * `projects/foo/bar.mp4` → `projects/foo/bar.poster.webp`
 * @param {string} videoUrl
 */
export function mediaPosterKey(videoUrl) {
  if (typeof videoUrl !== 'string') return '';
  const src = videoUrl.trim();
  const host = MEDIA_HOSTS.find((h) => src.startsWith(h));
  if (!host) return '';
  const path = src.slice(host.length).split(/[?#]/)[0];
  if (!VIDEO_EXT.test(path)) return '';
  return path.replace(VIDEO_EXT, '.poster.webp');
}

/** Same-origin path for a committed poster under public/video-posters. */
export function localPosterPath(key) {
  return key ? `/video-posters/${key}` : '';
}

/** Public R2 URL for the auto poster sibling. */
export function remotePosterUrl(key) {
  return key ? `${MEDIA_HOST}${key}` : '';
}

/**
 * Auto first-frame poster for a media video.
 * Committed posters (listed in video-poster-meta.json) are served from
 * `/video-posters/...`. New uploads write the sibling on R2 and use that URL.
 * @param {string} videoUrl
 */
export function autoPosterUrl(videoUrl) {
  const key = mediaPosterKey(videoUrl);
  if (!key) return '';
  if (meta[key]) return localPosterPath(key);
  return remotePosterUrl(key);
}

/**
 * Explicit Keystatic / process still wins. Otherwise the auto first-frame poster.
 * @param {string | null | undefined} explicit
 * @param {string | null | undefined} videoUrl
 */
export function resolveVideoPoster(explicit, videoUrl) {
  const still = typeof explicit === 'string' ? explicit.trim() : '';
  if (still && !VIDEO_EXT.test(still.split(/[?#]/)[0])) return still;
  return autoPosterUrl(videoUrl || '') || '';
}

/**
 * @param {string} posterUrl local `/video-posters/...` or a media URL
 * @returns {{ width: number, height: number } | null}
 */
export function posterDimensions(posterUrl) {
  if (typeof posterUrl !== 'string' || !posterUrl.trim()) return null;
  const src = posterUrl.trim();
  let key = '';
  if (src.startsWith('/video-posters/')) key = src.slice('/video-posters/'.length);
  else if (MEDIA_HOSTS.some((h) => src.startsWith(h))) {
    key = src.replace(/^https?:\/\/[^/]+\//, '').split(/[?#]/)[0];
  }
  const entry = key ? meta[key] : null;
  if (!entry || !entry.width || !entry.height) return null;
  return { width: entry.width, height: entry.height };
}

/** True when the poster is already a public URL (not a Keystatic content path). */
export function isPosterUrl(value) {
  if (typeof value !== 'string') return false;
  const src = value.trim();
  return src.startsWith('/video-posters/') || MEDIA_HOSTS.some((h) => src.startsWith(h));
}
