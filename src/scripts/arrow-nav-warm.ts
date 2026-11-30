import type { ArrowTree } from '../lib/arrow-nav';

export type WarmItem = {
  src: string;
  mobile?: string;
  poster: string;
  blur?: string;
  kind: string;
  href?: string;
};

export function createWarmer(tree: ArrowTree, isPhone: () => boolean) {
  const warmImages = new Map<string, HTMLImageElement>();
  const warmVideos = new Map<string, HTMLVideoElement>();
  const warmedPages = new Set<string>();
  const warmedCards = new Set<string>();
  let warmIdle = 0;
  let warmGen = 0;

  const warmUrl = (src: string | undefined, priority: 'high' | 'low' | 'auto') => {
    if (!src || warmImages.has(src)) return;
    const img = new Image();
    img.decoding = 'async';
    img.fetchPriority = priority;
    img.src = src;
    img.decode().catch(() => {});
    warmImages.set(src, img);
  };

  const warmSlide = (item: WarmItem | undefined, priority: 'high' | 'low' | 'auto') => {
    if (!item?.src) return;
    if (item.blur) warmUrl(item.blur, priority === 'low' ? 'low' : 'auto');
    if (item.mobile && isPhone()) warmUrl(item.mobile, priority);
    if (item.kind === 'video') {
      if (item.poster) warmUrl(item.poster, priority);
      if (!warmVideos.has(item.src)) {
        const clip = document.createElement('video');
        clip.preload = 'auto';
        clip.muted = true;
        clip.playsInline = true;
        clip.src = item.src;
        warmVideos.set(item.src, clip);
      }
      return;
    }
    warmUrl(item.src, priority);
  };

  const warmDestination = (href: string | undefined) => {
    if (!href || warmedPages.has(href)) return;
    warmedPages.add(href);
    fetch(href)
      .then((response) => (response.ok ? response.text() : ''))
      .then((html) => {
        if (!html) return;
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const entry = doc.querySelector('.is-entry');
        if (!entry) return;
        entry.querySelectorAll('img').forEach((img) => {
          const src = img.getAttribute('src');
          if (!src) return;
          const pre = new Image();
          const srcset = img.getAttribute('srcset');
          const sizes = img.getAttribute('sizes');
          if (srcset) pre.srcset = srcset;
          if (sizes) pre.sizes = sizes;
          pre.decoding = 'async';
          pre.src = src;
          pre.decode().catch(() => {});
          warmImages.set(src, pre);
        });
        entry.querySelectorAll('video').forEach((video) => {
          const poster = video.getAttribute('poster');
          const source = video.getAttribute('data-src') || video.getAttribute('src');
          if (poster) warmSlide({ src: poster, poster: '', kind: 'image' }, 'high');
          if (source) warmSlide({ src: source, poster: poster || '', kind: 'video' }, 'auto');
        });
      })
      .catch(() => {});
  };

  const warmRoutes = (id: string) => {
    tree.nodes.forEach((node) => {
      if (node.parent !== id) return;
      if (node.href && !warmedPages.has(node.href)) {
        warmedPages.add(node.href);
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = node.href;
        document.head.append(link);
      }
      if (node.kind === 'gallery' && node.slides[0]) {
        warmSlide(node.slides[0], 'high');
        warmDestination(node.slides[0].href);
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
    const root = window as Window & { __shopWarm?: Promise<unknown> };
    root.__shopWarm = job;
    return job;
  };

  return { warmUrl, warmSlide, warmDestination, warmRoutes, warmGallery, warmShopCards, cancelWarmIdle };
}
