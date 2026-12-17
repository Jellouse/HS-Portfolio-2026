import { setIntroCopy } from './intro-copy';
import { clipMs, whenClipEnds } from './text-clip';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const FOLD_SELECTOR = [
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'li',
  'figcaption',
  'summary',
  'blockquote',
  'button',
  'a',
  'label',
  'dt',
  'dd',
  '.caption',
].join(', ');

const FOLD_SKIP = [
  '[data-no-letter]',
  '[hidden]',
  '[inert]',
  '[aria-hidden="true"]',
  '.sr-only',
  '.contact-panel',
  '.contact-menu',
  '[data-contact]',
  '[role="dialog"]',
  '.hero-dials',
  '.site-socials',
  'svg',
].join(', ');

export type LetterIntroTarget = { shell: HTMLElement; textRoot: HTMLElement };

export function finalizeHeaderChrome() {
  document
    .querySelectorAll<HTMLElement>(
      '.site-header .site-menu[data-main-menu] :is(a, button), .site-header .brand-toggle, .site-header .brand-name, .site-header [data-intro-copy]',
    )
    .forEach((el) => {
      el.getAnimations().forEach((anim) => anim.cancel());
      el.style.animation = 'none';
      el.style.filter = 'none';
      el.style.opacity = '';
      el.style.transform = '';
      el.style.clipPath = '';
      el.classList.add('is-motion-ready', 'is-revealed');
      el.classList.remove('is-clip-play');
    });
  setIntroCopy(0, !reduced.matches);
}

export function introLetterSequence(): LetterIntroTarget[] {
  const seq: LetterIntroTarget[] = [];
  document.querySelectorAll<HTMLElement>('.brand-toggle').forEach((shell) => {
    seq.push({ shell, textRoot: shell.querySelector<HTMLElement>('.brand-name') ?? shell });
  });
  document.querySelectorAll<HTMLElement>('.site-header .site-menu[data-main-menu] :is(a, button)').forEach((el) => {
    seq.push({ shell: el, textRoot: el });
  });
  document.querySelectorAll<HTMLElement>('.shop-head-title').forEach((textRoot) => {
    seq.push({ shell: textRoot, textRoot });
  });
  document.querySelectorAll<HTMLElement>('.shop-head .shop-menu :is(a, button)').forEach((el) => {
    seq.push({ shell: el, textRoot: el });
  });
  document.querySelectorAll<HTMLElement>('.project-hero h1').forEach((textRoot) => {
    seq.push({ shell: textRoot, textRoot });
  });
  document.querySelectorAll<HTMLElement>('main .services-menu :is(a, button)').forEach((el) => {
    seq.push({ shell: el, textRoot: el });
  });
  return seq.filter(({ textRoot }) => !textRoot.closest('[data-no-letter]'));
}

function compareReading(a: HTMLElement, b: HTMLElement) {
  const ra = a.getBoundingClientRect();
  const rb = b.getBoundingClientRect();
  if (Math.abs(ra.top - rb.top) > 2) return ra.top - rb.top;
  return ra.left - rb.left;
}

function collectFoldText(headlines: LetterIntroTarget[]) {
  const roots = headlines.map((item) => item.textRoot);
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const nodes = [...document.querySelectorAll<HTMLElement>(FOLD_SELECTOR)];
  const candidates = nodes.filter((el) => {
    if (el.closest(FOLD_SKIP)) return false;
    if (roots.some((root) => root === el || root.contains(el) || el.contains(root))) return false;
    if (!el.textContent?.trim()) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none') return false;
    if (style.visibility === 'hidden' && !el.closest('.project-hero')) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    if (rect.top >= vh || rect.bottom <= 0) return false;
    return true;
  });
  return candidates
    .filter((el) => !candidates.some((other) => other !== el && other.contains(el)))
    .sort(compareReading);
}

export function resetLetterIntro() {
  document.documentElement.removeAttribute('data-letter-intro-prepared');
}

function signalLetterIntroPrepared() {
  const root = document.documentElement;
  if (root.hasAttribute('data-letter-intro-prepared')) return;
  root.setAttribute('data-letter-intro-prepared', '');
  document.dispatchEvent(new Event('letter-intro-prepared'));
}

function doubleRaf() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

function armIntro(el: HTMLElement, fold: boolean, delayMs: number) {
  el.setAttribute('data-letter-intro', '');
  if (fold) el.setAttribute('data-clip-fold', '');
  else el.style.setProperty('--clip-delay', `${Math.round(delayMs)}ms`);
}

function playIntro(el: HTMLElement) {
  el.classList.add('is-motion-ready', 'is-revealed', 'is-clip-play');
}

function releaseStuckSummaries() {
  document.querySelectorAll<HTMLElement>('.project-hero .project-summary p').forEach((el) => {
    if (el.classList.contains('is-motion-ready') || el.hasAttribute('data-clip-arm')) return;
    el.classList.add('is-motion-ready', 'is-revealed');
  });
}

export async function playLetterIntro() {
  const targets = introLetterSequence();
  if (reduced.matches) {
    targets.forEach(({ shell, textRoot }) => {
      shell.classList.add('is-motion-ready', 'is-revealed');
      textRoot.classList.add('is-motion-ready', 'is-revealed');
    });
    document.querySelectorAll<HTMLElement>('.project-hero .project-summary p').forEach((el) => {
      el.classList.add('is-motion-ready', 'is-revealed');
    });
    finalizeHeaderChrome();
    document.documentElement.classList.add('is-letter-intro-done');
    signalLetterIntroPrepared();
    return;
  }

  const headMs = clipMs('--dur-clip-head', 550);
  const headStagger = clipMs('--clip-stagger', 45);
  const foldMs = clipMs('--dur-clip-fold', 900);
  const foldDelay = clipMs('--clip-fold-delay', 120);
  let fold: HTMLElement[] = [];
  try {
    fold = collectFoldText(targets);
  } catch {
    fold = [];
  }

  targets.forEach(({ textRoot }, index) => {
    armIntro(textRoot, false, index * headStagger);
  });
  fold.forEach((el) => armIntro(el, true, foldDelay));
  signalLetterIntroPrepared();
  await doubleRaf();

  const pending: Promise<void>[] = [];
  targets.forEach(({ shell, textRoot }, index) => {
    shell.classList.add('is-motion-ready');
    playIntro(textRoot);
    pending.push(whenClipEnds(textRoot, headMs + index * headStagger));
  });
  fold.forEach((el) => {
    playIntro(el);
    pending.push(whenClipEnds(el, foldMs + foldDelay));
  });

  try {
    await Promise.all(pending);
  } finally {
    releaseStuckSummaries();
    finalizeHeaderChrome();
    document.documentElement.classList.add('is-letter-intro-done');
  }
}
