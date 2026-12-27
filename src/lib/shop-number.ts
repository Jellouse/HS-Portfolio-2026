/** Giant shop-gallery numbers. Size is whole pixels, shared by every slide. */

export const SHOP_NUM_FONT = 'ABC Maxi Round';
export const SHOP_NUM_DESKTOP_SIZE = 750;
export const SHOP_NUM_DESKTOP_VH = 900;
export const SHOP_NUM_DESKTOP_INK_TOP = 27;
export const SHOP_NUM_MOBILE_WIDTH = 0.86;
export const SHOP_NUM_MOBILE_INK_TOP = 0.04;
export const SHOP_NUM_NIGHT = 0.2;

export type ShopNumberSlide = {
  shopNumber?: string;
  shopColor?: string;
  shopTracking?: number;
};

const probe = () => {
  const canvas = document.createElement('canvas');
  return canvas.getContext('2d');
};

export function shopNumberReady() {
  return !!document.fonts?.check(`700 16px "${SHOP_NUM_FONT}"`);
}

export function loadShopNumberFont() {
  if (!document.fonts?.load) return Promise.resolve();
  return document.fonts.load(`700 16px "${SHOP_NUM_FONT}"`).then(() => undefined);
}

function measure(text: string, size: number, tracking: number) {
  const ctx = probe();
  if (!ctx) return { width: text.length * size * 0.7, ascent: size * 0.72, descent: size * 0.016, left: 0, right: text.length * size * 0.7 };
  ctx.font = `700 ${size}px "${SHOP_NUM_FONT}"`;
  ctx.letterSpacing = `${tracking}em`;
  const metrics = ctx.measureText(text);
  return {
    width: metrics.width,
    ascent: metrics.actualBoundingBoxAscent,
    descent: metrics.actualBoundingBoxDescent,
    left: -metrics.actualBoundingBoxLeft,
    right: metrics.actualBoundingBoxRight,
  };
}

export function shopNumberWidth(text: string, size: number, tracking: number) {
  return measure(text, size, tracking).width;
}

export function widestShopNumber(slides: ShopNumberSlide[], size: number) {
  let widest = 0;
  for (const slide of slides) {
    const text = slide.shopNumber?.trim();
    if (!text) continue;
    widest = Math.max(widest, shopNumberWidth(text, size, slide.shopTracking ?? 0));
  }
  return widest;
}

export function shopNumberSize(view: { width: number; height: number }, phone: boolean, slides: ShopNumberSlide[]) {
  const width = Math.max(1, Math.round(view.width));
  const height = Math.max(1, Math.round(view.height));
  if (phone) {
    const target = width * SHOP_NUM_MOBILE_WIDTH;
    let size = Math.max(1, Math.round(target / 1.91));
    for (let i = 0; i < 4; i++) {
      const widest = widestShopNumber(slides, size) || size * 1.91;
      size = Math.max(1, Math.round((size * target) / widest));
    }
    return size;
  }
  let size = Math.max(1, Math.round((height * SHOP_NUM_DESKTOP_SIZE) / SHOP_NUM_DESKTOP_VH));
  const widest = widestShopNumber(slides, size);
  if (widest > width) size = Math.max(1, Math.floor((size * width) / widest));
  return size;
}

export function shopNumberInkTop(view: { width: number; height: number }, phone: boolean) {
  if (phone) {
    const frame = Math.min(view.height, (view.width * 16) / 9);
    return Math.round(frame * SHOP_NUM_MOBILE_INK_TOP);
  }
  return Math.round((view.height * SHOP_NUM_DESKTOP_INK_TOP) / SHOP_NUM_DESKTOP_VH);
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
  const ink = measure(text, size, tracking);
  const inkCenter = (ink.left + ink.right) / 2;
  const boxCenter = ink.width / 2;
  // Canvas ink sits a little left of the painted glyphs. Nudge so the number
  // stays optically centred on the vase.
  const shift = Math.round(boxCenter - inkCenter + size * 0.012);
  el.style.transform = `translateX(calc(-50% + ${shift}px))`;
  // line-height 1: the em box starts at the element top. Ink sits below that
  // by the gap from the em top to the glyph. Measured in Chromium at 0.1387em.
  const inkGap = Math.round(size * 0.1387);
  el.style.top = `${shopNumberInkTop(view, phone) - inkGap}px`;
}

export function markShopNumberFont() {
  const root = document.documentElement;
  const ready = () => root.classList.add('maxi-ready');
  if (shopNumberReady()) {
    ready();
    return;
  }
  loadShopNumberFont().then(ready).catch(ready);
}
