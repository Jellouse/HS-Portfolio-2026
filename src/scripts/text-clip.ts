import { cssEase, cssMs } from '../lib/motion';

export const CLIP_HIDDEN = 'inset(-0.2em 100% -0.25em 0)';
export const CLIP_SHOWN = 'inset(-0.2em 0% -0.25em 0)';

export type ClipBox = {
  left: number;
  rightHide: number;
  rightShow: number;
  lines: number;
  from: string;
  to: string;
  ms: number;
};

function lineCount(rects: DOMRect[]) {
  const tops = rects.map((rect) => rect.top).sort((a, b) => a - b);
  let lines = 0;
  let last = -Infinity;
  for (const top of tops) {
    if (Math.abs(top - last) > 2) {
      lines += 1;
      last = top;
    }
  }
  return Math.max(1, lines);
}

export function measureClip(el: HTMLElement): ClipBox {
  const host = el.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((rect) => rect.width > 0.5 && rect.height > 0.5);
  const lines = lineCount(rects);
  const ms = lines > 1 ? clipMs('--dur-clip-fold', 750) : clipMs('--dur-clip-head', 500);
  if (!host.width || !rects.length) {
    return { left: 0, rightHide: Math.round(host.width), rightShow: 0, lines, from: CLIP_HIDDEN, to: CLIP_SHOWN, ms };
  }
  let left = Infinity;
  let right = -Infinity;
  for (const rect of rects) {
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
  }
  const insetLeft = Math.max(0, Math.round(left - host.left) - 1);
  const rightShow = Math.max(0, Math.round(host.right - right) - 1);
  const rightHide = Math.max(rightShow + 1, Math.round(host.right - left) + 1);
  const from = `inset(-0.2em ${rightHide}px -0.25em ${insetLeft}px)`;
  const to = `inset(-0.2em ${rightShow}px -0.25em ${insetLeft}px)`;
  return { left: insetLeft, rightHide, rightShow, lines, from, to, ms };
}

export function writeClipBounds(el: HTMLElement) {
  const box = measureClip(el);
  el.style.transition = 'none';
  el.style.setProperty('--clip-left', `${box.left}px`);
  el.style.setProperty('--clip-right-hide', `${box.rightHide}px`);
  el.style.setProperty('--clip-right-show', `${box.rightShow}px`);
  if (box.lines > 1) el.setAttribute('data-clip-long', '');
  else el.removeAttribute('data-clip-long');
  el.dataset.clipMs = String(box.ms);
  void el.offsetWidth;
  el.style.transition = '';
  return box;
}

export function wipeMeasured(el: HTMLElement, delay = 0) {
  const box = measureClip(el);
  el.style.clipPath = box.from;
  el.classList.add('is-revealed');
  return wipeClip(el, {
    duration: box.ms,
    easing: clipEase('--ease-clip-head'),
    delay,
    from: box.from,
    to: box.to,
    clear: true,
  });
}

const running = new WeakMap<HTMLElement, Animation>();

export function clipMs(token: string, fallback: number) {
  return cssMs(token, fallback);
}

export function clipEase(token: string) {
  return cssEase(token);
}

function unwrapMask(el: HTMLElement) {
  const mask = el.classList.contains('clip-mask') ? el : el.querySelector<HTMLElement>(':scope > .clip-mask');
  const host = mask?.parentElement;
  if (!mask || !host) return el;
  mask.replaceWith(...mask.childNodes);
  return host;
}

export function clearClip(el: HTMLElement) {
  running.get(el)?.cancel();
  running.delete(el);
  const host = unwrapMask(el);
  host.style.transition = 'none';
  host.classList.add('is-revealed', 'is-motion-ready');
  host.classList.remove('is-clip-play', 'reveal-pending');
  host.removeAttribute('data-clip-arm');
  host.removeAttribute('data-clip-fold');
  host.removeAttribute('data-clip-long');
  host.style.removeProperty('--clip-delay');
  host.style.clipPath = '';
  requestAnimationFrame(() => {
    if (host.style.transition === 'none') host.style.transition = '';
  });
}

export function revealInstant(el: HTMLElement) {
  clearClip(el);
}

function track(el: HTMLElement, anim: Animation, clear: boolean) {
  running.set(el, anim);
  const finish = () => {
    if (running.get(el) !== anim) return;
    running.delete(el);
    if (clear) clearClip(el);
    else {
      anim.cancel();
      el.style.clipPath = CLIP_HIDDEN;
    }
  };
  anim.finished.then(finish).catch(() => {});
  return anim;
}

export function whenClipEnds(el: HTMLElement, ms: number) {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      el.removeEventListener('transitionend', onEnd);
      clearClip(el);
      resolve();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== el || event.propertyName !== 'clip-path') return;
      finish();
    };
    el.addEventListener('transitionend', onEnd);
    window.setTimeout(finish, ms + 1000);
  });
}

export function wipeClip(
  el: HTMLElement,
  {
    duration,
    easing,
    delay = 0,
    from = CLIP_HIDDEN,
    to = CLIP_SHOWN,
    clear = true,
  }: {
    duration: number;
    easing: string;
    delay?: number;
    from?: string;
    to?: string;
    clear?: boolean;
  },
) {
  running.get(el)?.cancel();
  el.classList.add('is-revealed', 'is-motion-ready');
  el.style.clipPath = from;
  const anim = el.animate([{ clipPath: from }, { clipPath: to }], {
    duration,
    delay,
    easing,
    fill: 'both',
  });
  return track(el, anim, clear);
}
