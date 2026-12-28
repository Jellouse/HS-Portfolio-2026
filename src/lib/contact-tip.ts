import { paintSpeakBubbleEl, type SpeakBubbleDir } from '../scripts/speak-bubble';

export const CONTACT_TIP_ID = 'contact-service-tip';

const MARGIN = 16;
const GAP = 8;

type Box = { left: number; top: number; right: number; bottom: number };
type Place = 'left' | 'right' | 'below' | 'above';

function whole(value: number) {
  return Math.round(value);
}

function overlaps(a: Box, b: Box) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function inViewport(box: Box, vw: number, vh: number) {
  return box.left >= MARGIN && box.right <= vw - MARGIN && box.top >= MARGIN && box.bottom <= vh - MARGIN;
}

function caretDir(place: Place): SpeakBubbleDir {
  if (place === 'left') return 'right';
  if (place === 'right') return 'left';
  if (place === 'above') return 'down';
  return 'up';
}

function preferredPlace(service: string): Place {
  if (service === 'Retail store' || service === '3D Render') return 'left';
  if (service === '3D Printing' || service === 'Website') return 'right';
  if (service === 'Other') return 'below';
  return 'above';
}

function visualBox(place: Place, left: number, top: number, width: number, height: number, caret: number): Box {
  if (place === 'left') return { left, top, right: left + width + caret, bottom: top + height };
  if (place === 'right') return { left: left - caret, top, right: left + width, bottom: top + height };
  if (place === 'above') return { left, top, right: left + width, bottom: top + height + caret };
  return { left, top: top - caret, right: left + width, bottom: top + height };
}

function clampTop(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function shiftToClear(
  top: number,
  height: number,
  siblings: Box[],
  left: number,
  width: number,
  caret: number,
  place: Place,
  vh: number,
) {
  let next = top;
  const minTop = MARGIN;
  const maxTop = vh - MARGIN - height;
  for (let i = 0; i < 4; i++) {
    const box = visualBox(place, left, next, width, height, caret);
    const hit = siblings.find((chip) => overlaps(box, chip));
    if (!hit) break;
    const tryUp = whole(next - Math.max(1, box.bottom - (hit.top - GAP)));
    const tryDown = whole(next + Math.max(1, hit.bottom + GAP - box.top));
    if (tryUp >= minTop) next = tryUp;
    else if (tryDown <= maxTop) next = tryDown;
    else break;
  }
  return clampTop(next, minTop, maxTop);
}

function candidate(
  place: Place,
  pillBox: DOMRect,
  width: number,
  height: number,
  caret: number,
  siblings: Box[],
  vw: number,
  vh: number,
) {
  const pillCx = pillBox.left + pillBox.width / 2;
  const pillCy = pillBox.top + pillBox.height / 2;
  let left = 0;
  let top = 0;
  if (place === 'left') {
    left = whole(pillBox.left - GAP - caret - width);
    top = shiftToClear(whole(pillCy - height / 2), height, siblings, left, width, caret, place, vh);
  } else if (place === 'right') {
    left = whole(pillBox.right + GAP + caret);
    top = shiftToClear(whole(pillCy - height / 2), height, siblings, left, width, caret, place, vh);
  } else if (place === 'below') {
    left = whole(pillCx - width / 2);
    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - width));
    top = whole(pillBox.bottom + GAP + caret);
  } else {
    left = whole(pillCx - width / 2);
    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - width));
    top = whole(pillBox.top - GAP - caret - height);
  }
  const box = visualBox(place, left, top, width, height, caret);
  const clear = siblings.every((chip) => !overlaps(box, chip));
  return { place, left, top, box, ok: clear && inViewport(box, vw, vh) };
}

/** Place the step 1 service tooltip and paint its speech-bubble path. */
export function placeContactTip(pill: HTMLElement, bubble: HTMLElement, heading: HTMLElement | null) {
  bubble.style.removeProperty('--speak-caret');
  const caret = Math.round(parseFloat(getComputedStyle(bubble).getPropertyValue('--speak-caret')) || 8);
  const radiusToken = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--radius-sm')) || 15;
  const pillBox = pill.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const group = pill.closest('.contact-options');
  const siblings = [...(group?.querySelectorAll<HTMLElement>('.contact-option') ?? [])]
    .filter((el) => el !== pill)
    .map((el) => el.getBoundingClientRect());

  // Narrow screens have no room beside a pill, so stack the bubble above or below it.
  const order: Place[] =
    vw < 760
      ? ['above', 'below', 'left', 'right']
      : [preferredPlace(pill.dataset.service ?? ''), 'left', 'right', 'below', 'above'];
  const seen = new Set<Place>();
  let chosen = candidate('above', pillBox, width, height, caret, siblings, vw, vh);
  for (const place of order) {
    if (seen.has(place)) continue;
    seen.add(place);
    const next = candidate(place, pillBox, width, height, caret, siblings, vw, vh);
    if (next.ok) {
      chosen = next;
      break;
    }
  }

  let caretLen = caret;
  // Middle-row pills on a narrow screen have a row above and below them. Lift the
  // bubble above the top row (over the heading) and stretch the tail down through
  // the gap between the top-row pills so it still points at the pressed pill.
  if (vw < 760 && !chosen.ok && siblings.length) {
    const groupTop = Math.min(pillBox.top, ...siblings.map((b) => b.top));
    if (pillBox.top > groupTop + 1) {
      const top = whole(groupTop - GAP - caret - height);
      const long = whole(pillBox.top - GAP - top - height);
      let left = whole(pillBox.left + pillBox.width / 2 - width / 2);
      left = Math.max(MARGIN, Math.min(left, vw - MARGIN - width));
      if (top >= MARGIN && long > caret) {
        caretLen = long;
        chosen = { place: 'above', left, top, box: { left, top, right: left + width, bottom: top + height }, ok: true };
      }
    }
  }
  bubble.style.setProperty('--speak-caret', `${caretLen}px`);

  const dir = caretDir(chosen.place);
  const pillCx = pillBox.left + pillBox.width / 2;
  const pillCy = pillBox.top + pillBox.height / 2;
  bubble.style.setProperty('--tip-x', `${chosen.left}px`);
  bubble.style.setProperty('--tip-y', `${chosen.top}px`);
  bubble.style.setProperty('--tip-cx', `${whole(pillCx - chosen.left)}px`);
  bubble.style.setProperty('--tip-cy', `${whole(pillCy - chosen.top)}px`);
  bubble.dataset.dir = dir;
  paintSpeakBubbleEl(bubble, {
    dir,
    cx: pillCx - chosen.left,
    cy: pillCy - chosen.top,
    radius: Math.min(radiusToken, height / 2),
  });

  const headBox = heading?.getBoundingClientRect();
  const body = { left: chosen.left, top: chosen.top, right: chosen.left + width, bottom: chosen.top + height };
  heading?.classList.toggle(
    'is-tip-away',
    chosen.place === 'above' && !!headBox && (overlaps(chosen.box, headBox) || overlaps(body, headBox)),
  );
  return dir;
}

export function clearContactTip(root: ParentNode | null) {
  root?.querySelectorAll<HTMLElement>('.contact-option[aria-describedby]').forEach((el) => {
    el.removeAttribute('aria-describedby');
  });
  root?.querySelector('.contact-ask-title')?.classList.remove('is-tip-away');
}
