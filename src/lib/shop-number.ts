/** Giant shop-gallery numbers. Size is whole pixels, shared by every slide. */

export const SHOP_NUM_FONT = 'ABC Maxi Round';
export const SHOP_NUM_DESKTOP_SIZE = 750;
export const SHOP_NUM_DESKTOP_VH = 900;
export const SHOP_NUM_DESKTOP_INK_TOP = 27;
export const SHOP_NUM_MOBILE_WIDTH = 0.86;
export const SHOP_NUM_MOBILE_INK_TOP = 0.04;

export type ShopNumberSlide = {
  shopNumber?: string;
  shopColor?: string;
  shopTracking?: number;
};

type InkBox = { left: number; right: number; ascent: number; descent: number; width: number };

let probeEl: HTMLSpanElement | null = null;

function fontSpec(size: number) {
  return `700 ${size}px "${SHOP_NUM_FONT}"`;
}

export function shopNumberReady() {
  return !!document.fonts?.check(fontSpec(16));
}

export function loadShopNumberFont() {
  if (!document.fonts?.load) return Promise.resolve();
  return document.fonts.load(fontSpec(16)).then(() => undefined);
}

function probe() {
  if (probeEl?.isConnected) return probeEl;
  const el = document.createElement('span');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:absolute;transform:translate(-100%,-100%);visibility:hidden;white-space:nowrap;font-family:"ABC Maxi Round",sans-serif;font-weight:700;line-height:1;letter-spacing:0;';
  document.body.appendChild(el);
  probeEl = el;
  return el;
}

function domWidth(text: string, size: number, tracking: number) {
  const el = probe();
  el.style.fontSize = `${size}px`;
  el.style.letterSpacing = `${tracking}em`;
  el.textContent = text;
  return el.scrollWidth;
}

function canvasInk(text: string, size: number, tracking: number): InkBox {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const width = Math.max(8, Math.ceil(domWidth(text, size, tracking) + size));
  const height = Math.max(8, Math.ceil(size * 2));
  canvas.width = width;
  canvas.height = height;
  if (!ctx) return { left: 0, right: width, ascent: size * 0.72, descent: 0, width };
  ctx.font = fontSpec(size);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgb(0 0 0)';
  const baseline = Math.round(size * 1.4);
  let x = Math.round(size * 0.2);
  const start = x;
  const gap = tracking * size;
  for (const ch of text) {
    ctx.fillText(ch, x, baseline);
    x += ctx.measureText(ch).width + gap;
  }
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let minx = width;
  let miny = height;
  let maxx = 0;
  let maxy = 0;
  for (let y = 0; y < height; y++) {
    for (let px = 0; px < width; px++) {
      if (pixels[(y * width + px) * 4 + 3] < 24) continue;
      if (px < minx) minx = px;
      if (y < miny) miny = y;
      if (px > maxx) maxx = px;
      if (y > maxy) maxy = y;
    }
  }
  if (maxx < minx) return { left: 0, right: x - start, ascent: size * 0.72, descent: 0, width: x - start };
  return {
    left: minx - start,
    right: maxx - start,
    ascent: baseline - miny,
    descent: maxy - baseline,
    width: Math.max(1, x - start),
  };
}

export function widestShopNumber(slides: ShopNumberSlide[], size: number) {
  let widest = 0;
  for (const slide of slides) {
    const text = slide.shopNumber?.trim();
    if (!text) continue;
    widest = Math.max(widest, domWidth(text, size, slide.shopTracking ?? 0));
  }
  return widest;
}

export function shopNumberSize(view: { width: number; height: number }, phone: boolean, slides: ShopNumberSlide[]) {
  const width = Math.max(1, Math.round(view.width));
  const height = Math.max(1, Math.round(view.height));
  if (phone) {
    const target = width * SHOP_NUM_MOBILE_WIDTH;
    let size = Math.max(1, Math.round(target / 1.91));
    if (!shopNumberReady()) return size;
    for (let i = 0; i < 5; i++) {
      const widest = widestShopNumber(slides, size) || size * 1.91;
      size = Math.max(1, Math.round((size * target) / widest));
    }
    return size;
  }
  let size = Math.max(1, Math.round((height * SHOP_NUM_DESKTOP_SIZE) / SHOP_NUM_DESKTOP_VH));
  if (!shopNumberReady()) {
    const cap = Math.max(1, Math.floor(width / 1.91));
    return Math.min(size, cap);
  }
  const widest = widestShopNumber(slides, size);
  if (widest > width) size = Math.max(1, Math.floor((size * width) / widest));
  return size;
}

export function shopNumberInkTop(view: { width: number; height: number }, phone: boolean) {
  if (phone) {
    const nine = (view.width * 16) / 9;
    const frame = Math.min(view.height, nine);
    const top = Math.round(frame * SHOP_NUM_MOBILE_INK_TOP);
    const extra = view.height - nine;
    if (extra <= 0) return top;
    // A taller phone keeps the vase where main puts it. The number drops
    // by a quarter of the extra height, and never by more than 40px.
    return top + Math.min(40, Math.round(extra * 0.25));
  }
  return Math.round((view.height * SHOP_NUM_DESKTOP_INK_TOP) / SHOP_NUM_DESKTOP_VH);
}

function baselineOffset(el: HTMLElement) {
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0;overflow:hidden;';
  el.appendChild(mark);
  const top = el.getBoundingClientRect().top;
  const baseline = mark.getBoundingClientRect().top;
  mark.remove();
  return baseline - top;
}

export function layoutShopNumber(
  el: HTMLElement,
  slide: ShopNumberSlide | null | undefined,
  view: { width: number; height: number },
  phone: boolean,
  slides: ShopNumberSlide[],
) {
  const text = slide?.shopNumber?.trim() || '';
  const color = slide?.shopColor?.trim() || '';
  if (!text || !color) {
    el.hidden = true;
    el.removeAttribute('data-placed');
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = text;
  const tracking = slide?.shopTracking ?? 0;
  const size = shopNumberSize(view, phone, slides);
  el.style.fontSize = `${size}px`;
  el.style.letterSpacing = `${tracking}em`;
  el.style.setProperty('--shop-num-ink', color);
  el.style.transform = 'translateX(-50%)';
  el.style.top = '0px';
  if (!shopNumberReady()) {
    el.removeAttribute('data-placed');
    return;
  }
  const ink = canvasInk(text, size, tracking);
  const inkCenter = (ink.left + ink.right) / 2;
  const shift = Math.round(ink.width / 2 - inkCenter);
  el.style.transform = `translateX(calc(-50% + ${shift}px))`;
  const gap = baselineOffset(el) - ink.ascent;
  el.style.top = `${Math.round(shopNumberInkTop(view, phone) - gap)}px`;
  el.setAttribute('data-placed', '');
}

export function markShopNumberFont() {
  const root = document.documentElement;
  const ready = () => {
    if (shopNumberReady()) root.classList.add('maxi-ready');
  };
  if (shopNumberReady()) {
    ready();
    return;
  }
  loadShopNumberFont().then(ready).catch(() => undefined);
}
