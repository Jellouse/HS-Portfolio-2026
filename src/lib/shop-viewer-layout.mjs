// Where the uncropped vase sits inside the shop frame.
// Desktop lines the top of the picture up and puts the top face on one line.
// A phone lines the bottom of the picture up and puts the top face on one line.
// `smaller` lifts the phone line so that vase reads a little shorter.
// The same numbers build the cropped frames in scripts/shop-viewer-crops.mjs.

export const SHOP_FRAMES = {
  desktop: { width: 2880, height: 1800 },
  mobile: { width: 1170, height: 2085 },
};

const LINES = {
  desktop: { top: 15.38 / 425, face: 289.66 / 425 },
  mobile: { bottom: 787 / 993, face: 458.41 / 993 },
};

/** Mobile top-face line, as a fraction of the shop frame height. */
export const SHOP_MOBILE_FACE = LINES.mobile.face;
const SMALLER = 0.02;

/**
 * Place the shared phone frame on the screen.
 * Cover scale is the starting size. A phone taller than 9:16 lifts that
 * frame so the shorter flowers still meet the digits. If that lift would
 * push the tallest flower above `limit` (the back button), the frame
 * scales down, never below the width fit, and the tallest flower sits on
 * that limit. Every product uses the same scale and the same offset.
 *
 * @param {{ width: number, height: number }} box
 * @param {{ width: number, height: number, viewer: { x: number, y: number, smaller?: boolean } }[]} slides
 * @param {number} limit screen y the tallest flower top may not cross
 */
export function shopMobileScreen(box, slides, limit) {
  const frame = SHOP_FRAMES.mobile;
  const widthScale = box.width / frame.width;
  const coverScale = Math.max(widthScale, box.height / frame.height);
  const tops = [];
  for (const slide of slides) {
    if (!slide?.viewer || !slide.width || !slide.height) continue;
    tops.push(shopViewerPlace('mobile', { width: slide.width, height: slide.height }, slide.viewer).top);
  }
  const tallest = tops.length ? Math.min(...tops) : 0;
  const lowest = tops.length ? Math.max(...tops) : 0;

  const placeAt = (scale, top) => {
    const width = Math.round(frame.width * scale);
    const height = Math.round(frame.height * scale);
    return {
      scale,
      left: Math.round((box.width - width) / 2),
      top,
      width,
      height,
    };
  };

  const coverHeight = Math.round(frame.height * coverScale);
  let coverTop = Math.round((box.height - coverHeight) / 2);
  const extra = box.height - (box.width * 16) / 9;
  if (extra > 0) coverTop -= Math.round(extra * SHOP_MOBILE_FACE);

  const tallestScreen = coverTop + Math.round(tallest * coverScale);
  const floor = Math.max(0, Math.round(limit));
  if (!tops.length || tallestScreen >= floor) return placeAt(coverScale, coverTop);

  const lowestScreen = coverTop + Math.round(lowest * coverScale);
  const spanNow = lowestScreen - tallestScreen;
  const spanWant = lowestScreen - floor;
  let scale = coverScale;
  if (spanNow > 0 && spanWant > 0) scale = coverScale * (spanWant / spanNow);
  scale = Math.min(coverScale, Math.max(widthScale, scale));
  const top = floor - Math.round(tallest * scale);
  return placeAt(scale, top);
}

export function shopMasterPath(id) {
  return `/src/content/products/${id}/viewer/master.webp`;
}

/**
 * @param {'desktop' | 'mobile'} kind
 * @param {{ width: number, height: number }} image
 * @param {{ x: number, y: number, smaller?: boolean }} face fractions of the image, 0 to 1
 */
export function shopViewerPlace(kind, image, face) {
  const frame = SHOP_FRAMES[kind];
  const faceX = face.x * image.width;
  const faceY = face.y * image.height;
  if (kind === 'desktop') {
    const top = LINES.desktop.top * frame.height;
    const line = LINES.desktop.face * frame.height;
    const scale = faceY > 0 ? (line - top) / faceY : 1;
    return { frame, left: frame.width / 2 - faceX * scale, top, width: image.width * scale, height: image.height * scale };
  }
  const bottom = LINES.mobile.bottom * frame.height;
  const line = LINES.mobile.face * frame.height;
  const anchorY = face.smaller ? faceY - SMALLER * image.height : faceY;
  const scale = image.height - anchorY > 0 ? (bottom - line) / (image.height - anchorY) : 1;
  const height = image.height * scale;
  return { frame, left: frame.width / 2 - faceX * scale, top: bottom - height, width: image.width * scale, height };
}
