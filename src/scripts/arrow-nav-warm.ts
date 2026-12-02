import type { ArrowTree } from '../lib/arrow-nav';

export type WarmItem = {
  src: string;
  mobile?: string;
  poster: string;
  blur?: string;
  kind: string;
  href?: string;
};

type WorkWarmRoot = Window & { __workWarm?: Promise<unknown>; __shopWarm?: Promise<unknown> };

export function createWarmer(tree: ArrowTree, isPhone: () => boolean) {
  const warmImages = new Map<string, HTMLImageElement>();
  const warmVideos = new Map<string, HTMLVideoElement>();
  const prefetchedPages = new Set<string>();
  const warmedDestinations = new Map<string, Promise<unknown>>();
  const warmedCards = new Set<string>();
  const injectedPreloads = new Set<string>();
  let warmIdle = 0;
  let warmGen = 0;

  const decodeImg = (img: HTMLImageElement) =>
    img.decode().catch(() => {
      /* broken or empty */
    });

  const warmUrl = (src: string | undefined, priority: 'high' | 'low' | 'auto') => {
    if (!src || warmImages.has(src)) return warmImages.get(src);
    const img = new Image();
    img.decoding = 'async';
    img.fetchPriority = priority;
    img.src = src;
    decodeImg(img);
    warmImages.set(src, img);
    return img;
  };

  const injectPreload = (href: string, imagesrcset?: string | null, imagesizes?: string | null) => {
    if (!href && !imagesrcset) return;
    const key = imagesrcset || href;
    if (injectedPreloads.has(key)) return;
    injectedPreloads.add(key);
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.fetchPriority = 'high';
    if (imagesrcset) {
      link.imageSrcset = imagesrcset;
      if (imagesizes) link.imageSizes = imagesizes;
      if (href) link.href = href;
    } else if (href) {
      link.href = href;
    }
    document.head.append(link);
  };

  const warmSlide = (item: WarmItem | undefined, priority: 'high' | 'low' | 'auto') => {
    if (!item?.src) return;
    if (item.blur) warmUrl(item.blur, priority === 'low' ? 'low' : 'auto');
    if (item.kind === 'video') {
      // Phone: warm the poster only. Pulling every nearby mp4 stalls tile paints.
      if (item.poster) warmUrl(item.poster, priority);
      if (isPhone()) return;
      if (!warmVideos.has(item.src)) {
        const clip = document.createElement('video');
        clip.preload = 'metadata';
        clip.muted = true;
        clip.playsInline = true;
        clip.src = item.src;
        warmVideos.set(item.src, clip);
      }
      return;
    }
    if (item.mobile && isPhone()) warmUrl(item.mobile, priority);
    else warmUrl(item.src, priority);
  };

  const warmEntryMedia = (entry: Element) => {
    const jobs: Promise<unknown>[] = [];

    entry.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      const srcset = img.getAttribute('srcset');
      const sizes = img.getAttribute('sizes');
      if (!src && !srcset) return;
      injectPreload(src, srcset, sizes);
      const pre = new Image();
      pre.decoding = 'async';
      pre.fetchPriority = 'high';
      if (srcset) pre.srcset = srcset;
      if (sizes) pre.sizes = sizes;
      if (src) pre.src = src;
      jobs.push(
        decodeImg(pre).then(() => {
          if (pre.currentSrc) warmImages.set(pre.currentSrc, pre);
          if (src) warmImages.set(src, pre);
        }),
      );
    });

    entry.querySelectorAll('video').forEach((video) => {
      const poster = video.getAttribute('poster');
      const source = video.getAttribute('data-src') || video.getAttribute('src');
      if (poster) {
        injectPreload(poster);
        const img = warmUrl(poster, 'high');
        if (img) jobs.push(decodeImg(img));
      }
      if (source) warmSlide({ src: source, poster: poster || '', kind: 'video' }, 'auto');
    });

    return Promise.all(jobs);
  };

  const warmDestination = (href: string | undefined) => {
    if (!href) return Promise.resolve();
    const hit = warmedDestinations.get(href);
    if (hit) {
      (window as WorkWarmRoot).__workWarm = hit;
      return hit;
    }
    const job = fetch(href)
      .then((response) => (response.ok ? response.text() : ''))
      .then((html) => {
        if (!html) return;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const entry = doc.querySelector('.is-entry');
        if (!entry) return;
        return warmEntryMedia(entry);
      })
      .catch(() => {
        warmedDestinations.delete(href);
      });
    warmedDestinations.set(href, job);
    (window as WorkWarmRoot).__workWarm = job;
    return job;
  };

  const warmRoutes = (id: string) => {
    tree.nodes.forEach((node) => {
      if (node.parent !== id) return;
      if (node.href && !prefetchedPages.has(node.href)) {
        prefetchedPages.add(node.href);
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = node.href;
        document.head.append(link);
      }
      if (node.kind === 'gallery') {
        if (node.pages?.[0]?.items?.[0]) {
          for (const item of node.pages[0].items) warmSlide(item, 'high');
          warmDestination(node.pages[0].href);
        } else if (node.slides[0]) {
          warmSlide(node.slides[0], 'high');
          warmDestination(node.slides[0].href);
        }
      }
    });
  };

  const cancelWarmIdle = () => {
    warmGen += 1;
    if (!warmIdle) return;
    if (typeof cancelIdleCallback === 'function') cancelIdleCallback(warmIdle);
    else clearTimeout(warmIdle);
    warmIdle = 0;
  };

  const scheduleWarmIdle = (fn: () => void) => {
    if (typeof requestIdleCallback === 'function') {
      warmIdle = requestIdleCallback(fn, { timeout: 1500 });
    } else {
      warmIdle = window.setTimeout(fn, 120) as unknown as number;
    }
  };

  const warmGallery = (slides: WarmItem[], index: number) => {
    cancelWarmIdle();
    const count = slides.length;
    if (!count) return;
    const near = new Set<number>();
    const mark = (i: number, priority: 'high' | 'low' | 'auto') => {
      const at = (i + count) % count;
      near.add(at);
      warmSlide(slides[at], priority);
      warmDestination(slides[at]?.href);
    };
    mark(index, 'high');
    if (count < 2) return;
    mark(index + 1, 'high');
    mark(index - 1, 'auto');
    if (count > 3) {
      mark(index + 2, 'auto');
      mark(index - 2, 'low');
    }
    const rest = slides.map((_, i) => i).filter((i) => !near.has(i));
    if (!rest.length) return;
    const gen = warmGen;
    let cursor = 0;
    const step = () => {
      if (gen !== warmGen) return;
      warmIdle = 0;
      const at = rest[cursor++];
      if (at == null) return;
      warmSlide(slides[at], 'low');
      if (cursor < rest.length) scheduleWarmIdle(step);
    };
    scheduleWarmIdle(step);
  };

  const warmShopCards = (href: string) => {
    if (warmedCards.has(href)) return Promise.resolve();
    warmedCards.add(href);
    const job = fetch(href)
      .then((res) => res.text())
      .then((html) => {
        const urls = new Set<string>();
        const decode = (value: string) => urls.add(value.replaceAll('&amp;', '&').replaceAll('&#38;', '&'));
        for (const chunk of html.split(/data-vt="[lr]1"/).slice(1)) {
          const img = chunk.match(/<img\b[^>]*>/);
          if (!img) continue;
          const src = img[0].match(/\ssrc="([^"]+)"/);
          const set = img[0].match(/\ssrcset="([^"]+)"/);
          if (src) decode(src[1]);
          if (set) {
            for (const part of set[1].split(',')) {
              const url = part.trim().split(/\s+/)[0];
              if (url) decode(url);
            }
          }
          const bg = chunk.match(/background-image:url\(&#34;([^"&]+)/);
          if (bg) decode(bg[1]);
        }
        return Promise.all(
          [...urls].map(
            (src) =>
              new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve(null);
                img.onerror = () => resolve(null);
                img.src = src;
              }),
          ),
        );
      })
      .catch(() => {
        warmedCards.delete(href);
      });
    (window as WorkWarmRoot).__shopWarm = job;
    return job;
  };

  return { warmUrl, warmSlide, warmDestination, warmRoutes, warmGallery, warmShopCards, cancelWarmIdle };
}
