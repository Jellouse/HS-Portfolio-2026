import { animateScroll, createScrollSpring } from './scroll-spring';

export function initShopStrip(root: HTMLElement) {
  const track = root.querySelector<HTMLElement>('[data-shop-track]');
  if (!track || track.dataset.bound) return null;
  track.dataset.bound = 'true';
  const cards = () => [...track.querySelectorAll<HTMLElement>('.shop-card')];
  const originals = () => cards().filter((card) => !card.dataset.clone);

  const seed = originals();
  if (!track.dataset.seeded && seed.length > 1) {
    track.dataset.seeded = 'true';
    seed.forEach((card, index) => {
      card.dataset.index = String(index);
    });
    const copy = (card: HTMLElement, end: string) => {
      const clone = card.cloneNode(true) as HTMLElement;
      clone.dataset.clone = end;
      clone.removeAttribute('data-vt-slot');
      clone.inert = true;
      clone.setAttribute('aria-hidden', 'true');
      return clone;
    };
    track.prepend(...seed.map((card) => copy(card, 'before')));
    track.append(...seed.map((card) => copy(card, 'after')));
  }

  const setWidth = () => {
    const set = originals();
    const first = set[0];
    if (!first || set.length < 2) return 0;
    const last = set[set.length - 1];
    const after = last.nextElementSibling as HTMLElement | null;
    if (!after) return 0;
    return after.offsetLeft - first.offsetLeft;
  };

  let drag: { id: number; x: number; left: number; moved: boolean } | null = null;
  let lockWrap = false;

  const centerLeft = (card: HTMLElement) => Math.round(card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2);

  const nearestTo = (scrollPos: number) => {
    const mid = scrollPos + track.clientWidth / 2;
    let best = cards()[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const card of cards()) {
      const dist = Math.abs(card.offsetLeft + card.offsetWidth / 2 - mid);
      if (dist < bestDist) {
        best = card;
        bestDist = dist;
      }
    }
    return best;
  };

  const nearest = () => nearestTo(track.scrollLeft);

  const mark = (card: HTMLElement | undefined) => {
    for (const item of cards()) {
      if (item === card) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
  };

  const claimVisible = () => {
    const mid = track.scrollLeft + track.clientWidth / 2;
    const all = cards();
    const heroes = all.filter((el) => el.classList.contains('is-hero'));
    if (!heroes.length) return;
    let hero = heroes[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const el of heroes) {
      const dist = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
      if (dist < bestDist) {
        hero = el;
        bestDist = dist;
      }
    }
    for (const el of all) el.removeAttribute('data-vt-slot');
    hero.setAttribute('data-vt-slot', 'hero');
    const l1 = hero.previousElementSibling as HTMLElement | null;
    if (l1?.classList.contains('shop-card')) {
      l1.setAttribute('data-vt-slot', 'l1');
      const l2 = l1.previousElementSibling as HTMLElement | null;
      if (l2?.classList.contains('shop-card')) l2.setAttribute('data-vt-slot', 'l2');
    }
    const r1 = hero.nextElementSibling as HTMLElement | null;
    if (r1?.classList.contains('shop-card')) {
      r1.setAttribute('data-vt-slot', 'r1');
      const r2 = r1.nextElementSibling as HTMLElement | null;
      if (r2?.classList.contains('shop-card')) r2.setAttribute('data-vt-slot', 'r2');
    }
  };

  const wrap = () => {
    if (lockWrap) return;
    const width = setWidth();
    const first = originals()[0];
    if (!width || !first) return;
    const start = centerLeft(first);
    let shift = 0;
    if (track.scrollLeft < start) shift = width;
    else if (track.scrollLeft >= start + width) shift = -width;
    if (!shift) return;
    track.scrollLeft += shift;
    if (drag) drag.left += shift;
    spring.shift(shift);
    claimVisible();
  };

  const spring = createScrollSpring({
    read: () => track.scrollLeft,
    write: (x) => {
      track.scrollLeft = x;
    },
    onStart: () => {
      track.style.scrollSnapType = 'none';
    },
    onSettle: () => {
      track.style.scrollSnapType = '';
      wrap();
      mark(nearest());
      claimVisible();
    },
    onStop: () => {
      if (!drag) track.style.scrollSnapType = '';
    },
  });

  const center = (card: HTMLElement | undefined, smooth: boolean) => {
    if (!card) return;
    mark(card);
    if (!smooth) {
      spring.stop();
      lockWrap = true;
      track.style.scrollSnapType = 'none';
      track.scrollLeft = centerLeft(card);
      track.style.scrollSnapType = '';
      lockWrap = false;
      wrap();
      return;
    }
    spring.hop(centerLeft(card));
  };

  const step = (dir: 1 | -1) => {
    const list = cards();
    if (list.length < 2) return false;
    // Keep the active target inside the middle set so holding Left or Right
    // loops seamlessly without ever running out of clones.
    const width = setWidth();
    const first = originals()[0];
    if (width && first) {
      const start = centerLeft(first);
      const ref = spring.target() ?? track.scrollLeft;
      let shift = 0;
      if (ref < start) shift = width;
      else if (ref >= start + width) shift = -width;
      if (shift) {
        track.scrollLeft += shift;
        spring.shift(shift);
      }
    }
    const ref = spring.target() ?? track.scrollLeft;
    const at = list.indexOf(nearestTo(ref));
    const next = list[at + dir];
    if (!next) return false;
    mark(next);
    spring.hop(centerLeft(next));
    return true;
  };

  const placeHero = () => {
    const target = track.querySelector<HTMLElement>('.shop-card.is-hero:not([data-clone])') || cards()[0];
    if (!target) return;
    spring.stop();
    lockWrap = true;
    const desired = centerLeft(target);
    if (Math.abs(track.scrollLeft - desired) > 1) {
      track.style.scrollSnapType = 'none';
      track.scrollLeft = desired;
      track.style.scrollSnapType = '';
    }
    mark(target);
    claimVisible();
    lockWrap = false;
  };
  placeHero();

  let startLeft = track.scrollLeft;
  let pressedCard: HTMLElement | null = null;

  let exitScroll: { cancel: () => void; finished: Promise<void> } | null = null;

  const stopMotion = () => {
    spring.stop();
    exitScroll?.cancel();
    exitScroll = null;
  };

  track.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    stopMotion();
    startLeft = track.scrollLeft;
    pressedCard = (event.target as Element | null)?.closest<HTMLElement>('.shop-card') ?? null;
    if (event.pointerType === 'touch') return;
    drag = { id: event.pointerId, x: event.clientX, left: track.scrollLeft, moved: false };
    track.style.scrollSnapType = 'none';
    try {
      track.setPointerCapture(event.pointerId);
    } catch {
      /* the track still follows the pointer */
    }
  });

  track.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 4) drag.moved = true;
    track.scrollLeft = drag.left - dx;
  });

  const endDrag = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    track.style.scrollSnapType = '';
    if (moved) center(nearest(), true);
  };

  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('touchstart', stopMotion, { passive: true });

  track.addEventListener('click', (event) => {
    const card = pressedCard || (event.target as Element | null)?.closest<HTMLElement>('.shop-card');
    pressedCard = null;
    if (drag?.moved || Math.abs(track.scrollLeft - startLeft) > 4) return;
    if (!card || card === nearest()) return;
    center(card, true);
  });

  let wheelTimer = 0;
  track.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.metaKey) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      event.preventDefault();
      stopMotion();
      track.style.scrollSnapType = 'none';
      track.scrollLeft += delta;
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        track.style.scrollSnapType = '';
        center(nearest(), true);
      }, 80);
    },
    { passive: false },
  );

  let current = nearest();
  track.addEventListener(
    'scroll',
    () => {
      wrap();
      const next = nearest();
      if (next === current) return;
      current = next;
      mark(next);
    },
    { passive: true },
  );

  window.addEventListener('resize', () => placeHero());

  const nearestHero = () => {
    const mid = track.scrollLeft + track.clientWidth / 2;
    const heroes = cards().filter((el) => el.classList.contains('is-hero'));
    if (!heroes.length) return cards()[0];
    let best = heroes[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const el of heroes) {
      const dist = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
      if (dist < bestDist) {
        best = el;
        bestDist = dist;
      }
    }
    return best;
  };

  const centerHero = (): void | Promise<void> => {
    window.clearTimeout(wheelTimer);
    stopMotion();
    const hero = nearestHero();
    if (!hero) return;
    const targetLeft = centerLeft(hero);
    if (Math.abs(track.scrollLeft - targetLeft) <= 2) {
      claimVisible();
      return;
    }
    mark(hero);
    lockWrap = true;
    exitScroll = animateScroll({
      read: () => track.scrollLeft,
      write: (x) => {
        track.scrollLeft = x;
      },
      to: targetLeft,
      onStart: () => {
        track.style.scrollSnapType = 'none';
      },
      onSettle: () => {
        exitScroll = null;
        track.style.scrollSnapType = '';
        lockWrap = false;
        wrap();
        mark(nearest());
        claimVisible();
      },
    });
    return exitScroll.finished.then(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        }),
    );
  };

  return {
    left: () => step(-1),
    right: () => step(1),
    centerHero,
  };
}
