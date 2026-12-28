import { prefersReducedMotion } from '../lib/browser';

const BODY_MS = 25;
const LABEL_MS = 65;
const FONT_WAIT_MS = 800;
const LINE_TOLERANCE = 4;
const FAILSAFE_MS = 3000;

const HOST_SELECTOR = [
  '.project-hero h1',
  '.project-summary p',
  '.text-block h2',
  '.text-block p',
  '.process-label',
  '.info-label',
  '.info-list li',
].join(', ');

const LABEL_SELECTOR = [
  '.project-hero h1',
  '.text-block h2',
  '.process-label',
  '.info-label',
  '.info-list li',
].join(', ');

type Host = HTMLElement & {
  __caseHtml?: string;
  __glyphs?: HTMLElement[];
  __ms?: number;
  __maxK?: number;
  __played?: boolean;
  __done?: boolean;
  __raf?: number;
};

function caseRoot() {
  return document.querySelector<HTMLElement>('article.project');
}

function hostsIn(root: HTMLElement) {
  return [...root.querySelectorAll<Host>(HOST_SELECTOR)].filter((el) => el.textContent?.trim());
}

function waitForFonts() {
  const fonts = document.fonts?.ready ?? Promise.resolve();
  return Promise.race([
    fonts.catch(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ]);
}

function splitGlyphs(host: Host) {
  if (host.__caseHtml === undefined) host.__caseHtml = host.innerHTML;
  else host.innerHTML = host.__caseHtml;

  const label = host.textContent?.replace(/\s+/g, ' ').trim() || '';

  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  const glyphs: HTMLElement[] = [];
  for (const node of nodes) {
    const text = node.textContent ?? '';
    if (!text) continue;
    const frag = document.createDocumentFragment();
    for (const character of text) {
      const glyph = document.createElement('span');
      glyph.className = /\s/.test(character) ? 'case-glyph is-space' : 'case-glyph';
      glyph.textContent = character;
      glyph.setAttribute('aria-hidden', 'true');
      frag.appendChild(glyph);
      glyphs.push(glyph);
    }
    node.replaceWith(frag);
  }

  if (label) {
    const spoken = document.createElement('span');
    spoken.className = 'sr-only';
    spoken.textContent = label;
    host.prepend(spoken);
  }
  host.querySelectorAll<HTMLAnchorElement>('a').forEach((link) => {
    if (link.hasAttribute('aria-label')) return;
    const name = link.textContent?.replace(/\s+/g, ' ').trim();
    if (!name) return;
    link.setAttribute('aria-label', name);
    link.dataset.caseAria = '1';
  });

  host.__glyphs = glyphs;
  return glyphs;
}

function groupLines(glyphs: HTMLElement[]) {
  const measured = glyphs
    .map((glyph) => {
      const rect = glyph.getBoundingClientRect();
      return { glyph, top: rect.top, left: rect.left };
    })
    .sort((a, b) => (Math.abs(a.top - b.top) > LINE_TOLERANCE ? a.top - b.top : a.left - b.left));

  const lines: HTMLElement[][] = [];
  let lineTop = -Infinity;
  for (const item of measured) {
    if (!lines.length || Math.abs(item.top - lineTop) > LINE_TOLERANCE) {
      lines.push([item.glyph]);
      lineTop = item.top;
    } else {
      lines[lines.length - 1].push(item.glyph);
    }
  }

  let maxK = 0;
  for (const line of lines) {
    line.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    let k = 0;
    let last = 1;
    for (const glyph of line) {
      if (glyph.classList.contains('is-space')) {
        glyph.dataset.k = String(last);
      } else {
        k += 1;
        last = k;
        glyph.dataset.k = String(k);
      }
    }
    if (k > maxK) maxK = k;
  }
  return maxK;
}

function unwrap(host: Host) {
  if (host.__raf) cancelAnimationFrame(host.__raf);
  host.__raf = 0;
  host.__done = true;
  if (host.__caseHtml !== undefined) host.innerHTML = host.__caseHtml;
  host.__glyphs = undefined;
}

function revealStep(host: Host, step: number) {
  for (const glyph of host.__glyphs ?? []) {
    if (Number(glyph.dataset.k || '1') <= step) glyph.classList.add('is-on');
  }
}

function finish(host: Host) {
  if (host.__done) return;
  revealStep(host, host.__maxK ?? 0);
  unwrap(host);
}

function play(host: Host) {
  if (host.__played || host.__done) return;
  host.__played = true;
  const ms = host.__ms ?? BODY_MS;
  const maxK = host.__maxK ?? 0;
  if (maxK <= 0) {
    finish(host);
    return;
  }
  const start = performance.now();
  const tick = (now: number) => {
    if (host.__done) return;
    const step = Math.floor((now - start) / ms) + 1;
    revealStep(host, step);
    if (step >= maxK) finish(host);
    else host.__raf = requestAnimationFrame(tick);
  };
  host.__raf = requestAnimationFrame(tick);
}

function inView(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const vh = document.documentElement.clientHeight || window.innerHeight;
  return rect.bottom > 0 && rect.top < vh;
}

function arm(root: HTMLElement) {
  const hosts = hostsIn(root);
  for (const host of hosts) {
    splitGlyphs(host);
    host.__ms = host.matches(LABEL_SELECTOR) ? LABEL_MS : BODY_MS;
    host.__maxK = groupLines(host.__glyphs ?? []);
    host.classList.add('is-motion-ready');
  }
  document.documentElement.classList.add('case-type-armed');
  return hosts;
}

function showNative(root: HTMLElement) {
  hostsIn(root).forEach((host) => {
    if (host.__caseHtml !== undefined) unwrap(host);
    host.classList.add('is-motion-ready');
  });
  document.documentElement.classList.add('case-type-armed');
}

export function initCaseTypewriter() {
  const root = caseRoot();
  if (!root) return;

  if (prefersReducedMotion() || document.documentElement.classList.contains('canvas-mode')) {
    showNative(root);
    return;
  }

  let hosts: Host[] = [];
  let started = false;

  const failsafe = window.setTimeout(() => {
    if (!started) showNative(root);
  }, FAILSAFE_MS);

  const finishAll = () => {
    hosts.forEach(finish);
  };

  const start = async () => {
    await waitForFonts();
    if (started) return;
    started = true;
    window.clearTimeout(failsafe);
    hosts = arm(root);

    const pending: Host[] = [];
    for (const host of hosts) {
      if (host.closest('.project-hero') || inView(host)) play(host);
      else pending.push(host);
    }

    if (pending.length && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const host = entry.target as Host;
            io.unobserve(host);
            play(host);
          }
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0 },
      );
      pending.forEach((host) => io.observe(host));
    } else {
      pending.forEach(play);
    }
  };

  void start();

  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    if (!started) return;
    finishAll();
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) finishAll();
  });
}
