import { NEAR, STOP_SELECTOR, stopBoxes, stopPositions, tailRoom } from '../lib/project-stops.mjs';
import { createScrollSpring } from './scroll-spring';

interface Section {
  start: number;
  height: number;
  rows: { start: number; height: number }[];
}

const desktop = matchMedia('(min-width: 760px)');

function sections(root: HTMLElement) {
  const found: Section[] = [];
  for (const el of root.children) {
    if (!(el instanceof HTMLElement) || !el.matches(STOP_SELECTOR)) continue;
    const style = getComputedStyle(el);
    const top = Number.parseFloat(style.paddingTop) || 0;
    const bottom = Number.parseFloat(style.paddingBottom) || 0;
    found.push({
      start: el.getBoundingClientRect().top + scrollY + top,
      height: el.offsetHeight - top - bottom,
      rows: el.matches('.process') ? processRows(el, el.getBoundingClientRect().top + scrollY + top) : [],
    });
  }
  return found;
}

function processRows(section: HTMLElement, sectionTop: number) {
  const grid = section.querySelector<HTMLElement>('.process-grid');
  if (!grid) return [];
  const rows: { start: number; height: number }[] = [];
  let row: { start: number; height: number } | null = null;
  for (const frame of grid.children) {
    if (!(frame instanceof HTMLElement)) continue;
    const shift = new DOMMatrix(getComputedStyle(frame).transform).m42 || 0;
    const layout = Math.round(frame.getBoundingClientRect().top + scrollY - shift - sectionTop);
    if (row && Math.abs(layout - row.start) <= 4) row.height = Math.max(row.height, frame.offsetHeight);
    else {
      row = { start: layout, height: frame.offsetHeight };
      rows.push(row);
    }
  }
  return rows;
}

function stops(root: HTMLElement) {
  const vh = innerHeight;
  const max = Math.max(0, Math.round(document.documentElement.scrollHeight - vh));
  return stopPositions(stopBoxes(sections(root)), vh, max);
}

function indexAt(list: number[], y: number) {
  let found = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] > y + NEAR) break;
    found = i;
  }
  return found;
}

function tail(root: HTMLElement) {
  return tailRoom(stopBoxes(sections(root)), document.documentElement.scrollHeight, innerHeight);
}

export function projectSections(root: HTMLElement) {
  const spring = createScrollSpring({
    read: () => scrollY,
    write: (y) => scrollTo(0, y),
  });

  /** Room at the end depends on the media heights, so it is measured again
      whenever a step is taken, and once the images have settled. */
  const paint = () => {
    if (!desktop.matches) {
      root.style.removeProperty('--project-tail');
      return;
    }
    root.style.setProperty('--project-tail', '0px');
    root.style.setProperty('--project-tail', `${tail(root)}px`);
  };

  /**
   * `true` means this key was handled and the browser must leave it alone.
   * Down at the last stop still counts: letting it through let the browser
   * scroll its own nudge, which pushed the page past the stop it was on.
   */
  const step = (dir: 1 | -1) => {
    if (!desktop.matches) return false;
    const list = stops(root);
    // A step still in flight is where the next press starts from, so presses
    // in quick succession queue sections instead of cancelling each other.
    const from = indexAt(list, spring.target() ?? scrollY);
    if (dir < 0) {
      // At the top there is nowhere to step, so Back keeps Up.
      if (from <= 0) return false;
      spring.hop(list[from - 1]);
      return true;
    }
    if (from < list.length - 1) spring.hop(list[from + 1]);
    return true;
  };

  paint();
  addEventListener('resize', paint);
  addEventListener('load', paint);
  desktop.addEventListener?.('change', paint);
  // The page grows as media arrives: images as they decode, and a video frame
  // as it takes its poster the first time it comes near. Every one of those
  // moves the end, and the room under the last stop has to follow, or every
  // stop below the growth lands off by the difference.
  if ('ResizeObserver' in window) {
    let queued = 0;
    new ResizeObserver(() => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        paint();
      });
    }).observe(root);
  }
  document.fonts?.ready.then(paint).catch(() => {});
  // Images grow the page as they decode, so the end moves. Settle it after
  // every image has landed, and once more when the intro has finished.
  const media = [...root.querySelectorAll('img')];
  Promise.all(
    media.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          }),
    ),
  ).then(paint);

  // A scroll at a place we did not write means the visitor took over: the
  // scrollbar, a trackpad flick, a find-in-page jump. Hand the page back.
  addEventListener(
    'scroll',
    () => {
      const expect = spring.expect();
      if (expect === null) return;
      if (Math.abs(scrollY - expect) > NEAR) spring.stop();
    },
    { passive: true },
  );
  addEventListener('wheel', spring.stop, { passive: true });
  addEventListener('touchstart', spring.stop, { passive: true });

  return {
    up: () => desktop.matches && step(-1),
    down: () => desktop.matches && step(1),
  };
}
