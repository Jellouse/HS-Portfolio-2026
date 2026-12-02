import { prefersReducedMotion } from '../lib/browser';
import { layoutScatter, phoneChromeHoles } from '../lib/gallery-scatter.mjs';
import type { ArrowPage, ArrowSlide } from '../lib/arrow-nav';
import { cssEase, cssMs } from '../lib/motion';

export type ScatterTile = {
  src: string;
  poster: string;
  alt: string;
  blur: string;
  kind: 'image' | 'video';
  width: number;
  height: number;
  alpha: boolean;
  outline: boolean;
};

export function pageTiles(page: ArrowPage | undefined): ScatterTile[] {
  if (!page) return [];
  return page.items.map((item) => ({
    src: item.src,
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
  const width = board.clientWidth;
  const height = board.clientHeight;
  board.replaceChildren();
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
    if (tile.blur) el.style.setProperty('--gallery-lqip', `url('${tile.blur}')`);

    if (tile.kind === 'video') {
      const video = document.createElement('video');
      video.src = tile.src;
      if (tile.poster) video.poster = tile.poster;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'metadata';
      video.setAttribute('aria-label', tile.alt || '');
      el.append(video);
      video.play().catch(() => {});
    } else {
      const img = document.createElement('img');
      img.src = tile.src;
      img.alt = tile.alt || '';
      img.decoding = 'async';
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

  return { poses, nodes };
}

export function clearScatterBoard(board: HTMLElement | null) {
  if (!board) return;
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
