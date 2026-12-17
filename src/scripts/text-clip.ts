import { cssEase, cssMs } from '../lib/motion';

export const CLIP_HIDDEN = 'inset(-0.2em 100% -0.25em 0)';
export const CLIP_SHOWN = 'inset(-0.2em 0% -0.25em 0)';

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
