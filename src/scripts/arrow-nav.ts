import { isTypingTarget, prefersReducedMotion } from '../lib/browser';
import { cssEase, cssMs } from '../lib/motion';
import { applyPrices } from './shop-price';
import { initHeroBlob } from './hero-blob';
import { mountFaceGlance, type FaceGlance } from './face-glance';
import { introDebug } from './intro-debug';
import {
  armBackTransitionSuppress,
  backOwnsTransition,
  clearBackSkip,
  playBackSound,
  playSelectSound,
  playSnick,
  playUiSound,
} from './ui-sound';
import { bindAppViewport, syncAppViewport } from '../lib/viewport-layout';
import { isTraverse, leaveForRoute, routeAfterSnick, takeRoute } from './arrow-route';
import type { ArrowDir, ArrowTree } from '../lib/arrow-nav';
import { galleryPageCount, isScatterGallery } from '../lib/gallery-scatter.mjs';
import { shopMobileScreen, shopViewerPlace } from '../lib/shop-viewer-layout.mjs';
import { layoutShopNumber, markShopNumberFont, type ShopNumberSlide } from '../lib/shop-number';
import {
  clearGalleryMask,
  clearPin,
  fadeLines as fadeLinesDom,
  ghostBox as ghostBoxDom,
  packDots,
  pinAt,
  visibleRect,
  wheelPixels,
} from './arrow-nav-dom';
import { createWarmer } from './arrow-nav-warm';
import { createIntro } from './arrow-nav-intro';
import { paintSpeakBubble, repaintSpeakBubble } from './speak-bubble';
import {
  blurScatterFocus,
  clearScatterBoard,
  focusScatterTile,
  pageTiles,
  paintScatterBoard,
  scatterFocused,
  warmItemsFromPages,
} from './gallery-scatter';

type Dir = ArrowDir | 'up';

const SLIDE_MS = 8400;

export function initArrowNav(root: ParentNode = document) {
  const nav = root.querySelector<HTMLElement>('[data-arrow-nav]');
  if (!nav || nav.dataset.ready === '1') return;
  introDebug.script();
  nav.dataset.ready = '1';
  syncAppViewport();

  const raw = nav.querySelector<HTMLScriptElement>('[data-nav-tree]')?.textContent;
  if (!raw) return;
  const tree = JSON.parse(raw) as ArrowTree;
  const nodes = new Map(tree.nodes.map((node) => [node.id, node]));
  const stage = nav.querySelector<HTMLElement>('[data-nav-stage]')!;
  const reduce = prefersReducedMotion();
  const moveMs = () => cssMs('--dur-nav');
  const gap = 8;

  let screenId = 'landing';
  let generation = 0;
  let speakHold = false;
  let speakAnims: Animation[] = [];
  const faceGlance: FaceGlance = mountFaceGlance(nav);
  let pressed: HTMLElement | null = null;
  let pressFrom: 'key' | 'pointer' | null = null;
  let pressKey = '';
  let slide = 0;
  let progressFrame = 0;
  let progressStart = 0;
  let videoTime = 0;
  let autoplay = false;
  let full = false;
  let fullGen = 0;
  let mediaGen = 0;
  let scrubLock = false;

  const phone = () => matchMedia('(max-width: 759px)').matches;
  const { warmUrl, warmSlide, warmDestination, warmRoutes, warmGallery, warmShopCards, cancelWarmIdle } = createWarmer(tree, phone);

  initHeroBlob(nav);
  markShopNumberFont();

  const shopNumEl = () => nav.querySelector<HTMLElement>('[data-shop-num]');
  const shopSlides = () => {
    const node = nodes.get('shop');
    return node && node.kind === 'gallery' ? node.slides : [];
  };
  const shopView = () => {
    const view = visibleRect();
    return { width: view.width, height: view.height };
  };
  const paintShopNumber = (item: ShopNumberSlide | null | undefined) => {
    const el = shopNumEl();
    if (!el) return;
    const onShop = nav.dataset.screen === 'shop' || nav.dataset.closing === 'shop';
    if (!onShop) {
      el.hidden = true;
      return;
    }
    layoutShopNumber(el, item, shopView(), phone(), shopSlides());
  };

  const screen = () => (screenId === 'landing' ? null : nodes.get(screenId) ?? null);
  const scatterOn = () => isScatterGallery(screen());
  const currentPage = () => {
    const node = screen();
    if (!node || node.kind !== 'gallery') return null;
    if (isScatterGallery(node)) return node.pages[slide] ?? null;
    return null;
  };
  const currentItem = () => {
    const node = screen();
    if (!node || node.kind !== 'gallery') return null;
    if (isScatterGallery(node)) {
      const page = node.pages[slide];
      return page?.items[0] ?? null;
    }
    return node.slides[slide] ?? null;
  };
  const scatterEl = () => nav.querySelector<HTMLElement>('[data-nav-scatter]');

  const flightHomes = new WeakMap<HTMLElement, { parent: Node; next: ChildNode | null }>();
  const flights = () => {
    const seen = new Set<HTMLElement>();
    const out: HTMLElement[] = [];
    for (const el of [
      ...nav.querySelectorAll<HTMLElement>('[data-nav-flight]'),
      ...document.querySelectorAll<HTMLElement>('.arrow-clip-plane [data-nav-flight]'),
    ]) {
      if (seen.has(el)) continue;
      seen.add(el);
      out.push(el);
    }
    return out;
  };
  const restoreFlightHome = (el: HTMLElement) => {
    el.getAnimations().forEach((anim) => anim.cancel());
    clearPin(el);
    el.style.opacity = '';
    el.style.zIndex = '';
    el.style.willChange = '';
    el.style.clipPath = '';
    const home = flightHomes.get(el);
    if (home?.parent.isConnected) home.parent.insertBefore(el, home.next);
    flightHomes.delete(el);
  };

  const child = (id: string, dir: ArrowDir) =>
    tree.nodes.find((node) => node.parent === id && node.dir === dir);

  const depthOf = (id: string) => {
    let depth = 0;
    let cursor = id;
    const seen = new Set<string>();
    while (cursor !== 'landing' && !seen.has(cursor)) {
      seen.add(cursor);
      const parent = nodes.get(cursor)?.parent;
      if (!parent) break;
      depth += 1;
      cursor = parent;
    }
    return depth;
  };

  const applyCopy = (id: string) => {
    const node = id === 'landing' ? null : nodes.get(id);
    const title = nav.querySelector<HTMLElement>('[data-nav-title]')!;
    const body = nav.querySelector<HTMLElement>('[data-nav-body]')!;
    const titleText = node ? node.title : tree.landing.title;
    const bodyText = node ? node.body : tree.landing.body;
    const paragraphs = node?.paragraphs.length ? node.paragraphs : bodyText ? [bodyText] : [];
    title.textContent = titleText;
    title.hidden = !titleText;
    body.replaceChildren(
      ...paragraphs.map((paragraph) => {
        const line = document.createElement('p');
        line.className = 'arrow-body';
        line.dataset.navLine = '';
        if (node?.paragraphs.length) line.innerHTML = paragraph;
        else line.textContent = paragraph;
        return line;
      }),
    );
  };

  const syncGlance = () => {
    const face = nav.querySelector<HTMLElement>('[data-nav-face]');
    const faceOut = !face || face.hidden;
    faceGlance.setEnabled(!faceOut && !intro.isPlaying() && !nav.classList.contains('is-intro'));
  };

  const paintChrome = (id: string) => {
    const node = id === 'landing' ? null : nodes.get(id);
    const kind = node?.kind ?? 'landing';
    nav.dataset.screen = id;
    nav.dataset.kind = kind;
    const gallery = kind === 'gallery';
    const prose = !!node?.paragraphs.length;
    const hasCopy = prose || !!(node ? node.title || node.body : tree.landing.title || tree.landing.body);
    nav.querySelector<HTMLElement>('[data-nav-copy]')!.hidden = gallery || !hasCopy;
    nav.querySelector<HTMLElement>('[data-nav-face]')!.hidden = gallery;
    nav.querySelector<HTMLElement>('[data-nav-gallery]')!.hidden = !gallery;
    nav.querySelector<HTMLElement>('[data-nav-caption]')!.hidden = !gallery;
    const up = nav.querySelector<HTMLElement>('[data-dir="up"]')!;
    const upNext = child(id, 'up');
    const upLabel = up.querySelector<HTMLElement>('[data-nav-label]');
    const upCount = up.querySelector<HTMLElement>('[data-nav-count]');
    const backIcon = up.querySelector<HTMLElement>('[data-nav-back]');
    const shopCount = upNext?.id === 'shop' ? (nodes.get('shop')?.slides.length ?? 0) : 0;
    if (!node && upNext) {
      up.hidden = false;
      up.dataset.mode = 'text';
      if (upLabel) {
        upLabel.hidden = false;
        upLabel.textContent = upNext.label;
      }
      if (backIcon) backIcon.hidden = true;
      if (upCount) {
        if (shopCount > 0) {
          upCount.hidden = false;
          upCount.textContent = String(shopCount);
        } else {
          upCount.hidden = true;
          upCount.textContent = '';
        }
      }
      up.removeAttribute('aria-label');
    } else if (node) {
      up.hidden = false;
      up.dataset.mode = 'back';
      if (upLabel) upLabel.hidden = true;
      if (backIcon) backIcon.hidden = false;
      if (upCount) {
        upCount.hidden = true;
        upCount.textContent = '';
      }
      up.setAttribute('aria-label', 'Back');
    } else {
      up.hidden = true;
      if (upCount) {
        upCount.hidden = true;
        upCount.textContent = '';
      }
    }

    for (const dir of ['left', 'right', 'down'] as const) {
      const button = nav.querySelector<HTMLElement>(`[data-dir="${dir}"]`)!;
      const next = child(id, dir);
      const label = button.querySelector<HTMLElement>('[data-nav-label]');
      const chevron = button.querySelector<HTMLElement>('[data-nav-chevron]');
      const arrows = gallery && dir !== 'down';
      button.dataset.mode = arrows ? 'icon' : 'text';
      button.removeAttribute('data-contact-open');
      if (arrows) {
        button.hidden = false;
        if (label) label.hidden = true;
        if (chevron) chevron.hidden = false;
        button.setAttribute('aria-label', dir === 'left' ? 'Previous' : 'Next');
        continue;
      }
      if (!next) {
        button.hidden = true;
        continue;
      }
      button.hidden = false;
      if (chevron) chevron.hidden = true;
      if (label) {
        label.hidden = false;
        label.textContent = next.label;
      }
      button.removeAttribute('aria-label');
      if (next.kind === 'contact') {
        button.setAttribute('data-contact-open', '');
        button.setAttribute('aria-haspopup', 'dialog');
      }
    }
    const speak = nav.querySelector<HTMLElement>('.arrow-speak');
    if (speak) {
      speak.hidden = id !== 'digital' && !speakHold;
      if (!speak.hidden) repaintSpeakBubble(nav);
    }
    syncGlance();
  };

  const galleryMedia = () => nav.querySelector<HTMLElement>('.arrow-gallery-media')!;

  const paintBlur = (blur: string | undefined) => {
    const frame = galleryMedia();
    if (blur) frame.style.setProperty('--gallery-lqip', `url('${blur}')`);
    else frame.style.removeProperty('--gallery-lqip');
  };

  const projectPillMax = () => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:calc(100vw - 2 * var(--margin));height:0';
    document.body.append(probe);
    const max = Math.max(1, Math.round(probe.getBoundingClientRect().width));
    probe.remove();
    return max;
  };

  const fitProjectLink = () => {
    const link = nav.querySelector<HTMLAnchorElement>('[data-nav-project]');
    const title = nav.querySelector<HTMLElement>('[data-nav-project-title]');
    const action = nav.querySelector<HTMLElement>('[data-nav-project-action]');
    const finish = () => {
      if (nav.dataset.kind === 'gallery') placeGalleryArrows();
    };
    if (!link || !title || !action || link.hidden) {
      finish();
      return;
    }
    const page = currentPage();
    const item = page ?? currentItem();
    if (item && 'priceSlug' in item && item.priceSlug) {
      action.hidden = false;
      if (!action.dataset.price) action.textContent = item.action || '';
      finish();
      return;
    }
    const full = item?.action || '';
    const short = full === 'View project' ? 'View' : full;
    const compact = phone() && full === 'Learn more' ? '+' : full;
    const max = projectPillMax();
    if (!full) {
      action.textContent = '';
      finish();
      return;
    }
    const measure = (label: string) => {
      action.textContent = label;
      link.style.width = 'max-content';
      link.style.maxWidth = 'none';
      title.style.minWidth = 'max-content';
      title.style.overflow = 'visible';
      title.style.textOverflow = 'clip';
      const value = Math.ceil(link.getBoundingClientRect().width);
      link.style.width = '';
      link.style.maxWidth = '';
      title.style.minWidth = '';
      title.style.overflow = '';
      title.style.textOverflow = '';
      return value;
    };
    if (measure(compact) <= max && (compact === full || phone())) {
      action.textContent = compact;
      finish();
      return;
    }
    action.textContent = short;
    finish();
  };

  const clearGalleryMedia = () => {
    mediaGen += 1;
    cancelWarmIdle();
    paintBlur('');
    const photo = nav.querySelector<HTMLImageElement>('[data-nav-photo]')!;
    const clip = nav.querySelector<HTMLVideoElement>('[data-nav-video]')!;
    photo.getAnimations().forEach((anim) => anim.cancel());
    photo.removeAttribute('src');
    photo.alt = '';
    nav.querySelector<HTMLSourceElement>('[data-nav-source]')?.removeAttribute('srcset');
    photo.style.opacity = '0';
    photo.hidden = true;
    clip.onloadedmetadata = null;
    clip.onloadeddata = null;
    clip.pause();
    clip.removeAttribute('src');
    clip.removeAttribute('poster');
    clip.load();
    clip.style.opacity = '0';
    clip.hidden = true;
    clearScatterBoard(scatterEl());
    const board = scatterEl();
    if (board) board.hidden = true;
    nav.querySelector<HTMLElement>('[data-nav-gallery]')?.classList.remove('is-scatter');
    resetScatterDots();
  };

  const fromWorkReturn = () => {
    try {
      if (document.documentElement.matches(':active-view-transition-type(work-out)')) return true;
    } catch {
      /* older engines */
    }
    try {
      const navAny = (window as Window & { navigation?: { activation?: { from?: { url?: string } } } }).navigation;
      const from = navAny?.activation?.from?.url;
      if (!from) return false;
      return /\/work\/[^/]+\/?$/.test(new URL(from, location.href).pathname);
    } catch {
      return false;
    }
  };

  // First scatter paint after a project back only: keep early size, no tile intro.
  let scatterReturnHold = fromWorkReturn();
  // One-shot: skip tile intro while the face→gallery open motion is running.
  let scatterQuiet = false;

  const paintScatterPage = (seed: string, animate = true) => {
    const board = scatterEl();
    const page = currentPage();
    if (!board || !page) return;
    board.hidden = false;
    // Layout needs a measured board; force a reflow after sizing.
    board.getBoundingClientRect();
    paintScatterBoard(board, pageTiles(page), seed, {
      animate,
      // Videos without a poster start as 16×10. Keep the measured frame on the
      // slide so the next paint (resize, return) already has the real ratio.
      onVideoSize: (index, width, height) => {
        const item = page.items[index];
        if (!item) return;
        item.width = width;
        item.height = height;
      },
    });
  };

  const showSlide = (index: number, morph = true) => {
    const node = screen();
    const count = galleryPageCount(node);
    if (!node || node.kind !== 'gallery' || !count) return;
    slide = (index + count) % count;
    const scatter = isScatterGallery(node);
    const page = scatter ? node.pages[slide] : null;
    const item = scatter ? page?.items[0] : node.slides[slide];
    if (!item && !page) return;
    const photo = nav.querySelector<HTMLImageElement>('[data-nav-photo]')!;
    const source = nav.querySelector<HTMLSourceElement>('[data-nav-source]');
    const clip = nav.querySelector<HTMLVideoElement>('[data-nav-video]')!;
    const caption = nav.querySelector<HTMLElement>('[data-nav-caption]')!;
    const title = caption.querySelector<HTMLElement>('.arrow-caption-title')!;
    const body = caption.querySelector<HTMLElement>('.arrow-caption-body')!;
    const projectLink = caption.querySelector<HTMLAnchorElement>('[data-nav-project]')!;
    if (!projectLink.dataset.returnBound) {
      projectLink.dataset.returnBound = 'true';
      projectLink.addEventListener('click', () => {
        if (projectLink.hidden || !projectLink.dataset.return) return;
        sessionStorage.setItem('arrow-return', '1');
      });
    }
    const projectTitle = caption.querySelector<HTMLElement>('[data-nav-project-title]')!;
    const projectAction = caption.querySelector<HTMLElement>('[data-nav-project-action]')!;
    const buy = caption.querySelector<HTMLElement>('[data-nav-buy]')!;
    const slug = caption.querySelector<HTMLInputElement>('[data-nav-buy-slug]')!;
    const gallery = nav.querySelector<HTMLElement>('[data-nav-gallery]')!;
    const shopShot = nav.dataset.screen === 'shop';
    const shopScreen = shopShot;
    gallery.classList.toggle('is-scatter', scatter);

    if (scatter && page) {
      mediaGen += 1;
      photo.hidden = true;
      photo.removeAttribute('src');
      photo.style.opacity = '0';
      clip.hidden = true;
      clip.pause();
      clip.removeAttribute('src');
      clip.removeAttribute('poster');
      clip.load();
      paintBlur('');
      gallery.classList.remove('is-alpha');
      const hold = scatterReturnHold;
      scatterReturnHold = false;
      const quiet = hold || scatterQuiet;
      scatterQuiet = false;
      // On work-out / gallery open, snap size and skip the tile intro so the
      // board does not move under the transition.
      fitGallery({ width: 16, height: 10 }, morph && !full && !hold);
      paintScatterPage(page.slug, !quiet);
      title.textContent = page.title;
      body.innerHTML = page.caption;
      projectLink.hidden = false;
      projectLink.href = page.href;
      projectLink.removeAttribute('data-nav-flight');
      projectLink.removeAttribute('data-dir');
      projectTitle.textContent = page.title;
      projectAction.textContent = page.action;
      title.hidden = true;
      body.hidden = true;
      projectLink.dataset.return = '1';
      gallery.dataset.project = page.slug;
      slug.value = '';
      buy.hidden = true;
      caption.hidden = false;
      projectLink.classList.remove('shop-buy-button');
      delete projectAction.dataset.price;
      delete projectAction.dataset.priceStyle;
      delete projectAction.dataset.priceLead;
      projectAction.hidden = false;
      fitProjectLink();
      const dots = nav.querySelector<HTMLElement>('[data-nav-dots]')!;
      dots.hidden = false;
      const built = node.pages.map((_, i) => {
        const dot = document.createElement('span');
        dot.className = i === slide ? 'arrow-dot is-on' : 'arrow-dot';
        return dot;
      });
      dots.replaceChildren(...built);
      packDots(built);
      progressStart = performance.now();
      videoTime = 0;
      if (autoplay) wakeProgress();
      {
        // Phone: warm this page’s tiles (and posters) first. Nearby pages stay
        // light so 2000px-era stalls don’t come back as fifty 720px fetches.
        const current = page.items;
        current.forEach((media, i) => warmSlide(media, i < 4 ? 'high' : 'auto'));
        if (!phone()) {
          const near = warmItemsFromPages(node.pages, slide).filter((item) => !current.includes(item));
          near.forEach((media) => warmSlide(media, 'low'));
        } else if (node.pages.length > 1) {
          const nextPage = node.pages[(slide + 1) % node.pages.length];
          nextPage?.items.slice(0, 3).forEach((media) => warmSlide(media, 'low'));
        }
        warmDestination(page.href);
        const next = node.pages[(slide + 1) % node.pages.length];
        if (next && next !== page) warmDestination(next.href);
      }
      placeCaption();
      placeGalleryArrows();
      return;
    }

    if (!item) return;
    const board = scatterEl();
    if (board) {
      clearScatterBoard(board);
      board.hidden = true;
    }
    const photoSrc = shopShot && phone() && item.mobile ? item.mobile : item.src;
    if (shopShot) restoreShopFrame(photo);
    if (shopShot && item.href) warmShopCards(item.href);
    if (!shopShot) paintShopNumber(null);
    if (source) {
      if (!shopShot && item.kind === 'image' && item.mobile) source.srcset = item.mobile;
      else source.removeAttribute('srcset');
    }
    const cutout = !!item.alpha;
    photo.classList.toggle('is-alpha', cutout);
    gallery.classList.toggle('is-alpha', cutout);
    paintBlur(item.blur);
    photo.getAnimations().forEach((anim) => anim.cancel());
    const gen = ++mediaGen;
    const stillCurrent = () => gen === mediaGen && screen()?.slides[slide] === item;
    if (item.kind === 'video') {
      photo.removeAttribute('src');
      photo.alt = '';
      photo.style.opacity = '0';
      photo.hidden = true;
      const sameClip = clip.getAttribute('src') === item.src;
      const ready = sameClip && clip.readyState >= 2;
      const hold = !!(item.poster || item.blur);
      clip.hidden = false;
      clip.style.opacity = ready || hold ? '' : '0';
      clip.poster = item.poster || '';
      if (!sameClip) {
        clip.removeAttribute('src');
        clip.load();
        clip.src = item.src;
      }
      const revealClip = () => {
        if (!stillCurrent()) return;
        clip.style.opacity = '';
      };
      if (clip.readyState >= 2) revealClip();
      else {
        clip.onloadeddata = () => {
          clip.onloadeddata = null;
          revealClip();
        };
      }
      clip.play().catch(() => {});
      clip.onloadedmetadata = () => {
        if (!stillCurrent() || !clip.videoWidth) return;
        fitGallery({ width: clip.videoWidth, height: clip.videoHeight }, true);
      };
    } else {
      clip.onloadedmetadata = null;
      clip.onloadeddata = null;
      clip.pause();
      clip.hidden = true;
      clip.removeAttribute('src');
      clip.removeAttribute('poster');
      clip.load();
      clip.style.opacity = '0';
      const samePhoto = photo.getAttribute('src') === photoSrc && photo.complete && photo.naturalWidth > 0;
      photo.hidden = false;
      photo.fetchPriority = 'high';
      photo.alt = item.alt;
      const revealPhoto = () => {
        if (!stillCurrent()) return;
        photo.style.opacity = '';
        layoutShopPhoto();
        if (shopShot) paintShopNumber(item);
      };
      if (!samePhoto) {
        photo.style.opacity = '0';
        if (shopShot) {
          const num = shopNumEl();
          if (num) num.hidden = true;
        }
        photo.removeAttribute('src');
        photo.addEventListener('load', revealPhoto, { once: true });
        photo.addEventListener('error', revealPhoto, { once: true });
        photo.src = photoSrc;
      }
      if (photo.complete && photo.naturalWidth > 0) revealPhoto();
    }
    fitGallery(item, morph && !full);
    title.textContent = item.title;
    body.innerHTML = item.caption;
    if (item.href) {
      projectLink.hidden = false;
      projectLink.href = item.href;
      if (shopScreen) {
        projectLink.setAttribute('data-nav-flight', '');
        projectLink.dataset.dir = 'down';
      } else {
        projectLink.removeAttribute('data-nav-flight');
        projectLink.removeAttribute('data-dir');
      }
      projectTitle.textContent = item.title;
      projectAction.textContent = item.action;
      title.hidden = true;
      body.hidden = true;
      projectLink.dataset.return = '1';
      if (item.slug) gallery.dataset.project = item.slug;
      else delete gallery.dataset.project;
    } else {
      projectLink.hidden = true;
      projectLink.removeAttribute('data-nav-flight');
      projectLink.removeAttribute('data-dir');
      delete projectLink.dataset.return;
      delete gallery.dataset.project;
      title.hidden = !item.title;
      body.hidden = !item.caption;
    }
    slug.value = item.product;
    buy.hidden = !item.product;
    caption.hidden = !item.title && !item.caption && !item.product && !item.priceSlug;
    fitProjectLink();
    if (item.priceSlug && item.action) {
      title.hidden = true;
      projectLink.classList.remove('shop-buy-button');
      delete projectTitle.dataset.price;
      delete projectTitle.dataset.priceStyle;
      delete projectTitle.dataset.priceLead;
      projectTitle.textContent = item.title;
      projectAction.hidden = false;
      projectAction.dataset.price = item.priceSlug;
      projectAction.dataset.priceStyle = 'suffix';
      delete projectAction.dataset.priceLead;
      projectAction.textContent = item.action;
      paintShopPrice();
      loadShopPrices();
      placeGalleryArrows();
      layoutShopPhoto();
    } else {
      projectLink.classList.remove('shop-buy-button');
      projectLink.removeAttribute('data-nav-flight');
      projectLink.removeAttribute('data-dir');
      delete projectAction.dataset.price;
      delete projectAction.dataset.priceStyle;
      delete projectAction.dataset.priceLead;
      projectAction.hidden = false;
      layoutShopPhoto();
    }
    const dots = nav.querySelector<HTMLElement>('[data-nav-dots]')!;
    if (shopScreen) {
      dots.hidden = true;
      dots.replaceChildren();
    } else {
      dots.hidden = false;
      const built = node.slides.map((_, i) => {
        const dot = document.createElement('span');
        dot.className = i === slide ? 'arrow-dot is-on' : 'arrow-dot';
        return dot;
      });
      dots.replaceChildren(...built);
      packDots(built);
    }
    progressStart = performance.now();
    videoTime = 0;
    if (autoplay) wakeProgress();
    warmGallery(node.slides, slide);
  };

  const stopAutoplay = () => {
    autoplay = false;
    if (progressFrame) cancelAnimationFrame(progressFrame);
    progressFrame = 0;
  };

  const wakeProgress = () => {
    if (progressFrame) cancelAnimationFrame(progressFrame);
    const tick = (now: number) => {
      if (!autoplay) return;
      const item = scatterOn() ? null : currentItem();
      const clip = nav.querySelector<HTMLVideoElement>('[data-nav-video]');
      let t = 0;
      let done = false;
      const sameClip = (() => {
        if (!clip || item?.kind !== 'video' || clip.getAttribute('src') !== item.src || !clip.currentSrc) return false;
        try {
          return new URL(clip.currentSrc, location.href).pathname === new URL(item.src, location.href).pathname;
        } catch {
          return clip.currentSrc.includes(item.src);
        }
      })();
      const playing =
        sameClip &&
        Number.isFinite(clip.duration) &&
        clip.duration > 0 &&
        clip.readyState >= 1 &&
        !clip.paused &&
        !clip.error;
      if (playing && clip) {
        const nearEnd = clip.currentTime >= clip.duration - 0.05;
        if (videoTime > clip.duration * 0.5 && clip.currentTime < 0.2) done = true;
        done = done || (nearEnd && videoTime > 0);
        videoTime = clip.currentTime;
        t = Math.min(1, clip.currentTime / clip.duration);
      } else {
        t = Math.min(1, (now - progressStart) / SLIDE_MS);
        done = t >= 1;
      }
      nav.querySelector<HTMLElement>('.arrow-dot.is-on')?.style.setProperty('--nav-progress', t.toFixed(3));
      if (done) {
        showSlide(slide + 1);
        return;
      }
      progressFrame = requestAnimationFrame(tick);
    };
    progressFrame = requestAnimationFrame(tick);
  };

  const startAutoplay = () => {
    if (reduce) return;
    const node = screen();
    if (!node || node.kind !== 'gallery' || galleryPageCount(node) < 2) return;
    if (nav.dataset.screen === 'shop') return;
    autoplay = true;
    progressStart = performance.now();
    wakeProgress();
  };

  let sideFades: Animation[] = [];
  const fadeSideArrows = (hide: boolean, instant = false) => {
    const sides = [...nav.querySelectorAll<HTMLElement>('[data-dir="left"], [data-dir="right"]')];
    const from = sides.map((el) => getComputedStyle(el).opacity);
    sideFades.forEach((anim) => anim.cancel());
    sideFades = [];
    nav.classList.toggle('is-scatter-focus', hide);
    if (instant || reduce) return;
    sideFades = sides.map((el, i) =>
      el.animate([{ opacity: from[i] }, { opacity: hide ? 0 : 1 }], {
        duration: cssMs('--dur-nav', 500),
        easing: cssEase('--ease-nav'),
      }),
    );
  };

  // Lift a scatter tile between the back control and the project pill.
  const focusTile = (tile: HTMLElement) => {
    const board = scatterEl();
    if (!board || scatterFocused(board)) return;
    const pad = phone() ? 20 : 48;
    const box = board.getBoundingClientRect();
    const back = nav.querySelector<HTMLElement>('[data-dir="up"]');
    const pill = nav.querySelector<HTMLElement>('[data-nav-project]');
    const above = back && !back.hidden ? back.getBoundingClientRect().bottom + pad : -Infinity;
    const below = pill && !pill.hidden ? pill.getBoundingClientRect().top - pad : Infinity;
    const top = Math.max(box.top + pad, above);
    const bottom = Math.min(box.bottom - pad, below);
    const resume = autoplay;
    focusScatterTile(
      board,
      tile,
      { left: box.left + pad, top, width: box.width - pad * 2, height: bottom - top },
      (instant) => {
        fadeSideArrows(false, instant);
        if (resume) startAutoplay();
      },
    );
    if (!scatterFocused(board)) return;
    stopAutoplay();
    fadeSideArrows(true);
  };

  const controlSize = () => {
    const n = parseFloat(getComputedStyle(nav).getPropertyValue('--arrow-control'));
    return Number.isFinite(n) ? Math.round(n) : 64;
  };

  const frameFor = (width: number, height: number, scatter = false) => {
    const host = nav.getBoundingClientRect();
    const margin = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--margin')) || 20;
    const pad = phone() ? 20 : 48;
    if (scatter) {
      // Keep in step with the inline early paint in ArrowNav.astro.
      // Phone: full-bleed board; the packer carves chrome holes so tiles go
      // around back / L-R / pill. Desktop keeps clear bands for chrome.
      const nextWidth = Math.max(1, Math.round(host.width - 2 * pad));
      const nextHeight = phone()
        ? Math.max(1, Math.round(host.height - 16))
        : Math.max(1, Math.round(host.height - (controlSize() + 56) * 2));
      const left = Math.round(host.left + (host.width - nextWidth) / 2);
      const top = Math.round(host.top + (host.height - nextHeight) / 2);
      return { left, top, right: left + nextWidth, bottom: top + nextHeight, width: nextWidth, height: nextHeight };
    }
    const maxWidth = phone()
      ? Math.round(host.width - 2 * controlSize() - 2 * margin)
      : Math.round(Math.min(720, host.width * 0.62));
    const maxHeight = Math.round(Math.min(host.height * 0.62, host.height - controlSize() * 2));
    const ratio = width > 0 && height > 0 ? width / height : 1.6;
    let nextWidth = Math.max(1, maxWidth);
    let nextHeight = Math.max(1, Math.round(nextWidth / ratio));
    if (maxHeight > 0 && nextHeight > maxHeight) {
      nextHeight = maxHeight;
      nextWidth = Math.max(1, Math.round(nextHeight * ratio));
    }
    const left = Math.round(host.left + (host.width - nextWidth) / 2);
    const top = Math.round(host.top + (host.height - nextHeight) / 2);
    return { left, top, right: left + nextWidth, bottom: top + nextHeight, width: nextWidth, height: nextHeight };
  };

  const restingFrame = () => {
    if (scatterOn()) return frameFor(16, 10, true);
    const item = currentItem();
    return frameFor(item?.width || 16, item?.height || 10);
  };

  let frameWatch = 0;
  let flightLock = false;
  const fitGallery = (item: { width: number; height: number }, morph: boolean) => {
    if (full || scrubLock) return;
    if (flightLock && morph) return;
    const gallery = galleryEl();
    const box = frameFor(item.width, item.height, scatterOn());
    const jump = !morph || reduce || full || flightLock;
    if (jump) gallery.style.transition = 'none';
    gallery.style.width = `${box.width}px`;
    gallery.style.height = `${box.height}px`;
    if (jump) {
      gallery.getBoundingClientRect();
      gallery.style.transition = '';
    }
    if (frameWatch) cancelAnimationFrame(frameWatch);
    if (!jump && !full) {
      const start = performance.now();
      const tick = () => {
        frameWatch = 0;
        if (nav.dataset.kind !== 'gallery' || full || flightLock) return;
        placeGalleryArrows();
        placeCaption();
        if (performance.now() - start < moveMs() + 50) frameWatch = requestAnimationFrame(tick);
      };
      frameWatch = requestAnimationFrame(tick);
    }
  };

  // Phone: FLIP chrome to its new pin so page changes do not teleport controls.
  // Longer than a nav hop, with --ease-out, so it settles under tile pop-in
  // instead of snapping with the snappier nav curve.
  const glideChrome = (
    el: HTMLElement,
    before: DOMRect | undefined,
    { center = false }: { center?: boolean } = {},
  ) => {
    if (!before || reduce || !phone() || flightLock || el.hidden) return;
    // Cancel first so the next rect is the true resting pin, not mid-transform.
    el.getAnimations().forEach((anim) => anim.cancel());
    const next = el.getBoundingClientRect();
    const dx = Math.round(before.left - next.left);
    const dy = Math.round(before.top - next.top);
    if (!dx && !dy) return;
    const from = center
      ? `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
      : `translate(${dx}px, ${dy}px)`;
    const to = center ? 'translate(-50%, -50%)' : 'translate(0px, 0px)';
    const move = el.animate([{ transform: from }, { transform: to }], {
      duration: Math.round(moveMs() * 1.5),
      easing: cssEase('--ease-out'),
      fill: 'both',
    });
    move.finished
      .finally(() => {
        move.cancel();
      })
      .catch(() => {});
  };

  const placeGalleryArrows = (
    frame: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null = null,
    force = false,
    { glide = true }: { glide?: boolean } = {},
  ) => {
    const left = nav.querySelector<HTMLElement>('[data-dir="left"]')!;
    const right = nav.querySelector<HTMLElement>('[data-dir="right"]')!;
    const back = nav.querySelector<HTMLElement>('[data-dir="up"]')!;
    if (nav.dataset.kind !== 'gallery') {
      clearPin(left);
      clearPin(right);
      clearPin(back);
      return;
    }
    if (flightLock && !force) return;
    // Skip FLIP after travel settle: flight restore already landed the controls.
    const before = glide
      ? new Map(
          [left, right, back].filter((el) => !el.hidden).map((el) => [el, el.getBoundingClientRect()] as const),
        )
      : new Map<HTMLElement, DOMRect>();
    // Scatter / fullscreen: pin chrome a fixed pad from the viewport edge.
    // Inset galleries keep the older gap-centering around the media box.
    const scatter = scatterOn();
    const edges = nav.classList.contains('is-full') || scatter;
    const view = visibleRect();
    const box = edges && !scatter
      ? view
      : frame
        ?? (nav.classList.contains('is-cover')
          ? restingFrame()
          : nav.querySelector<HTMLElement>('[data-nav-gallery]')!.getBoundingClientRect());
    const size = controlSize();
    const pad = phone() ? 20 : 48;
    const shopDesk = !phone() && (nav.dataset.screen === 'shop' || nav.dataset.closing === 'shop');
    // On a phone the shop arrows sit in the caption row with the product pill.
    const caption = nav.querySelector<HTMLElement>('[data-nav-caption]');
    const pill = caption?.querySelector<HTMLElement>('[data-nav-project]:not([hidden]), [data-nav-buy]:not([hidden])');
    const row = pill ?? (caption && !caption.hidden ? caption : null);
    const rowMid = row ? row.getBoundingClientRect() : null;
    const shopCaption = nav.dataset.screen === 'shop' || nav.dataset.closing === 'shop';
    const pillShown =
      !!pill &&
      !!caption &&
      !caption.hidden &&
      (shopCaption || getComputedStyle(caption).opacity !== '0') &&
      !!rowMid &&
      rowMid.width > 0;
    const y = edges
      ? Math.round(
          (phone() && !scatter && rowMid && rowMid.height > 0
            ? rowMid.top + rowMid.height / 2
            : view.top + view.height / 2) - size / 2,
        )
      : Math.round(box.top + box.height / 2 - size / 2);
    const inGap = (start: number, end: number, fallback: number) => {
      const room = end - start;
      return room < size ? fallback : Math.round(start + (room - size) / 2);
    };
    let leftX = edges
      ? view.left + pad
      : Math.round(view.left + (box.left - view.left) / 2 - size / 2);
    let rightX = edges
      ? Math.round(view.right - pad - size)
      : Math.round(box.right + (view.right - box.right) / 2 - size / 2);
    if (shopDesk && edges) {
      leftX = Math.round(view.left + view.width * 0.13 - size / 2);
      rightX = Math.round(view.right - view.width * 0.13 - size / 2);
    }
    if (phone() && edges && !scatter && pillShown && rowMid) {
      leftX = inGap(view.left, rowMid.left, leftX);
      rightX = inGap(rowMid.right, view.right, rightX);
    }
    const spots: [HTMLElement, number][] = [
      [left, leftX],
      [right, rightX],
    ];
    for (const [el, x] of spots) {
      el.style.position = 'fixed';
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.margin = '0';
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.transform = 'none';
    }
    const above = Math.round((nav.clientHeight - box.height) / 4);
    back.style.position = edges ? 'fixed' : 'absolute';
    back.style.left = edges ? `${Math.round(view.left + (view.width - size) / 2)}px` : `${Math.round(nav.clientWidth / 2 - size / 2)}px`;
    back.style.right = 'auto';
    back.style.bottom = 'auto';
    // Scatter and fullscreen: fixed top inset. Inset galleries sit above the box.
    back.style.top = edges
      ? `${view.top + pad}px`
      : `${Math.round(above - size / 2)}px`;
    back.style.width = `${size}px`;
    back.style.height = `${size}px`;
    back.style.transform = 'none';
    if (glide) for (const el of [left, right, back]) glideChrome(el, before.get(el));
  };

  const resetCover = () => {
    nav.classList.remove('is-full', 'is-cover', 'is-zoom');
    delete nav.dataset.closing;
    const gallery = galleryEl();
    gallery.style.position = '';
    gallery.style.left = '';
    gallery.style.top = '';
    gallery.style.right = '';
    gallery.style.bottom = '';
    gallery.style.width = '';
    gallery.style.height = '';
    gallery.style.margin = '';
    gallery.style.transform = '';
    gallery.style.aspectRatio = '';
    gallery.style.borderRadius = '';
    gallery.style.clipPath = '';
    gallery.style.transition = '';
    paintShopNumber(null);
  };

  const dropFull = (keepChrome = false) => {
    full = false;
    fullGen += 1;
    const gallery = galleryEl();
    gallery.getAnimations().forEach((anim) => anim.cancel());
    if (keepChrome) {
      // Keep the cover geometry on the gallery so it shrinks out of the full
      // bleed, but hand the controls back to their landing look straight away.
      nav.classList.remove('is-full', 'is-zoom');
      gallery.style.clipPath = '';
      gallery.style.transition = '';
      return;
    }
    resetCover();
    paintShopNumber(null);
  };

  const setFull = (open: boolean) => {
    if (screen()?.kind !== 'gallery' || open === full) return;
    const gallery = galleryEl();
    gallery.style.transition = 'none';
    const radius = getComputedStyle(document.documentElement).getPropertyValue('--radius').trim() || '31px';
    const buttons = (['left', 'right', 'up'] as const).map((dir) => nav.querySelector<HTMLElement>(`[data-dir="${dir}"]`)!);
    const before = new Map(buttons.filter((el) => !el.hidden).map((el) => [el, el.getBoundingClientRect()]));
    const current = gallery.getBoundingClientRect();
    const rest = restingFrame();
    buttons.forEach((el) => el.getAnimations().forEach((anim) => anim.cancel()));
    full = open;
    const gen = ++fullGen;
    const clearBox = () => {
      gallery.style.position = '';
      gallery.style.left = '';
      gallery.style.top = '';
      gallery.style.right = '';
      gallery.style.bottom = '';
      gallery.style.width = '';
      gallery.style.height = '';
      gallery.style.margin = '';
      gallery.style.transform = '';
      gallery.style.aspectRatio = '';
      gallery.style.borderRadius = '';
    };
    const pin = (rect: { left: number; top: number; width: number; height: number }, curve: string) => {
      gallery.getAnimations().forEach((anim) => anim.cancel());
      gallery.style.position = 'fixed';
      gallery.style.left = `${Math.round(rect.left)}px`;
      gallery.style.top = `${Math.round(rect.top)}px`;
      gallery.style.right = 'auto';
      gallery.style.bottom = 'auto';
      gallery.style.width = `${Math.round(rect.width)}px`;
      gallery.style.height = `${Math.round(rect.height)}px`;
      gallery.style.margin = '0';
      gallery.style.transform = 'none';
      gallery.style.aspectRatio = 'auto';
      gallery.style.borderRadius = curve;
    };
    if (reduce) {
      nav.classList.toggle('is-cover', open);
      nav.classList.toggle('is-full', open);
      nav.classList.remove('is-zoom');
      clearBox();
      if (scatterOn()) fitGallery({ width: 16, height: 10 }, false);
      else {
        const current = currentItem();
        if (current) fitGallery(current, false);
      }
      placeGalleryArrows();
      return;
    }
    pin(current, open ? radius : '0px');
    nav.classList.toggle('is-full', open);
    nav.classList.add('is-zoom');
    if (!open) nav.classList.remove('is-cover');
    const ease = cssEase('--ease-nav');
    const view = visibleRect();
    const target = open
      ? { left: view.left, top: view.top, width: view.width, height: view.height, borderRadius: '0px' }
      : { left: rest.left, top: rest.top, width: rest.width, height: rest.height, borderRadius: radius };
    const anim = gallery.animate(
      [
        {
          left: `${Math.round(current.left)}px`,
          top: `${Math.round(current.top)}px`,
          width: `${Math.round(current.width)}px`,
          height: `${Math.round(current.height)}px`,
          borderRadius: open ? radius : '0px',
        },
        {
          left: `${target.left}px`,
          top: `${target.top}px`,
          width: `${target.width}px`,
          height: `${target.height}px`,
          borderRadius: target.borderRadius,
        },
      ],
      { duration: moveMs(), easing: ease, fill: 'both' },
    );
    anim.finished.finally(() => {
      if (gen !== fullGen) return;
      if (full) nav.classList.add('is-cover');
      else {
        gallery.style.left = `${rest.left}px`;
        gallery.style.top = `${rest.top}px`;
        gallery.style.width = `${rest.width}px`;
        gallery.style.height = `${rest.height}px`;
        gallery.style.borderRadius = radius;
      }
      anim.cancel();
      clearBox();
      nav.classList.remove('is-zoom');
      if (!full) {
        buttons.forEach((el) => el.getAnimations().forEach((item) => item.cancel()));
        if (scatterOn()) fitGallery({ width: 16, height: 10 }, false);
        else {
          const current = currentItem();
          if (current) fitGallery(current, false);
        }
        placeGalleryArrows();
      }
    }).catch(() => {});
    placeGalleryArrows(open ? null : rest);
    before.forEach((rect, el) => {
      const next = el.getBoundingClientRect();
      const dx = Math.round(rect.left - next.left);
      const dy = Math.round(rect.top - next.top);
      if (!dx && !dy) return;
      const move = el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }],
        { duration: moveMs(), easing: ease, fill: 'both' },
      );
      move.finished.finally(() => {
        if (gen !== fullGen) return;
        move.cancel();
      }).catch(() => {});
    });
  };

  const hubPoint = () => {
    const slot = nav.querySelector<HTMLElement>('.arrow-slot')!.getBoundingClientRect();
    return { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 };
  };

  const faceEl = () => nav.querySelector<HTMLElement>('[data-nav-face]')!;
  const galleryEl = () => nav.querySelector<HTMLElement>('[data-nav-gallery]')!;

  const placeCopy = () => {
    const copy = nav.querySelector<HTMLElement>('[data-nav-copy]')!;
    const back = nav.querySelector<HTMLElement>('[data-dir="up"]')!;
    copy.style.transform = '';
    const origin = document.documentElement.hasAttribute('data-app-inset')
      ? nav.getBoundingClientRect().top
      : 0;
    const faceTop = faceEl().getBoundingClientRect().top;
    const limit = back.hidden ? faceTop : back.getBoundingClientRect().top;
    copy.style.top = `${Math.round((limit - origin) / 2)}px`;
  };

  const resetScatterDots = () => {
    const dots = nav.querySelector<HTMLElement>('[data-nav-dots]');
    if (!dots) return;
    dots.style.position = '';
    dots.style.left = '';
    dots.style.right = '';
    dots.style.top = '';
    dots.style.bottom = '';
    dots.style.transform = '';
    dots.style.margin = '';
  };

  const placeCaption = ({ glide = true }: { glide?: boolean } = {}) => {
    const gallery = galleryEl();
    const caption = nav.querySelector<HTMLElement>('[data-nav-caption]')!;
    if (gallery.hidden) return;
    if (full) {
      caption.style.top = '';
      resetScatterDots();
      return;
    }
    const before = glide && !caption.hidden ? caption.getBoundingClientRect() : undefined;
    if (scatterOn()) {
      // Fixed edge insets: dots near the bottom, pill a set gap above them.
      const box = gallery.getBoundingClientRect();
      const navBox = nav.getBoundingClientRect();
      const size = controlSize();
      const pageBottom = nav.clientHeight;
      const edge = phone() ? 16 : 15;
      const dotsMid = pageBottom - edge;
      const pillMid = dotsMid - Math.round(size * 0.9);
      caption.style.top = `${Math.round(pillMid)}px`;
      const galleryTop = box.top - navBox.top;
      const dots = dotsEl();
      dots.style.position = 'absolute';
      dots.style.left = '50%';
      dots.style.right = 'auto';
      dots.style.top = `${Math.round(dotsMid - galleryTop)}px`;
      dots.style.bottom = 'auto';
      dots.style.transform = 'translate(-50%, -50%)';
      dots.style.margin = '0';
      if (glide) glideChrome(caption, before, { center: true });
      return;
    }
    resetScatterDots();
    const height = gallery.offsetHeight;
    const bottom = nav.clientHeight / 2 + height / 2;
    caption.style.top = `${Math.round((bottom + nav.clientHeight) / 2)}px`;
    if (glide) glideChrome(caption, before, { center: true });
  };

  const fadeLines = (target: ParentNode) => fadeLinesDom(target, moveMs());
  const ghostBox = (el: HTMLElement) => ghostBoxDom(nav, el, moveMs());

  let galleryMaskOpen: boolean | null = null;

  const dropFlights = () => {
    nav.querySelectorAll('.arrow-flight').forEach((el) => el.remove());
    document.querySelectorAll('.arrow-copy-ghost').forEach((el) => el.remove());
    flights().forEach((el) => restoreFlightHome(el));
    nav.querySelectorAll('.arrow-clip-plane').forEach((el) => el.remove());
    faceEl().getAnimations().forEach((anim) => anim.cancel());
    galleryEl().getAnimations().forEach((anim) => anim.cancel());
    clearGalleryMask(galleryEl());
    galleryMaskOpen = null;
  };

  const growGallery = (
    open: boolean,
    fromT: number | null,
    locked?: { width: number; height: number } | null,
    fromFull = false,
  ) => {
    const gallery = galleryEl();
    const genAt = generation;
    gallery.hidden = false;
    clearGalleryMask(gallery);
    const faceScale = faceEl().querySelector<HTMLElement>('.arrow-face-scale');
    const faceVar = parseFloat(getComputedStyle(nav).getPropertyValue('--arrow-face'));
    const faceW = Math.round(
      faceScale?.getBoundingClientRect().width ||
        faceEl().getBoundingClientRect().width ||
        (Number.isFinite(faceVar) ? faceVar : 0) ||
        controlSize(),
    );
    const gw = Math.max(1, Math.round(locked?.width || gallery.offsetWidth || 1));
    const gh = Math.max(1, Math.round(locked?.height || gallery.offsetHeight || 1));
    // Hold the settled box still. Size must not ease under the mask.
    gallery.style.transition = 'none';
    gallery.style.width = `${gw}px`;
    gallery.style.height = `${gh}px`;
    gallery.style.aspectRatio = 'auto';
    gallery.getBoundingClientRect();
    const insetX = Math.max(0, (gw - faceW) / 2);
    const insetY = Math.max(0, (gh - faceW) / 2);
    const faceR = faceW / 2;
    const fullR =
      fromFull && !open
        ? 0
        : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gallery-radius')) || 48;
    const maskAt = (t: number) => {
      const u = Math.min(1, Math.max(0, t));
      const x = Math.round(insetX * (1 - u));
      const y = Math.round(insetY * (1 - u));
      const r = Math.round(faceR + (fullR - faceR) * u);
      return `inset(${y}px ${x}px ${y}px ${x}px round ${r}px)`;
    };
    const start = fromT == null ? (open ? 0 : 1) : Math.min(1, Math.max(0, fromT));
    const end = open ? 1 : 0;
    galleryMaskOpen = open;
    const anim = gallery.animate(
      [
        { clipPath: maskAt(start), opacity: 1 },
        { clipPath: maskAt(end), opacity: open ? 1 : 0 },
      ],
      {
        duration: moveMs(),
        easing: cssEase('--ease-nav'),
        fill: 'both',
      },
    );
    anim.finished.finally(() => {
      if (genAt !== generation) return;
      if (!open && nav.dataset.kind !== 'gallery') gallery.hidden = true;
      anim.cancel();
      clearGalleryMask(gallery);
      if (!open) {
        gallery.style.width = '';
        gallery.style.height = '';
        gallery.style.aspectRatio = '';
        gallery.style.transition = '';
        if (fromFull) resetCover();
        else if (nav.dataset.kind !== 'gallery') {
          // Scatter close: drop the board only after it has masked away.
          clearGalleryMedia();
        }
      }
      galleryMaskOpen = null;
      if (open) gallery.hidden = false;
    });
  };

  let holdTimer = 0;
  let flipping = false;
  let holdPointer = 0;
  let holdTarget: HTMLElement | null = null;
  const SCROLL_SLIDE_PX = 80;
  const SCROLL_IDLE_MS = 480;
  const SCROLL_MAX_STEPS = 8;
  let scrollCarry = 0;
  let scrollIdle = 0;
  let scrubbing = false;
  let scrubPointer = 0;

  const canFlip = (dir: Dir) => screen()?.kind === 'gallery' && (dir === 'left' || dir === 'right');

  const clearScrollFlip = (resume: boolean) => {
    scrollCarry = 0;
    if (scrollIdle) window.clearTimeout(scrollIdle);
    scrollIdle = 0;
    if (resume) startAutoplay();
  };

  const scrubEl = () => nav.querySelector<HTMLElement>('[data-nav-scrub]');
  const dotsEl = () => nav.querySelector<HTMLElement>('[data-nav-dots]')!;
  let scrubTrackCount = 0;

  const scrubProgress = (clientX: number) => {
    const node = screen();
    const count = galleryPageCount(node);
    if (!node || node.kind !== 'gallery' || count < 2) return { count: 0, t: 0, index: slide, indexF: slide };
    const dots = Array.from(dotsEl().children) as HTMLElement[];
    const first = dots[0]?.getBoundingClientRect();
    const last = dots[dots.length - 1]?.getBoundingClientRect();
    const left = first?.left ?? 0;
    const width = first && last ? last.right - first.left : 0;
    if (width <= 0) return { count, t: 0, index: slide, indexF: slide };
    const t = Math.min(1, Math.max(0, (clientX - left) / width));
    const indexF = t * (count - 1);
    const index = Math.min(count - 1, Math.max(0, Math.round(indexF)));
    return { count, t, index, indexF };
  };

  const ensureScrubTrack = (count: number) => {
    const track = scrubEl()?.querySelector<HTMLElement>('[data-nav-scrub-track]');
    if (!track) return null;
    if (scrubTrackCount === count && track.childElementCount === count) return track;
    scrubTrackCount = count;
    track.replaceChildren(
      ...Array.from({ length: count }, (_, i) => {
        const el = document.createElement('span');
        el.className = 'arrow-scrub-num';
        el.textContent = String(i + 1);
        return el;
      }),
    );
    return track;
  };

  const markHoverDot = (index: number) => {
    Array.from(dotsEl().children).forEach((el, i) => {
      el.classList.toggle('is-hover', i === index && !el.classList.contains('is-on'));
    });
  };

  const paintScrubHud = (
    clientX: number,
    progress: { count: number; index: number; indexF: number } = scrubProgress(clientX),
  ) => {
    const hud = scrubEl();
    if (!hud) return;
    const { count, index, indexF } = progress;
    if (count < 2) return;
    const track = ensureScrubTrack(count);
    if (!track) return;
    const gallery = galleryEl().getBoundingClientRect();
    const hudW = hud.offsetWidth || 120;
    const localX = Math.min(gallery.width - hudW / 2, Math.max(hudW / 2, clientX - gallery.left));
    hud.style.left = `${Math.round(gallery.left + localX)}px`;
    if (nav.classList.contains('is-full') || nav.classList.contains('is-cover')) {
      hud.style.top = '';
      hud.style.bottom = '';
    } else {
      const gap = parseFloat(getComputedStyle(hud).getPropertyValue('--space-xs')) || 15;
      const hudH = hud.offsetHeight || 0;
      hud.style.bottom = 'auto';
      hud.style.top = `${Math.round(gallery.bottom - gap - hudH)}px`;
    }
    const slot =
      track.firstElementChild instanceof HTMLElement
        ? track.firstElementChild.offsetWidth
        : 40;
    const windowEl = hud.querySelector<HTMLElement>('.arrow-scrub-window');
    const winW = windowEl?.clientWidth || slot * 3;
    const tx = Math.round(winW / 2 - (indexF * slot + slot / 2));
    track.style.transform = `translate3d(${tx}px, 0, 0)`;
    track.querySelectorAll<HTMLElement>('.arrow-scrub-num').forEach((el, i) => {
      el.classList.toggle('is-on', i === index);
    });
  };

  const indexFromScrubX = (clientX: number) => scrubProgress(clientX).index;

  const resetScrubHud = () => {
    const hud = scrubEl();
    if (!hud) return;
    hud.hidden = true;
    hud.style.left = '';
    hud.style.top = '';
    hud.style.bottom = '';
    const track = hud.querySelector<HTMLElement>('[data-nav-scrub-track]');
    if (track) track.style.transform = '';
    markHoverDot(-1);
  };

  const endScrub = (resume: boolean) => {
    if (!scrubbing) return;
    scrubbing = false;
    scrubPointer = 0;
    scrubLock = false;
    nav.classList.remove('is-scrubbing');
    resetScrubHud();
    if (!full) {
      if (scatterOn()) {
        fitGallery({ width: 16, height: 10 }, true);
        const page = currentPage();
        if (page) paintScatterPage(page.slug);
      } else {
        const item = currentItem();
        if (item) fitGallery(item, true);
      }
      placeGalleryArrows();
      placeCaption();
    }
    if (resume) startAutoplay();
  };

  const scrubTo = (clientX: number) => {
    paintScrubHud(clientX);
    const next = indexFromScrubX(clientX);
    if (next === slide) return;
    showSlide(next);
    playSelectSound();
  };

  const hoverFine = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
  let hoveringDots = false;

  const hoverProgress = (clientX: number) => {
    const centres = Array.from(dotsEl().children).map((el) => {
      const box = (el as HTMLElement).getBoundingClientRect();
      return box.left + box.width / 2;
    });
    const count = centres.length;
    if (count < 2) return { count, index: slide, indexF: slide };
    if (clientX <= centres[0]) return { count, index: 0, indexF: 0 };
    if (clientX >= centres[count - 1]) return { count, index: count - 1, indexF: count - 1 };
    let i = 0;
    while (i < count - 2 && clientX > centres[i + 1]) i += 1;
    const span = centres[i + 1] - centres[i];
    const indexF = span > 0 ? i + (clientX - centres[i]) / span : i;
    return { count, index: Math.min(count - 1, Math.round(indexF)), indexF };
  };

  const openHoverHud = (clientX: number) => {
    const node = screen();
    const hud = scrubEl();
    if (!hud || !node || node.kind !== 'gallery' || galleryPageCount(node) < 2) return;
    hud.hidden = false;
    const progress = hoverProgress(clientX);
    paintScrubHud(clientX, progress);
    markHoverDot(progress.index);
  };

  const closeHoverHud = (resume: boolean) => {
    if (!hoveringDots) return;
    hoveringDots = false;
    if (!scrubbing) resetScrubHud();
    if (resume) startAutoplay();
  };

  const releasePointer = () => {
    if (holdTarget && holdPointer) {
      try {
        holdTarget.releasePointerCapture(holdPointer);
      } catch {
      }
    }
    holdPointer = 0;
    holdTarget = null;
  };

  const stopHold = (resume: boolean) => {
    if (holdTimer) window.clearTimeout(holdTimer);
    holdTimer = 0;
    flipping = false;
    if (resume) startAutoplay();
  };

  const abandonHold = () => {
    endScrub(false);
    if (!pressFrom) return;
    stopHold(false);
    releasePointer();
    setPressed(null, null);
  };

  const startHold = (dir: Dir) => {
    if (!canFlip(dir)) return false;
    clearScrollFlip(false);
    stopAutoplay();
    const step = () => {
      showSlide(slide + (dir === 'right' ? 1 : -1));
      playSelectSound();
    };
    step();
    const holdFast = 80;
    let wait = 480;
    const tick = () => {
      if (!canFlip(dir)) {
        stopHold(false);
        return;
      }
      step();
      wait = Math.max(holdFast, Math.round(wait * 0.78));
      holdTimer = window.setTimeout(tick, wait);
    };
    flipping = true;
    holdTimer = window.setTimeout(tick, wait);
    return true;
  };

  const stopSpeakAnim = () => {
    speakAnims.forEach((anim) => anim.cancel());
    speakAnims = [];
    const link = nav.querySelector<HTMLElement>('.arrow-speak-link');
    if (!link) return;
    link.style.opacity = '';
    link.style.transform = '';
    link.style.willChange = '';
    link.querySelectorAll<HTMLElement>('.arrow-speak-name, .arrow-speak-now').forEach((el) => {
      el.style.opacity = '';
    });
    link.parentElement?.classList.remove('is-speak-anim');
  };

  const playSpeak = (leaving: boolean, gen: number) => {
    const wrap = nav.querySelector<HTMLElement>('.arrow-speak');
    const link = nav.querySelector<HTMLElement>('.arrow-speak-link');
    const face = faceEl();
    if (!wrap || !link || !face) return;
    stopSpeakAnim();
    wrap.hidden = false;
    repaintSpeakBubble(nav);
    const ease = cssEase('--ease-nav');
    const linkRect = link.getBoundingClientRect();
    const faceRect = face.getBoundingClientRect();
    const gap = Math.max(0, Math.round(linkRect.top - faceRect.bottom));
    const tuck = Math.round(linkRect.height) + gap;
    const galleryLeave = leaving && nav.dataset.kind === 'gallery';
    // Departing pills fade over 0.7 of the travel with ease-nav. The bubble
    // uses that same fade, so it stays with Web and 3D. A gallery leave
    // matches the face fade instead.
    const leaveMs = galleryLeave ? Math.round(moveMs() * 0.45) : Math.round(moveMs() * 0.7);
    const leaveEase = galleryLeave ? cssEase('--ease-out') : ease;
    link.style.willChange = leaving ? 'opacity' : 'transform, opacity';
    link.style.opacity = leaving ? '1' : '0';
    const fade = link.animate(
      [{ opacity: leaving ? 1 : 0 }, { opacity: leaving ? 0 : 1 }],
      {
        duration: leaving ? leaveMs : moveMs(),
        easing: leaving ? leaveEase : ease,
        fill: 'both',
      },
    );
    if (leaving) {
      link.style.transform = '';
      speakAnims = [fade];
      // The shape stays with the pills. The words leave first, before Contact
      // is readable in the same spot.
      if (!galleryLeave) {
        const words = [...link.querySelectorAll<HTMLElement>('.arrow-speak-name, .arrow-speak-now')];
        const wordFade = words.map((el) =>
          el.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: cssMs('--dur-menu'),
            easing: cssEase('--ease-out'),
            fill: 'both',
          }),
        );
        speakAnims = [fade, ...wordFade];
      }
    } else {
      wrap.classList.add('is-speak-anim');
      link.style.transform = `translateY(${-tuck}px)`;
      const slide = link.animate(
        [{ transform: `translateY(${-tuck}px)` }, { transform: 'translateY(0px)' }],
        { duration: moveMs(), easing: ease, fill: 'both' },
      );
      speakAnims = [slide, fade];
    }
    Promise.all(speakAnims.map((anim) => anim.finished))
      .then(() => {
        if (gen !== generation) return;
        if (!leaving) {
          stopSpeakAnim();
          return;
        }
        speakHold = false;
        nav.classList.remove('is-speak-hold');
        wrap.hidden = nav.dataset.screen !== 'digital';
        stopSpeakAnim();
      })
      .catch(() => {});
  };

  const travel = (id: string, push: boolean, opts?: { back?: boolean }) => {
    if (id === screenId || (id !== 'landing' && !nodes.has(id))) return;
    if (intro.isPlaying()) intro.end();
    // Back slot replaces the paired transition for this travel only.
    if (opts?.back && backOwnsTransition()) clearBackSkip();
    else void playUiSound('transition');
    // Release before cloning flights so a pressed scale does not ride the ghost.
    setPressed(null, null);
    nav.querySelectorAll('.is-pressed').forEach((el) => {
      el.classList.remove('is-pressed');
      el.removeAttribute('aria-pressed');
    });
    const wasGallery = nav.dataset.kind === 'gallery';
    const closeBox = wasGallery ? { width: galleryEl().offsetWidth, height: galleryEl().offsetHeight } : null;
    const closingFull = full && !reduce && wasGallery;
    if (full) dropFull(closingFull);
    const gen = ++generation;
    stopSpeakAnim();
    speakHold = false;
    nav.classList.remove('is-speak-hold');
    clearScrollFlip(false);
    stopHold(false);
    endScrub(false);
    closeHoverHud(false);
    stopAutoplay();
    const ease = cssEase('--ease-nav');
    const slot = nav.querySelector<HTMLElement>('.arrow-slot')!;
    const slotBefore = slot.getBoundingClientRect();
    let fromMask: number | null = null;
    const maskAnim = galleryEl().getAnimations()[0];
    if (maskAnim && galleryMaskOpen != null) {
      const progress = maskAnim.effect?.getComputedTiming().progress;
      if (progress != null && Number.isFinite(progress)) {
        fromMask = galleryMaskOpen ? progress : 1 - progress;
      }
    }
    const oldState = new Map<string, { rect: DOMRect; label: string; mode: string; clone: HTMLElement; opacity: number }>();
    flights()
      .filter((el) => !el.hidden && !el.closest('[hidden]'))
      .forEach((el) => {
        const clone = el.cloneNode(true) as HTMLElement;
        const shape = getComputedStyle(el);
        const opacity = Number(shape.opacity);
        clone.classList.add('arrow-flight');
        clone.classList.remove('is-pressed');
        clone.removeAttribute('data-nav-flight');
        clone.removeAttribute('data-dir');
        clone.dataset.ghostDir = el.dataset.dir || '';
        clone.removeAttribute('aria-pressed');
        clone.setAttribute('aria-hidden', 'true');
        // Press shrink must not ride the ghost for the whole travel.
        clone.style.scale = '1';
        clone.tabIndex = -1;
        clone.inert = true;
        clone.style.boxSizing = 'border-box';
        clone.style.padding = shape.padding;
        clone.style.borderRadius = shape.borderRadius;
        oldState.set(el.dataset.dir || '', {
          rect: el.getBoundingClientRect(),
          label: (el.querySelector('[data-nav-label]')?.textContent ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
          mode: el.dataset.mode || '',
          clone,
          opacity: Number.isFinite(opacity) ? opacity : 1,
        });
      });
    dropFlights();

    const copy = nav.querySelector<HTMLElement>('[data-nav-copy]')!;
    const caption = nav.querySelector<HTMLElement>('[data-nav-caption]')!;
    if (!reduce && !copy.hidden) ghostBox(copy);
    if (!reduce && !caption.hidden) ghostBox(caption);

    applyCopy(id);
    const fromId = screenId;
    const wasLanding = screenId === 'landing';
    screenId = id;
    if (!reduce && fromId === 'digital' && id !== 'digital') {
      speakHold = true;
      nav.classList.add('is-speak-hold');
    }
    paintChrome(id);
    warmRoutes(id);
    if (wasLanding !== (id === 'landing')) intro.fadeHint(id === 'landing');
    window.scrollTo(0, 0);
    const enteringGallery = !wasGallery && nav.dataset.kind === 'gallery';
    const outward = depthOf(id) > depthOf(fromId);
    const nowGallery = nav.dataset.kind === 'gallery';
    const closingGallery = wasGallery && !nowGallery;
    // Animated close keeps the live board in its settled box and masks away.
    // resetCover / hidden would resize or blank it for a frame first.
    if (!nowGallery && !closingFull && !(closingGallery && !reduce)) resetCover();
    if (!nowGallery && closingFull && fromId === 'shop') nav.dataset.closing = 'shop';
    if (closingGallery && !reduce && closeBox) {
      const gallery = galleryEl();
      gallery.hidden = false;
      gallery.style.transition = 'none';
      gallery.style.width = `${closeBox.width}px`;
      gallery.style.height = `${closeBox.height}px`;
      gallery.style.aspectRatio = 'auto';
    }
    if (!nowGallery) {
      const proj = nav.querySelector<HTMLElement>('[data-nav-project]');
      if (proj) {
        proj.removeAttribute('data-nav-flight');
        proj.removeAttribute('data-dir');
      }
    }
    if (nowGallery && screen()?.full) {
      full = true;
      nav.classList.add('is-full', 'is-cover');
    }
    let pendingGallerySlide = false;
    if (!reduce) flightLock = true;
    if (nowGallery) {
      if (enteringGallery) {
        clearGalleryMedia();
        galleryEl().hidden = false;
        galleryEl().style.opacity = '1';
        const face = faceEl();
        face.getAnimations().forEach((a) => a.cancel());
        if (!reduce) {
          face.hidden = false;
          const fade = face.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: Math.round(moveMs() * 0.45),
            easing: cssEase('--ease-out'),
            fill: 'both',
          });
          fade.finished
            .finally(() => {
              if (gen !== generation) return;
              face.hidden = true;
              fade.cancel();
            })
            .catch(() => {});
        } else {
          face.hidden = true;
        }
        // growGallery is the open motion; do not also run the page-flip tile intro.
        scatterQuiet = true;
        showSlide(0, false);
      } else if (wasGallery) {
        pendingGallerySlide = true;
      } else {
        clearGalleryMedia();
        scatterQuiet = true;
        showSlide(0, false);
      }
    } else if (wasGallery && !reduce) {
      const face = faceEl();
      face.getAnimations().forEach((a) => a.cancel());
      face.hidden = false;
      const fade = face.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: moveMs(),
        easing: cssEase('--ease-nav'),
        fill: 'both',
      });
      fade.finished
        .finally(() => {
          if (gen !== generation) return;
          fade.cancel();
        })
        .catch(() => {});
    }
    placeCopy();
    placeCaption();
    placeGalleryArrows(null, true);
    if (!reduce && nowGallery !== wasGallery) {
      growGallery(nowGallery, fromMask, nowGallery ? null : closeBox, !nowGallery && closingFull);
    }

    const route = nodes.get(id)?.href;
    const landed = () => {
      if (gen !== generation || !route) return;
      leaveForRoute(id, route);
    };
    if (route) push = false;

    if (reduce) {
      flightLock = false;
      if (pendingGallerySlide) {
        clearGalleryMedia();
        showSlide(0, false);
      }
      flights().forEach((el) => restoreFlightHome(el));
      placeGalleryArrows();
      startAutoplay();
      if (push) history.pushState({ arrow: id }, '', id === 'landing' ? location.pathname + location.search : `#${id}`);
      landed();
      return;
    }

    const slotNow = slot.getBoundingClientRect();
    const shiftX = slotNow.left - slotBefore.left;
    const shiftY = slotNow.top - slotBefore.top;
    if (shiftX || shiftY) {
      oldState.forEach((prev) => {
        prev.rect = new DOMRect(prev.rect.left + shiftX, prev.rect.top + shiftY, prev.rect.width, prev.rect.height);
      });
    }
    const hub = hubPoint();
    const shifted = (from: DOMRect, to: DOMRect) =>
      Math.abs(from.left + from.width / 2 - (to.left + to.width / 2)) > 4 ||
      Math.abs(from.top + from.height / 2 - (to.top + to.height / 2)) > 4;
    const arriving = flights().filter((el) => !el.hidden && !el.closest('[hidden]'));
    const placed = arriving.map((el) => {
      const rect = el.getBoundingClientRect();
      const prev = oldState.get(el.dataset.dir || '');
      const label = (el.querySelector('[data-nav-label]')?.textContent ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
      const identity = !!prev && prev.mode === (el.dataset.mode || '') && prev.label === label;
      const moved = !!prev && identity && shifted(prev.rect, rect);
      const same = identity && !moved;
      return { el, rect, prev, same, moved };
    });
    const verticalDir = (dir: string) => dir === 'up' || dir === 'down';
    const far = Math.max(window.innerWidth, window.innerHeight) * 2;
    const planes = new Map<string, HTMLElement>();
    const shopFlight = id === 'shop' || fromId === 'shop';
    const planeFor = (dir: string) => {
      let plane = planes.get(dir);
      if (plane) return plane;
      plane = document.createElement('div');
      plane.className = 'arrow-clip-plane';
      plane.setAttribute('aria-hidden', 'true');
      plane.style.position = 'absolute';
      plane.style.overflow = shopFlight ? 'visible' : 'hidden';
      plane.style.pointerEvents = 'none';
      plane.style.zIndex = '6';
      plane.style.margin = '0';
      if (dir === 'right') {
        plane.style.left = `${Math.round(hub.x - slotNow.left)}px`;
        plane.style.top = `${Math.round(hub.y - far - slotNow.top)}px`;
        plane.style.width = `${Math.round(far)}px`;
        plane.style.height = `${Math.round(far * 2)}px`;
      } else if (dir === 'left') {
        plane.style.left = `${Math.round(hub.x - far - slotNow.left)}px`;
        plane.style.top = `${Math.round(hub.y - far - slotNow.top)}px`;
        plane.style.width = `${Math.round(far)}px`;
        plane.style.height = `${Math.round(far * 2)}px`;
      } else if (dir === 'down') {
        plane.style.left = `${Math.round(hub.x - far - slotNow.left)}px`;
        plane.style.top = `${Math.round(hub.y - slotNow.top)}px`;
        plane.style.width = `${Math.round(far * 2)}px`;
        plane.style.height = `${Math.round(far)}px`;
      } else {
        plane.style.left = `${Math.round(hub.x - far - slotNow.left)}px`;
        plane.style.top = `${Math.round(hub.y - far - slotNow.top)}px`;
        plane.style.width = `${Math.round(far * 2)}px`;
        plane.style.height = `${Math.round(far)}px`;
      }
      slot.append(plane);
      planes.set(dir, plane);
      return plane;
    };
    const pinInPlane = (el: HTMLElement, rect: DOMRect, plane: HTMLElement) => {
      if (el.hasAttribute('data-nav-flight') && !flightHomes.has(el) && el.parentNode) {
        flightHomes.set(el, { parent: el.parentNode, next: el.nextSibling });
      }
      const origin = plane.getBoundingClientRect();
      el.style.position = 'absolute';
      el.style.left = `${Math.round(rect.left - origin.left)}px`;
      el.style.top = `${Math.round(rect.top - origin.top)}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.margin = '0';
      el.style.width = `${Math.round(rect.width)}px`;
      el.style.height = `${Math.round(rect.height)}px`;
      el.style.transform = 'none';
      plane.append(el);
    };
    const horizontal = (dir: string) => dir === 'left' || dir === 'right';
    const pairMove = (dir: string, lead: DOMRect, dest: DOMRect) => {
      const motion = (outward ? 1 : -1) * (dir === 'left' || dir === 'up' ? -1 : 1);
      const startLeft = horizontal(dir) ? (motion > 0 ? lead.left - gap - dest.width : lead.right + gap) : dest.left;
      const startTop = horizontal(dir) ? dest.top : motion > 0 ? lead.top - gap - dest.height : lead.bottom + gap;
      return {
        x: horizontal(dir) ? Math.round(dest.left - startLeft) : 0,
        y: horizontal(dir) ? 0 : Math.round(dest.top - startTop),
      };
    };
    const hideMove = (dir: string, rect: DOMRect) => {
      if (dir === 'right') return { x: Math.round(hub.x - rect.right), y: 0 };
      if (dir === 'left') return { x: Math.round(hub.x - rect.left), y: 0 };
      if (dir === 'down') return { x: 0, y: Math.round(hub.y - rect.bottom) };
      return { x: 0, y: Math.round(hub.y - rect.top) };
    };
    const further = (hide: { x: number; y: number }, arrive: { x: number; y: number }) => ({
      x: hide.x === 0 ? 0 : hide.x < 0 ? Math.min(hide.x, arrive.x) : Math.max(hide.x, arrive.x),
      y: hide.y === 0 ? 0 : hide.y < 0 ? Math.min(hide.y, arrive.y) : Math.max(hide.y, arrive.y),
    });
    const departMove = (dir: string, prev: { rect: DOMRect }, arrival: { rect: DOMRect } | undefined) => {
      if (!arrival) {
        if (!outward) return hideMove(dir, prev.rect);
        const sign = dir === 'left' || dir === 'up' ? -1 : 1;
        const dist = Math.round((horizontal(dir) ? prev.rect.width : prev.rect.height) + gap);
        return horizontal(dir) ? { x: sign * dist, y: 0 } : { x: 0, y: sign * dist };
      }
      const arrive = pairMove(dir, prev.rect, arrival.rect);
      return outward ? arrive : further(hideMove(dir, prev.rect), arrive);
    };
    const flightDone: Promise<unknown>[] = [];
    if (!reduce && id === 'digital' && fromId !== 'digital') playSpeak(false, gen);
    if (!reduce && speakHold) playSpeak(true, gen);
    if (!reduce) {
      oldState.forEach((prev, dir) => {
        const stay = placed.find((item) => item.el.dataset.dir === dir && (item.same || item.moved));
        if (stay) return;
        const arrival = placed.find((item) => item.el.dataset.dir === dir && !item.same && !item.moved);
        const clone = prev.clone;
        clone.style.opacity = String(prev.opacity);
        clone.style.zIndex = '';
        clone.style.clipPath = '';
        pinInPlane(clone, prev.rect, planeFor(dir));
        const move = departMove(dir, prev, arrival);
        clone.style.willChange = 'transform, opacity';
        const motion = clone.animate(
          [{ transform: 'translate(0px, 0px)' }, { transform: `translate(${move.x}px, ${move.y}px)` }],
          { duration: moveMs(), easing: ease, fill: 'both' },
        );
        clone.animate([{ opacity: prev.opacity }, { opacity: 0 }], {
          duration: Math.round(moveMs() * 0.7),
          easing: ease,
          fill: 'forwards',
        });
        flightDone.push(
          motion.finished
            .finally(() => clone.remove())
            .catch(() => {}),
        );
      });
    }
    const anims = placed.filter((item) => !item.same).map(({ el, rect, prev, moved }) => {
      const dir = el.dataset.dir || '';
      const vertical = verticalDir(dir);
      let dx = 0;
      let dy = 0;
      if (moved && prev) {
        const destCx = rect.left + rect.width / 2;
        const destCy = rect.top + rect.height / 2;
        dx = vertical ? 0 : Math.round(prev.rect.left + prev.rect.width / 2 - destCx);
        dy = vertical ? Math.round(prev.rect.top + prev.rect.height / 2 - destCy) : 0;
      } else if (prev) {
        const arrive = pairMove(dir, prev.rect, rect);
        dx = -arrive.x;
        dy = -arrive.y;
      } else {
        const destCx = rect.left + rect.width / 2;
        const destCy = rect.top + rect.height / 2;
        dx = Math.round((vertical ? destCx : hub.x) - destCx);
        dy = Math.round((vertical ? hub.y : destCy) - destCy);
      }
      pinInPlane(el, rect, planeFor(dir));
      el.style.zIndex = dir === 'up' ? '6' : '1';
      el.style.willChange = 'transform, opacity';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      el.style.opacity = moved ? '1' : '0';
      const anim = el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, opacity: moved ? 1 : 0 },
          { transform: 'translate(0px, 0px)', opacity: 1 },
        ],
        { duration: moveMs(), easing: ease, fill: 'both' },
      );
      const done = anim.finished.finally(() => {
        if (gen !== generation) return;
        if (nav.dataset.kind === 'gallery' && dir !== 'down') {
          anim.cancel();
          el.style.opacity = '';
          el.style.zIndex = '';
          el.style.willChange = '';
          el.style.transform = 'none';
        } else {
          restoreFlightHome(el);
        }
      });
      flightDone.push(done.catch(() => {}));
      return done.catch(() => {});
    });

    fadeLines(nav);
    Promise.all(flightDone.length ? flightDone : anims).finally(() => {
      if (gen !== generation) return;
      if (nav.dataset.kind === 'gallery') {
        // clearPin via restoreFlightHome — plane-absolute left/top must not
        // survive reinsert into the nav (that reads as an off-screen hop).
        flights().forEach((el) => restoreFlightHome(el));
      }
      planes.forEach((plane) => plane.remove());
      flightLock = false;
      if (pendingGallerySlide) {
        clearGalleryMedia();
        showSlide(0, false);
      }
      if (nav.dataset.kind === 'gallery') faceEl().hidden = true;
      if (nav.dataset.kind === 'gallery') {
        if (scatterOn()) {
          // Jump size + quiet repaint, then pin chrome with no FLIP. A morph
          // watch or glide here replayed the travel as an off-screen hop.
          fitGallery({ width: 16, height: 10 }, false);
          const page = currentPage();
          if (page) paintScatterPage(page.slug, false);
        } else {
          const current = currentItem();
          const clip = galleryEl().querySelector('video');
          const sized =
            clip && !clip.hidden && clip.videoWidth
              ? { width: clip.videoWidth, height: clip.videoHeight }
              : current;
          if (sized) fitGallery(sized, true);
        }
      }
      // Restore cleared pin styles after flight reinsert; do not FLIP.
      placeCaption({ glide: false });
      placeGalleryArrows(null, true, { glide: false });
      startAutoplay();
      landed();
    });

    if (push) history.pushState({ arrow: id }, '', id === 'landing' ? location.pathname + location.search : `#${id}`);
  };

  const activate = (dir: Dir, from: 'key' | 'pointer' | null = pressFrom) => {
    const node = screen();
    const backHref = nav.dataset.backHref;
    if (dir === 'up' && backHref && (full || screenId === start)) {
      armBackTransitionSuppress();
      routeAfterSnick(backHref);
      return;
    }
    if (node?.kind === 'gallery' && (dir === 'left' || dir === 'right')) {
      showSlide(slide + (dir === 'right' ? 1 : -1));
      return;
    }
    if (dir === 'down' && node?.kind === 'gallery') {
      const link = nav.querySelector<HTMLAnchorElement>('[data-nav-project]');
      if (link && !link.hidden) {
        if (link.href) warmDestination(link.href);
        if (link.dataset.return) sessionStorage.setItem('arrow-return', '1');
        link.click();
        return;
      }
    }
    if (dir === 'down' && screenId === 'digital') {
      if (from === 'key') nav.querySelector<HTMLAnchorElement>('.arrow-speak-link')?.click();
      return;
    }
    if (dir === 'up' && full) {
      if (node?.full) travel(node.parent === 'landing' ? 'landing' : node.parent, true, { back: true });
      else setFull(false);
      return;
    }
    if (dir === 'up' && node) {
      travel(node.parent === 'landing' ? 'landing' : node.parent, true, { back: true });
      return;
    }
    const next = child(screenId, dir);
    if (!next) return;
    // Key releases clear `pressFrom` before activate runs, so the source has to
    // be passed in. Pointer already gets a native click on the Contact pill.
    if (next.kind === 'contact') {
      if (from === 'key') nav.querySelector<HTMLElement>(`[data-dir="${dir}"]`)?.click();
      return;
    }
    if (next.href && !tree.nodes.some((node) => node.parent === next.id)) {
      routeAfterSnick(next.href);
      return;
    }
    travel(next.id, true);
  };

  const onGalleryWheel = (event: WheelEvent) => {
    if (intro.isOn() || pressFrom) return;
    if (event.ctrlKey || event.metaKey) return;
    if (isTypingTarget(event.target)) return;
    if (document.documentElement.classList.contains('is-contact-open')) return;
    const node = screen();
    if (!node || node.kind !== 'gallery' || galleryPageCount(node) < 2) return;
    const delta = wheelPixels(event);
    if (!delta) return;
    event.preventDefault();
    if (scatterFocused(scatterEl())) return;
    stopAutoplay();
    if (scrollIdle) window.clearTimeout(scrollIdle);
    scrollIdle = window.setTimeout(() => clearScrollFlip(true), SCROLL_IDLE_MS);
    if (scrollCarry && Math.sign(scrollCarry) !== Math.sign(delta)) scrollCarry = 0;
    scrollCarry += delta;
    let steps = 0;
    while (Math.abs(scrollCarry) >= SCROLL_SLIDE_PX && steps < SCROLL_MAX_STEPS) {
      const dir = scrollCarry > 0 ? 1 : -1;
      scrollCarry -= dir * SCROLL_SLIDE_PX;
      showSlide(slide + dir);
      playSelectSound();
      steps += 1;
    }
  };

  const setPressed = (el: HTMLElement | null, from: 'key' | 'pointer' | null, key = '') => {
    pressed?.classList.remove('is-pressed');
    pressed?.removeAttribute('aria-pressed');
    pressed = el;
    pressFrom = el ? from : null;
    pressKey = el ? key : '';
    if (!el) return;
    el.classList.add('is-pressed');
    el.setAttribute('aria-pressed', 'true');
  };

  nav.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const project = (event.target as Element).closest<HTMLAnchorElement>('[data-nav-project]');
    if (project && !project.hidden && nav.contains(project) && !intro.isOn()) {
      // Last chance to decode the project entry paint before the work-frame morph.
      if (project.href) warmDestination(project.href);
      playSnick();
      return;
    }
    const speak = (event.target as Element).closest<HTMLElement>('.arrow-speak-link');
    if (speak && nav.contains(speak) && !intro.isOn()) {
      playSnick();
      return;
    }
    const button = (event.target as Element).closest<HTMLElement>('[data-dir]');
    if (!button || button.hidden || intro.isOn() || !nav.contains(button)) return;
    setPressed(button, 'pointer', '');
    try {
      button.setPointerCapture(event.pointerId);
      holdPointer = event.pointerId;
      holdTarget = button;
    } catch {
      holdPointer = event.pointerId;
      holdTarget = button;
    }
    const dir = button.dataset.dir as Dir;
    if (!startHold(dir)) {
      // Landing up is Shop (mode=text). Only mode=back is the back control.
      if (dir === 'up' && button.dataset.mode === 'back') playBackSound();
      else playSnick();
    }
  });

  const onPointerEnd = (event: PointerEvent, cancelled: boolean) => {
    if (pressFrom !== 'pointer' || !pressed) return;
    if (holdPointer && event.pointerId !== holdPointer) return;
    const button = pressed;
    const dir = button.dataset.dir as Dir;
    const from = pressFrom;
    const releasedOn = (event.target as Element | null)?.closest?.('[data-dir]') === button;
    const wasFlip = flipping;
    stopHold(cancelled ? false : wasFlip);
    setPressed(null, null);
    releasePointer();
    if (!cancelled && !wasFlip && releasedOn) activate(dir, from);
  };

  window.addEventListener('pointerup', (event) => onPointerEnd(event, false), true);
  window.addEventListener('pointercancel', (event) => onPointerEnd(event, true), true);
  nav.addEventListener('lostpointercapture', (event) => onPointerEnd(event, true));
  window.addEventListener('blur', abandonHold);
  window.addEventListener('pagehide', abandonHold);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') abandonHold();
  });

  const keyDir: Record<string, Dir> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
    Escape: 'up',
    Backspace: 'up',
  };

  const backKey = (key: string) => key === 'Escape' || key === 'Backspace';

  window.addEventListener('wheel', onGalleryWheel, { passive: false });

  let shopPriceData: Parameters<typeof applyPrices>[0] = null;
  let shopPriceStarted = false;
  const paintShopPrice = () => {
    if (shopPriceData) applyPrices(shopPriceData);
  };
  const loadShopPrices = () => {
    if (shopPriceStarted || nav.dataset.screen !== 'shop') return;
    shopPriceStarted = true;
    fetch('/api/shop/stock', { signal: AbortSignal.timeout(4000) })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || data.error) return;
        shopPriceData = data;
        paintShopPrice();
      })
      .catch(() => {});
  };

  galleryEl().addEventListener('click', (event) => {
    if (intro.isOn() || screen()?.kind !== 'gallery') return;
    if (scrubbing) return;
    const target = event.target as Element | null;
    if (target?.closest?.('[data-nav-dots], [data-nav-scrub]')) return;
    if (nav.dataset.screen === 'shop') {
      const link = nav.querySelector<HTMLAnchorElement>('[data-nav-project]');
      if (link && !link.hidden) link.click();
      return;
    }
    // Scatter board is the view; no zoom. Tiles lift on their own (below).
    if (scatterOn()) return;
    if (screen()?.full) return;
    setFull(!full);
  });

  nav.addEventListener('click', (event) => {
    if (intro.isOn() || scrubbing || !scatterOn()) return;
    const board = scatterEl();
    if (!board) return;
    const target = event.target as Element | null;
    if (scatterFocused(board)) {
      if (target?.closest?.('[data-dir], [data-nav-project], [data-nav-dots], [data-nav-scrub]')) return;
      blurScatterFocus(board);
      return;
    }
    const tile = target?.closest?.<HTMLElement>('.arrow-scatter-tile');
    if (tile && board.contains(tile)) focusTile(tile);
  });

  dotsEl().addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (intro.isOn() || scrubbing || pressFrom) return;
    if (!phone()) return;
    const node = screen();
    if (!node || node.kind !== 'gallery' || galleryPageCount(node) < 2) return;
    event.preventDefault();
    event.stopPropagation();
    clearScrollFlip(false);
    stopHold(false);
    stopAutoplay();
    scrubbing = true;
    scrubPointer = event.pointerId;
    scrubLock = true;
    nav.classList.add('is-scrubbing');
    const hud = scrubEl();
    if (hud) hud.hidden = false;
    try {
      dotsEl().setPointerCapture(event.pointerId);
    } catch {
    }
    scrubTo(event.clientX);
  });

  const onScrubMove = (event: PointerEvent) => {
    if (!scrubbing || event.pointerId !== scrubPointer) return;
    event.preventDefault();
    scrubTo(event.clientX);
  };

  const onScrubEnd = (event: PointerEvent) => {
    if (!scrubbing || event.pointerId !== scrubPointer) return;
    try {
      if (dotsEl().hasPointerCapture(event.pointerId)) dotsEl().releasePointerCapture(event.pointerId);
    } catch {
    }
    endScrub(true);
  };

  dotsEl().addEventListener('pointermove', onScrubMove);
  dotsEl().addEventListener('pointerup', onScrubEnd);
  dotsEl().addEventListener('pointercancel', onScrubEnd);
  dotsEl().addEventListener('lostpointercapture', (event) => {
    if (!scrubbing || event.pointerId !== scrubPointer) return;
    endScrub(true);
  });

  dotsEl().addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse' || scrubbing || phone() || !hoverFine()) return;
    const node = screen();
    if (!node || node.kind !== 'gallery' || galleryPageCount(node) < 2) return;
    hoveringDots = true;
    stopAutoplay();
    openHoverHud(event.clientX);
  });

  dotsEl().addEventListener('pointermove', (event) => {
    if (!hoveringDots || scrubbing || event.pointerType !== 'mouse') return;
    openHoverHud(event.clientX);
  });

  dotsEl().addEventListener('pointerleave', () => {
    if (scrubbing) return;
    closeHoverHud(true);
  });

  dotsEl().addEventListener('click', (event) => {
    if (phone() || scrubbing) return;
    const node = screen();
    if (!node || node.kind !== 'gallery' || galleryPageCount(node) < 2) return;
    if (!(event.target as Element | null)?.closest?.('[data-nav-dots]')) return;
    const next = hoverProgress(event.clientX).index;
    if (next !== slide) {
      showSlide(next);
      playSelectSound();
    }
    if (hoveringDots) {
      const count = galleryPageCount(screen());
      paintScrubHud(event.clientX, { count, index: next, indexF: next });
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.altKey || event.ctrlKey) return;
    if (isTypingTarget(event.target)) return;
    if (document.documentElement.classList.contains('is-contact-open')) return;
    if (scatterOn() && scatterFocused(scatterEl())) {
      // Down still opens the project. The rest put the tile back, or wait.
      if (['Escape', 'Backspace', 'ArrowUp', ' ', 'Enter'].includes(event.key)) {
        event.preventDefault();
        if (!event.repeat) blurScatterFocus(scatterEl());
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        return;
      }
    }
    if ((event.key === ' ' || event.key === 'Enter') && screen()?.kind === 'gallery') {
      event.preventDefault();
      if (event.repeat || intro.isOn() || pressFrom) return;
      if (scatterOn()) return;
      if (screen()?.full) return;
      setFull(!full);
      return;
    }
    const dir = keyDir[event.key];
    if (!dir) return;
    if (backKey(event.key) && !screen()) {
      if (event.key === 'Backspace') event.preventDefault();
      return;
    }
    event.preventDefault();
    if (intro.isPlaying()) intro.end();
    if (event.repeat || intro.isOn() || pressFrom) return;
    const projectLink = nav.querySelector<HTMLElement>('[data-nav-project]');
    const speak = nav.querySelector<HTMLElement>('.arrow-speak-link');
    const button =
      dir === 'down' && screenId === 'digital' && speak
        ? speak
        : dir === 'down' && screen()?.kind === 'gallery' && projectLink && !projectLink.hidden
          ? projectLink
          : nav.querySelector<HTMLElement>(`[data-dir="${dir}"]`);
    if (!button || button.hidden) return;
    setPressed(button, 'key', event.key);
    if (backKey(event.key) || !startHold(dir)) {
      if (backKey(event.key) || (dir === 'up' && button.dataset.mode === 'back')) playBackSound();
      else playSnick();
    }
  });

  // Capture phase so press clears before any other keyup work / paint, and
  // before travel clones the control for the flight ghost.
  window.addEventListener(
    'keyup',
    (event) => {
      const dir = keyDir[event.key];
      if (!dir || pressFrom !== 'key' || !pressed || event.key !== pressKey) return;
      const from = pressFrom;
      const wasFlip = flipping;
      stopHold(wasFlip);
      setPressed(null, null);
      if (!wasFlip) activate(event.key === 'Escape' ? 'up' : dir, from);
    },
    true,
  );

  window.addEventListener('popstate', () => {
    const id = (history.state && history.state.arrow) || 'landing';
    if (id === screenId) return;
    travel(String(id), false);
  });

  const intro = createIntro({
    nav,
    reduce,
    moveMs,
    syncGlance,
    onSettledHash: () => {
      const hash = location.hash.replace('#', '');
      if (hash && nodes.has(hash)) travel(hash, false);
    },
  });

  const hash = location.hash.replace('#', '');
  const start = nav.dataset.start && nodes.has(nav.dataset.start) ? nav.dataset.start : '';
  const opened = start || (hash && nodes.has(hash) && !nodes.get(hash)?.href ? hash : 'landing');
  const keepPath = opened === 'landing' || opened === start;
  history.replaceState(
    { arrow: opened },
    '',
    keepPath ? location.pathname + location.search : `${location.pathname}${location.search}#${opened}`,
  );
  const routed = takeRoute();
  const returning = routed && opened !== 'landing' && nodes.get(routed)?.href && nodes.get(routed)?.parent === opened && isTraverse() ? routed : null;
  screenId = returning ?? opened;
  if (screenId !== 'landing') applyCopy(screenId);
  paintChrome(screenId);
  paintSpeakBubble(nav);
  if (screen()?.full) {
    full = true;
    nav.classList.add('is-full', 'is-cover');
  }
  warmRoutes(screenId);
  const restoreShopFrame = (photo: HTMLImageElement) => {
    const frame = photo.parentElement;
    if (!frame) return;
    let saved: { left: string; top: string; width: string; height: string; photoL: string; photoT: string; photoW: string; photoH: string } | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem('shop-frame') || 'null');
    } catch {
      saved = null;
    }
    if (!saved?.width || !saved.height) return;
    frame.style.position = 'absolute';
    frame.style.display = 'block';
    frame.style.overflow = 'hidden';
    frame.style.left = saved.left;
    frame.style.top = saved.top;
    frame.style.width = saved.width;
    frame.style.height = saved.height;
    photo.hidden = false;
    photo.style.opacity = '1';
    photo.style.position = 'absolute';
    photo.style.maxWidth = 'none';
    photo.style.objectFit = 'fill';
    photo.style.width = saved.photoW;
    photo.style.height = saved.photoH;
    photo.style.left = saved.photoL;
    photo.style.top = saved.photoT;
  };
  const layoutShopPhoto = () => {
    const photo = nav.querySelector<HTMLImageElement>('[data-nav-photo]');
    const frame = photo?.parentElement;
    if (!photo || !frame) return;
    const clear = () => {
      photo.style.position = '';
      photo.style.width = '';
      photo.style.height = '';
      photo.style.left = '';
      photo.style.top = '';
      photo.style.maxWidth = '';
      photo.style.objectFit = '';
      frame.style.position = '';
      frame.style.display = '';
      frame.style.overflow = '';
      frame.style.left = '';
      frame.style.top = '';
      frame.style.width = '';
      frame.style.height = '';
    };
    const item = screen()?.slides[slide];
    if (nav.dataset.screen !== 'shop' || photo.hidden || !item?.viewer) {
      clear();
      return;
    }
    const box = galleryMedia().getBoundingClientRect();
    const nw = photo.naturalWidth;
    const nh = photo.naturalHeight;
    if (!nw || !nh || !box.width || !box.height) return;
    const kind = phone() ? 'mobile' : 'desktop';
    const place = shopViewerPlace(kind, { width: nw, height: nh }, item.viewer);
    const cover = kind === 'mobile';
    // Phone starts at the cover scale. Desktop fills the height, so a tall
    // window still runs the vase to the bottom. A wide window keeps the side margins.
    let frameScale = cover
      ? Math.max(box.width / place.frame.width, box.height / place.frame.height)
      : box.height / place.frame.height;
    let frameW = Math.round(place.frame.width * frameScale);
    let frameH = Math.round(place.frame.height * frameScale);
    let frameLeft = Math.round((box.width - frameW) / 2);
    let frameTop = cover ? Math.round((box.height - frameH) / 2) : 0;
    if (cover) {
      // Resting top of the phone back button. The live rect can still be mid-glide.
      const limit = visibleRect().top + 20;
      const screen = shopMobileScreen(box, shopSlides(), limit);
      frameScale = screen.scale;
      frameW = screen.width;
      frameH = screen.height;
      frameLeft = screen.left;
      frameTop = screen.top;
    }
    frame.style.position = 'absolute';
    frame.style.display = 'block';
    frame.style.overflow = 'hidden';
    frame.style.left = `${frameLeft}px`;
    frame.style.top = `${frameTop}px`;
    frame.style.width = `${frameW}px`;
    frame.style.height = `${frameH}px`;
    photo.style.position = 'absolute';
    photo.style.maxWidth = 'none';
    photo.style.objectFit = 'fill';
    photo.style.width = `${Math.round(place.width * frameScale)}px`;
    photo.style.height = `${Math.round(place.height * frameScale)}px`;
    photo.style.left = `${Math.round(place.left * frameScale)}px`;
    photo.style.top = `${Math.round(place.top * frameScale)}px`;
    if (nav.dataset.screen === 'shop') placeGalleryArrows(null, false, { glide: false });
  };
  const shopStart = () => {
    if (opened !== 'shop') return 0;
    let slug = '';
    try {
      slug = sessionStorage.getItem('shop-slide') || '';
      sessionStorage.removeItem('shop-slide');
    } catch {
      slug = '';
    }
    if (!slug) return 0;
    const node = nodes.get('shop');
    const slides = node && node.kind === 'gallery' ? node.slides : [];
    const index = slides.findIndex((item) => item.href.includes(`/shop/${slug}/`));
    return index > 0 ? index : 0;
  };
  if (opened !== 'landing' && nodes.get(opened)?.kind === 'gallery') showSlide(shopStart(), false);
  placeCopy();
  placeCaption();
  placeGalleryArrows();
  const relayout = () => {
    const onGallery = screen()?.kind === 'gallery';
    if (onGallery && full) {
      const box = galleryEl();
      box.style.width = '';
      box.style.height = '';
      box.style.aspectRatio = '';
    }
    if (onGallery && scatterOn()) {
      if (!full) fitGallery({ width: 16, height: 10 }, false);
      const page = currentPage();
      if (page) paintScatterPage(page.slug, false);
    } else {
      const current = onGallery ? currentItem() : null;
      if (current && !full) fitGallery(current, false);
    }
    layoutShopPhoto();
    if (nav.dataset.screen === 'shop') paintShopNumber(currentItem());
    else paintShopNumber(null);
    placeCopy();
    placeCaption();
    placeGalleryArrows();
    fitProjectLink();
  };

  bindAppViewport(() => {
    if (scrollX || scrollY) window.scrollTo(0, 0);
    relayout();
  });
  window.addEventListener('resize', relayout);
  const pillResize = new ResizeObserver(() => fitProjectLink());
  pillResize.observe(nav);
  if (opened === 'landing') intro.run();
  else intro.skipImmediately();
  const flyHome = (to: string) => {
    requestAnimationFrame(() => requestAnimationFrame(() => travel(to, false)));
  };
  if (returning) flyHome(opened);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    takeRoute();
    const node = screen();
    if (!node?.href) return;
    const state = history.state && history.state.arrow;
    flyHome(typeof state === 'string' && nodes.has(state) && !nodes.get(state)?.href ? state : node.parent);
  });
  document.fonts?.ready.then(() => {
    fitProjectLink();
    if (nav.dataset.screen === 'shop') {
      paintShopNumber(currentItem());
      placeGalleryArrows(null, false, { glide: false });
    }
  });
}
