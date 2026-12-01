import { cssEase } from '../lib/motion';

export function visibleRect() {
  const vv = window.visualViewport;
  if (document.documentElement.hasAttribute('data-app-inset') && vv) {
    return {
      left: Math.round(vv.offsetLeft),
      top: Math.round(vv.offsetTop),
      width: Math.round(vv.width),
      height: Math.round(vv.height),
      right: Math.round(vv.offsetLeft + vv.width),
      bottom: Math.round(vv.offsetTop + vv.height),
    };
  }
  return {
    left: 0,
    top: 0,
    width: window.innerWidth,
    height: window.innerHeight,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
}

export function packDots(dots: HTMLElement[]) {
  const active = Math.max(0, dots.findIndex((dot) => dot.classList.contains('is-on')));
  const furthest = Math.max(active, dots.length - 1 - active) - 0.5;
  dots.forEach((dot, i) => {
    if (i === 0) return;
    const dist = furthest <= 0 ? 0 : Math.min(1, (Math.abs(i - 0.5 - active) - 0.5) / furthest);
    const gap = Math.round(8 * (1 - dist) ** 2);
    dot.style.marginLeft = `${gap}px`;
  });
}

export function clearPin(el: HTMLElement) {
  el.style.position = '';
  el.style.left = '';
  el.style.top = '';
  el.style.right = '';
  el.style.bottom = '';
  el.style.margin = '';
  el.style.width = '';
  el.style.height = '';
  el.style.transform = '';
  el.style.opacity = '';
}

export function pinAt(el: HTMLElement, rect: DOMRect) {
  const parent = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? { left: 0, top: 0 };
  el.style.position = 'absolute';
  el.style.left = `${Math.round(rect.left - parent.left)}px`;
  el.style.top = `${Math.round(rect.top - parent.top)}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  el.style.margin = '0';
  el.style.width = `${Math.round(rect.width)}px`;
  el.style.height = `${Math.round(rect.height)}px`;
  el.style.transform = 'none';
}

export function splitLines(el: HTMLElement) {
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!text || el.querySelector('button, a')) return [el];
  const words = text.split(' ');
  const probe = document.createElement('span');
  el.replaceChildren(probe);
  const holders = words.map((word) => {
    const span = document.createElement('span');
    span.textContent = word;
    return span;
  });
  holders.forEach((span, index) => {
    if (index) probe.append(document.createTextNode(' '));
    probe.append(span);
  });
  const groups: HTMLElement[][] = [];
  let top = -1;
  holders.forEach((span) => {
    const next = span.offsetTop;
    if (!groups.length || Math.abs(next - top) > 2) {
      groups.push([span]);
      top = next;
    } else groups[groups.length - 1].push(span);
  });
  el.replaceChildren();
  return groups.map((group) => {
    const line = document.createElement('span');
    line.className = 'arrow-line';
    line.textContent = group.map((span) => span.textContent).join(' ');
    el.append(line);
    return line;
  });
}

export function fadeLines(root: ParentNode, duration: number) {
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-nav-line], [data-nav-caption]')].filter(
    (el) =>
      !el.closest('[hidden]') &&
      !el.closest('[data-nav-peek]') &&
      (el.hasAttribute('data-nav-caption') || !el.closest('[data-nav-caption]')) &&
      (el.textContent ?? '').trim(),
  );
  const lineDelay = 80;
  const ease = cssEase('--ease-nav');
  let index = 0;
  blocks.forEach((block) => {
    const project = block.querySelector<HTMLElement>('[data-nav-project]');
    const buy = block.querySelector<HTMLElement>('[data-nav-buy]');
    const lines = block.hasAttribute('data-nav-caption')
      ? [
          ...[...block.querySelectorAll<HTMLElement>('[data-nav-line]')].filter((line) => !line.hidden).flatMap((line) => splitLines(line)),
          ...(project && !project.hidden ? [project] : []),
          ...(buy && !buy.hidden ? [buy] : []),
        ]
      : !block.querySelector('button')
        ? splitLines(block)
        : [block];
    lines.forEach((line) => {
      const anim = line.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration,
        delay: index * lineDelay,
        easing: ease,
        fill: 'both',
      });
      index += 1;
      anim.finished.finally(() => anim.cancel()).catch(() => {});
    });
  });
}

export function ghostBox(nav: HTMLElement, el: HTMLElement, duration: number) {
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.querySelectorAll('[data-nav-flight]').forEach((node) => node.remove());
  if (!(ghost.textContent ?? '').trim()) return;
  const shape = getComputedStyle(el);
  const navStyle = getComputedStyle(nav);
  const lineStyles = [...el.querySelectorAll<HTMLElement>('.arrow-line')].map((line) => getComputedStyle(line));
  const bodyStyles = [...el.querySelectorAll<HTMLElement>('.arrow-body')].map((body) => getComputedStyle(body));
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('arrow-copy-ghost');
  for (const prop of ['--arrow-control', '--arrow-fill', '--arrow-pill-h', '--arrow-face']) {
    const val = navStyle.getPropertyValue(prop).trim();
    if (val) ghost.style.setProperty(prop, val);
  }
  const rect = el.getBoundingClientRect();
  const peekList = el.classList.contains('arrow-peek-list');
  // Peek titles must keep their full width while the ghost fades, or nowrap
  // text clips against the measured box mid-travel.
  const width = peekList ? Math.max(rect.width, el.scrollWidth) : rect.width;
  ghost.style.left = `${Math.round(rect.left)}px`;
  ghost.style.top = `${Math.round(rect.top)}px`;
  ghost.style.width = `${Math.round(width)}px`;
  ghost.style.bottom = 'auto';
  ghost.style.transform = 'none';
  if (peekList) {
    ghost.style.right = 'auto';
    ghost.style.maxWidth = 'none';
    ghost.style.overflow = 'visible';
    // Right lists are anchored on the right; a wider full-text box must grow left.
    if (el.classList.contains('is-right')) {
      ghost.style.left = `${Math.round(rect.right - width)}px`;
    }
  }
  ghost.style.fontSize = shape.fontSize;
  ghost.style.lineHeight = shape.lineHeight;
  ghost.style.letterSpacing = shape.letterSpacing;
  ghost.style.textAlign = shape.textAlign;
  ghost.style.alignItems = shape.alignItems;
  ghost.style.color = shape.color;
  ghost.querySelectorAll<HTMLElement>('.arrow-line').forEach((line, index) => {
    const from = lineStyles[index];
    if (!from) return;
    line.style.textAlign = from.textAlign;
    line.style.color = from.color;
  });
  ghost.querySelectorAll<HTMLElement>('.arrow-body').forEach((body, index) => {
    const from = bodyStyles[index];
    if (!from) return;
    body.style.marginTop = from.marginTop;
    body.style.marginBottom = from.marginBottom;
  });
  document.body.append(ghost);
  ghost
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: cssEase('--ease-out'), fill: 'forwards' })
    .finished.finally(() => ghost.remove());
}

export function clearGalleryMask(gallery: HTMLElement) {
  gallery.style.transition = 'none';
  gallery.style.opacity = '';
  gallery.style.clipPath = '';
  gallery.getBoundingClientRect();
  gallery.style.transition = '';
}

export function wheelPixels(event: WheelEvent) {
  let dx = event.deltaX;
  let dy = event.deltaY;
  if (event.deltaMode === 1) {
    dx *= 16;
    dy *= 16;
  } else if (event.deltaMode === 2) {
    dx *= window.innerWidth;
    dy *= window.innerHeight;
  }
  return Math.abs(dy) >= Math.abs(dx) ? dy : dx;
}
