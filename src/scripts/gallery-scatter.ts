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

const SCATTER_IO = new WeakMap<HTMLElement, IntersectionObserver>();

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

export function paintScatterBoard(
  board: HTMLElement,
  tiles: ScatterTile[],
  seed: string,
  { animate = true }: { animate?: boolean } = {},
): { poses: ReturnType<typeof layoutScatter>; nodes: HTMLElement[] } {
  clearScatterBoard(board);
  const width = board.clientWidth;
  const height = board.clientHeight;
  if (!tiles.length || width <= 0 || height <= 0) return { poses: [], nodes: [] };

  const phone =
    typeof matchMedia === 'function' && matchMedia('(max-width: 759px)').matches;
  const holes = phone ? phoneChromeHoles({ width, height }) : [];
  const poses = layoutScatter(
    tiles.map((tile) => ({ width: tile.width, height: tile.height })),
    { width, height },
    { seed, holes },
  );

  const reduce = prefersReducedMotion() || !animate;
  const nodes: HTMLElement[] = [];
  const videos: HTMLVideoElement[] = [];

  // Outer tiles sit above the centre so capped overlaps read as a pile.
  const midX = width / 2;
  const midY = height / 2;
  const depth = poses
    .map((pose, index) => {
      const dx = pose.x + pose.w / 2 - midX;
      const dy = pose.y + pose.h / 2 - midY;
      return { index, dist: dx * dx + dy * dy };
    })
    .sort((a, b) => a.dist - b.dist);

  tiles.forEach((tile, index) => {
    const pose = poses[index];
    if (!pose) return;
    const el = document.createElement('div');
    el.className = 'arrow-scatter-tile';
    if (tile.outline) el.classList.add('is-outlined');
    el.style.width = `${pose.w}px`;
    el.style.height = `${pose.h}px`;
    el.style.left = `${pose.x}px`;
    el.style.top = `${pose.y}px`;
    el.style.transform = `rotate(${pose.rot}deg)`;
    const layer = depth.findIndex((entry) => entry.index === index);
    el.style.zIndex = String(layer >= 0 ? layer + 1 : index + 1);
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
      video.preload = 'none';
      video.dataset.src = tile.src;
      if (tile.poster) video.poster = tile.poster;
      video.setAttribute('aria-label', tile.alt || '');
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
