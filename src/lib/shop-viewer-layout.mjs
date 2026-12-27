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
