import { prefersReducedMotion } from '../lib/browser';
import { paintScrollWords } from './text-blur-scroll';
import { CLIP_SHOWN, clipEase, clipMs, clearClip, measureClip, revealInstant, wipeClip, wipeMeasured, writeClipBounds } from './text-clip';

const SELECTOR = [
  'main :is(p, h1, h2, h3, h4, li, blockquote, figcaption, summary, .caption, .project-summary)',
  '.site-footer :is(p, li)',
].join(', ');

const SKIP = [
  '.sr-only',
  '.site-header',
  '.contact-menu',
  '[data-contact]',
  '[role="dialog"]',
  '.hero-dials',
  '[data-no-letter]',
  '[data-letter-intro]',
  '.site-socials',
].join(', ');

function skipped(el: HTMLElement) {
  return !!el.closest(SKIP);
}

function locked(el: HTMLElement) {
  if (el.matches('.project-hero .project-summary p')) return false;
  return !!el.closest('[data-no-reveal]');
}

type Host = HTMLElement;

const SCROLL_MARGIN = '0px 0px -8% 0px';

let observer: IntersectionObserver | null = null;
let booted = false;

function showNow(el: Host) {
  observer?.unobserve(el);
  revealInstant(el);
}

function maskFor(host: Host) {
  const existing = host.querySelector<HTMLElement>(':scope > .clip-mask');
  if (existing) return existing;
  const mask = document.createElement('span');
  mask.className = 'clip-mask';
  mask.setAttribute('data-clip-arm', '');
  while (host.firstChild) mask.appendChild(host.firstChild);
  host.appendChild(mask);
  return mask;
}

function armScroll(el: Host) {
  el.classList.add('is-motion-ready', 'is-revealed');
  const mask = maskFor(el);
  mask.setAttribute('data-clip-arm', '');
  writeClipBounds(mask);
}

function playScroll(el: Host) {
  const mask = el.querySelector<HTMLElement>(':scope > .clip-mask');
  if (!mask || mask.classList.contains('is-clip-play')) return;
  observer?.unobserve(el);
  requestAnimationFrame(() => {
    if (!mask.isConnected) return;
    mask.classList.add('is-clip-play');
    const ms = Number(mask.dataset.clipMs) || clipMs('--dur-clip-fold', 750);
    const finish = () => {
      if (!mask.isConnected) return;
      clearClip(mask);
    };
    window.setTimeout(finish, ms + 1000);
    mask.addEventListener(
      'transitionend',
      (event) => {
        if (event.target !== mask || event.propertyName !== 'clip-path') return;
        finish();
      },
      { once: true },
    );
  });
}

function place(el: Host) {
  if (el.classList.contains('reveal-manual')) return;
  if (el.classList.contains('is-revealed') && !el.hasAttribute('data-clip-arm')) return;
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  if (rect.bottom <= 0 || (rect.top < vh * 0.92 && rect.bottom > 0)) {
    showNow(el);
    return;
  }
  armScroll(el);
  observer?.observe(el);
}

function hosts() {
  const all = [...document.querySelectorAll<Host>(SELECTOR)].filter((el) => !skipped(el) && !locked(el));
  return all.filter((el) => !all.some((other) => other !== el && other.contains(el)));
}

export function prepareReveal(host: Host, manual = false) {
  if (manual) host.classList.add('reveal-manual');
  host.classList.remove('reveal-in', 'reveal-out', 'reveal-now', 'is-revealed', 'is-clip-play');
  host.classList.add('reveal-pending');
  host.style.clipPath = measureClip(host).from;
}

export function playIn(host: Host, instant = false) {
  host.classList.remove('reveal-out');
  host.classList.add('reveal-in', 'reveal-manual');
  if (instant || prefersReducedMotion()) {
    host.classList.add('reveal-now');
    host.classList.remove('reveal-pending');
    clearClip(host);
    return;
  }
  host.classList.add('reveal-pending');
  requestAnimationFrame(() => {
    host.classList.remove('reveal-pending');
    wipeMeasured(host);
  });
}

export function playOut(host: Host) {
  host.classList.remove('reveal-now', 'is-revealed', 'is-clip-play');
  host.classList.add('reveal-manual', 'reveal-out', 'reveal-pending');
  const box = measureClip(host);
  if (prefersReducedMotion()) {
    host.style.clipPath = box.from;
    return;
  }
  const from = getComputedStyle(host).clipPath;
  wipeClip(host, {
    duration: clipMs('--dur-clip-out', 320),
    easing: clipEase('--ease-clip-out'),
    from: !from || from === 'none' ? box.to : from,
    to: box.from,
    clear: false,
  });
}

export const revealDuration = (host: HTMLElement) => Number(host.dataset.clipMs) || clipMs('--dur-clip-fold', 750);

function armManualReveal(list: Host[]) {
  if (!observer) return;
  list.forEach((el) => {
    if (!el.classList.contains('reveal-manual')) return;
    if (el.classList.contains('reveal-in')) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    prepareReveal(el, true);
    observer?.observe(el);
  });
}

export function adoptReveal(host: Host) {
  if (locked(host)) return;
  showNow(host);
}

export function initTextReveal() {
  if (prefersReducedMotion()) return;

  const boot = () => {
    const list = hosts();
    if (!booted) {
      booted = true;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as Host;
            if (el.classList.contains('reveal-manual')) {
              observer?.unobserve(el);
              const instant = entry.boundingClientRect.top < window.innerHeight * 0.5;
              playIn(el, instant || entry.boundingClientRect.bottom <= 0);
              continue;
            }
            if (!el.querySelector(':scope > .clip-mask')) {
              observer?.unobserve(el);
              continue;
            }
            if (entry.boundingClientRect.bottom <= 0) showNow(el);
            else playScroll(el);
          }
        },
        { rootMargin: SCROLL_MARGIN, threshold: 0.05 },
      );
      const settle = () => {
        list.forEach((el) => {
          if (locked(el) || skipped(el)) return;
          if (el.classList.contains('reveal-manual') && !el.classList.contains('reveal-in')) {
            const rect = el.getBoundingClientRect();
            if (rect.top < window.innerHeight * 0.95 && rect.bottom > 0) playIn(el, true);
          }
        });
        paintScrollWords();
      };
      window.addEventListener('load', () => {
        document.fonts?.ready.then(settle).catch(settle);
      });
      window.addEventListener('pageshow', (event) => {
        if (!event.persisted) return;
        list.forEach((el) => {
          if (!el.querySelector(':scope > .clip-mask')) return;
          const rect = el.getBoundingClientRect();
          if (rect.bottom <= 0 || (rect.top < window.innerHeight && rect.bottom > 0)) showNow(el);
        });
      });
      let width = window.innerWidth;
      let timer = 0;
      window.addEventListener('resize', () => {
        if (window.innerWidth === width) return;
        width = window.innerWidth;
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          list.forEach((el) => {
            if (!el.querySelector(':scope > .clip-mask')) return;
            if (el.getBoundingClientRect().bottom <= 0) showNow(el);
          });
        }, 150);
      });
    }
    list.forEach(place);
    armManualReveal(list);
    paintScrollWords();
  };

  if (document.documentElement.hasAttribute('data-letter-intro-prepared')) boot();
  else document.addEventListener('letter-intro-prepared', boot, { once: true });
}

export { applyWordReveal, clearWordReveal, paintScrollWords, wordRevealProgress } from './text-blur-scroll';
