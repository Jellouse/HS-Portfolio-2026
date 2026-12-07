import { prefersReducedMotion } from '../lib/browser';
import { layoutScatter, phoneChromeHoles } from '../lib/gallery-scatter.mjs';
import type { ArrowPage, ArrowSlide } from '../lib/arrow-nav';
import { cssEase, cssMs } from '../lib/motion';

export type ScatterTile = {
  src: string;
  mobile: string;
  poster: string;
  alt: string;
  blur: string;
  kind: 'image' | 'video';
  width: number;
  height: number;
  alpha: boolean;
  outline: boolean;
};

export type ScatterPaintOptions = {
  animate?: boolean;
  /** Persist measured video size on the source slide (scatter has no poster). */
  onVideoSize?: (index: number, width: number, height: number) => void;
};

const SCATTER_IO = new WeakMap<HTMLElement, IntersectionObserver>();
const SCATTER_STOP = new WeakMap<HTMLElement, () => void>();
const SCATTER_FOCUS = new WeakMap<HTMLElement, { tile: HTMLElement; onClear?: (instant: boolean) => void }>();
const SCATTER_LAND = new WeakMap<HTMLElement, number>();

// One transform shape at rest and in focus, so the transition tweens each part.
const restTransform = (rot: number) => `translate(0px, 0px) rotate(${rot}deg) scale(1)`;

const ASPECT_SLACK = 0.02;

function aspectOf(width: number, height: number) {
  return width / Math.max(1, height);
}

function aspectDiffers(a: number, b: number) {
  return Math.abs(a - b) / Math.max(a, b, 0.001) > ASPECT_SLACK;
}

export function pageTiles(page: ArrowPage | undefined): ScatterTile[] {
  if (!page) return [];
  return page.items.map((item) => ({
    src: item.src,
    mobile: item.mobile || '',
    poster: item.poster,
    alt: item.alt,
    blur: item.blur,
    kind: item.kind,
    width: item.width,
    height: item.height,
    alpha: item.alpha,
    outline: item.outline === true,
  }));
}

function placeTiles(
  board: HTMLElement,
  nodes: HTMLElement[],
  poses: ReturnType<typeof layoutScatter>,
) {
  const width = board.clientWidth;
  const height = board.clientHeight;
  const midX = width / 2;
  const midY = height / 2;
  // Outer tiles sit above the centre so capped overlaps read as a pile.
  const depth = poses
    .map((pose, index) => {
      const dx = pose.x + pose.w / 2 - midX;
      const dy = pose.y + pose.h / 2 - midY;
      return { index, dist: dx * dx + dy * dy };
    })
    .sort((a, b) => a.dist - b.dist);

  nodes.forEach((el, index) => {
    const pose = poses[index];
    if (!pose) return;
    el.style.width = `${pose.w}px`;
    el.style.height = `${pose.h}px`;
    el.style.left = `${pose.x}px`;
    el.style.top = `${pose.y}px`;
    el.dataset.rot = String(pose.rot);
    const layer = depth.findIndex((entry) => entry.index === index);
    el.dataset.z = String(layer >= 0 ? layer + 1 : index + 1);
    if (el.classList.contains('is-focus')) return;
    el.style.transform = restTransform(pose.rot);
    el.style.zIndex = el.dataset.z;
  });
}

export function scatterFocused(board: HTMLElement | null) {
  return (board && SCATTER_FOCUS.get(board)?.tile) || null;
}

/** Lift one tile straight into `area` (viewport px) and dim the rest. */
export function focusScatterTile(
  board: HTMLElement,
  tile: HTMLElement,
  area: { left: number; top: number; width: number; height: number },
  onClear?: (instant: boolean) => void,
) {
  if (SCATTER_FOCUS.has(board)) return;
  const tiles = [...board.querySelectorAll<HTMLElement>('.arrow-scatter-tile')];
  // The intro keeps its last frame (fill both) and would pin opacity and transform.
  for (const el of tiles) el.getAnimations().forEach((anim) => anim.cancel());
  const host = board.getBoundingClientRect();
  const w = tile.offsetWidth;
  const h = tile.offsetHeight;
  if (!w || !h || area.width <= 0 || area.height <= 0) return;
  const scale = Math.min(area.width / w, area.height / h);
  const dx = Math.round(area.left - host.left + area.width / 2 - (tile.offsetLeft + w / 2));
  const dy = Math.round(area.top - host.top + area.height / 2 - (tile.offsetTop + h / 2));
  window.clearTimeout(SCATTER_LAND.get(board));
  board.classList.add('is-lifting', 'is-focus');
  tile.classList.add('is-focus');
  tile.style.zIndex = String(tiles.length + 1);
  tile.style.transform = `translate(${dx}px, ${dy}px) rotate(0deg) scale(${scale.toFixed(4)})`;
  SCATTER_FOCUS.set(board, { tile, onClear });
}

/** Send the focused tile back to its place in the scatter. */
export function blurScatterFocus(board: HTMLElement | null, instant = false) {
  const focus = board && SCATTER_FOCUS.get(board);
  if (!board || !focus) return;
  SCATTER_FOCUS.delete(board);
  const { tile } = focus;
  board.classList.remove('is-focus');
  tile.classList.remove('is-focus');
  tile.style.transform = restTransform(Number(tile.dataset.rot) || 0);
  // Stay above the others until it has landed.
  const settle = () => {
    board.classList.remove('is-lifting');
    tile.style.zIndex = tile.dataset.z || '';
  };
  window.clearTimeout(SCATTER_LAND.get(board));
  if (instant || prefersReducedMotion()) settle();
  else SCATTER_LAND.set(board, window.setTimeout(settle, cssMs('--dur-nav', 500)));
  focus.onClear?.(instant);
}

function boardLayout(tiles: ScatterTile[], board: HTMLElement, seed: string) {
  const width = board.clientWidth;
  const height = board.clientHeight;
  const phone =
    typeof matchMedia === 'function' && matchMedia('(max-width: 759px)').matches;
  const holes = phone ? phoneChromeHoles({ width, height }) : [];
  return layoutScatter(
    tiles.map((tile) => ({ width: tile.width, height: tile.height })),
    { width, height },
    { seed, holes },
  );
}

export function paintScatterBoard(
  board: HTMLElement,
  tiles: ScatterTile[],
  seed: string,
  { animate = true, onVideoSize }: ScatterPaintOptions = {},
): { poses: ReturnType<typeof layoutScatter>; nodes: HTMLElement[] } {
  clearScatterBoard(board);
  const width = board.clientWidth;
  const height = board.clientHeight;
  if (!tiles.length || width <= 0 || height <= 0) return { poses: [], nodes: [] };

  const phone =
    typeof matchMedia === 'function' && matchMedia('(max-width: 759px)').matches;
  let poses = boardLayout(tiles, board, seed);

  const reduce = prefersReducedMotion() || !animate;
  const nodes: HTMLElement[] = [];
  const videos: HTMLVideoElement[] = [];
  let relayoutTimer = 0;
  let closed = false;

  const stop = () => {
    closed = true;
    window.clearTimeout(relayoutTimer);
  };
  SCATTER_STOP.set(board, stop);

  const relayoutFromSizes = () => {
    if (closed || !board.isConnected) return;
    poses = boardLayout(tiles, board, seed);
    placeTiles(board, nodes, poses);
  };

  const noteVideoSize = (index: number, videoWidth: number, videoHeight: number) => {
    if (closed || !videoWidth || !videoHeight) return;
    const tile = tiles[index];
    if (!tile) return;
    const sameAspect = !aspectDiffers(
      aspectOf(tile.width, tile.height),
      aspectOf(videoWidth, videoHeight),
    );
    if (tile.width !== videoWidth || tile.height !== videoHeight) {
      tile.width = videoWidth;
      tile.height = videoHeight;
      onVideoSize?.(index, videoWidth, videoHeight);
    }
    if (sameAspect) return;
    window.clearTimeout(relayoutTimer);
    relayoutTimer = window.setTimeout(relayoutFromSizes, 40);
  };

  tiles.forEach((tile, index) => {
    const pose = poses[index];
    if (!pose) return;
    const el = document.createElement('div');
    el.className = 'arrow-scatter-tile';
    if (tile.outline) el.classList.add('is-outlined');
    if (tile.blur) el.style.setProperty('--gallery-lqip', `url('${tile.blur}')`);

    if (tile.kind === 'video') {
      // Poster paints immediately; the clip only loads when the tile is near.
      if (tile.poster) {
        const poster = document.createElement('img');
        poster.src = tile.poster;
        poster.alt = '';
        poster.decoding = 'async';
        poster.setAttribute('aria-hidden', 'true');
        poster.className = 'arrow-scatter-poster';
        el.append(poster);
      }
      const video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.dataset.src = tile.src;
      if (tile.poster) video.poster = tile.poster;
      video.setAttribute('aria-label', tile.alt || '');
      // No poster means the slide fell back to 16×10. Pull metadata early so
      // the tile can settle to the real frame before play starts.
      if (!tile.poster) {
        video.preload = 'metadata';
        video.src = tile.src;
      } else {
        video.preload = 'none';
      }
      const onMeta = () => noteVideoSize(index, video.videoWidth, video.videoHeight);
      if (video.readyState >= 1) onMeta();
      else video.addEventListener('loadedmetadata', onMeta);
      el.append(video);
      videos.push(video);
    } else {
      const img = document.createElement('img');
      img.src = phone && tile.mobile ? tile.mobile : tile.src;
      img.alt = tile.alt || '';
      img.decoding = 'async';
      img.loading = index < 4 ? 'eager' : 'lazy';
      if (index < 2) img.fetchPriority = 'high';
      if (tile.alpha) img.classList.add('is-alpha');
      el.append(img);
    }

    board.append(el);
    nodes.push(el);

    if (!reduce) {
      el.animate(
        [
          { opacity: 0, transform: `translate(0px, 8px) rotate(${pose.rot}deg)` },
          { opacity: 1, transform: `rotate(${pose.rot}deg)` },
        ],
        {
          duration: cssMs('--dur-media', 300),
          delay: Math.min(index * 30, 180),
          easing: cssEase('--ease-out'),
          fill: 'both',
        },
      );
    }
  });

  placeTiles(board, nodes, poses);

  if (videos.length) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = entry.target as HTMLVideoElement;
          const src = video.dataset.src;
          if (entry.isIntersecting) {
            if (src && !video.getAttribute('src')) {
              video.src = src;
              video.load();
            }
            video.play().catch(() => {});
          } else {
            video.pause();
          }
        }
      },
      { root: null, rootMargin: '80px', threshold: 0.01 },
    );
    videos.forEach((video) => io.observe(video));
    SCATTER_IO.set(board, io);
  }

  return { poses, nodes };
}

export function clearScatterBoard(board: HTMLElement | null) {
  if (!board) return;
  blurScatterFocus(board, true);
  window.clearTimeout(SCATTER_LAND.get(board));
  board.classList.remove('is-lifting');
  SCATTER_STOP.get(board)?.();
  SCATTER_STOP.delete(board);
  const io = SCATTER_IO.get(board);
  if (io) {
    io.disconnect();
    SCATTER_IO.delete(board);
  }
  board.querySelectorAll('video').forEach((video) => {
    video.pause();
    video.removeAttribute('src');
    video.load();
  });
  board.replaceChildren();
}

/** Flatten nearby page items for the warmer. */
export function warmItemsFromPages(pages: ArrowPage[], index: number): ArrowSlide[] {
  if (!pages.length) return [];
  const count = pages.length;
  const near = new Set<number>();
  const mark = (i: number) => near.add((i + count) % count);
  mark(index);
  if (count > 1) {
    mark(index + 1);
    mark(index - 1);
  }
  if (count > 3) {
    mark(index + 2);
    mark(index - 2);
  }
  const out: ArrowSlide[] = [];
  for (const at of near) {
    const page = pages[at];
    if (page) out.push(...page.items);
  }
  return out;
}
