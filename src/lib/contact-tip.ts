import { paintSpeakBubbleEl, type SpeakBubbleDir } from '../scripts/speak-bubble';

export const CONTACT_TIP_ID = 'contact-service-tip';

const MARGIN = 16;
const GAP = 8;

function whole(value: number) {
  return Math.round(value);
}

/** Place the step 1 service tooltip and paint its speech-bubble path. */
export function placeContactTip(pill: HTMLElement, bubble: HTMLElement, heading: HTMLElement | null) {
  const caret = Math.round(parseFloat(getComputedStyle(bubble).getPropertyValue('--speak-caret')) || 8);
  const radiusToken = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--radius-sm')) || 15;
  const pillBox = pill.getBoundingClientRect();
  const headBox = heading?.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pillCx = pillBox.left + pillBox.width / 2;

  let left = whole(pillCx - width / 2);
  left = Math.max(MARGIN, Math.min(left, vw - MARGIN - width));

  const belowTop = whole(pillBox.bottom + GAP + caret);
  const belowFits = belowTop + height <= vh - MARGIN;
  const aboveTop = whole(pillBox.top - GAP - caret - height);
  const clearOfHeading = !headBox || aboveTop >= headBox.bottom + GAP;
  const aboveFits = aboveTop >= MARGIN && clearOfHeading;

  // Prefer below, caret pointing up, the same way the Digital face bubble sits.
  // Flip above only when below would clip and above stays off the heading.
  const dir: SpeakBubbleDir = belowFits || !aboveFits ? 'up' : 'down';
  let top = dir === 'up' ? belowTop : aboveTop;
  if (dir === 'up') {
    top = Math.min(top, vh - MARGIN - height);
    top = Math.max(MARGIN + caret, top);
    if (headBox) top = Math.max(top, whole(headBox.bottom + GAP + caret));
  } else {
    top = Math.max(MARGIN, top);
    if (headBox) top = Math.max(top, whole(headBox.bottom + GAP));
  }

  const cx = pillCx - left;
  bubble.style.setProperty('--tip-x', `${left}px`);
  bubble.style.setProperty('--tip-y', `${top}px`);
  bubble.style.setProperty('--tip-cx', `${whole(cx)}px`);
  bubble.dataset.dir = dir;
  paintSpeakBubbleEl(bubble, {
    dir,
    cx,
    radius: Math.min(radiusToken, height / 2),
  });
  return dir;
}

export function clearContactTip(root: ParentNode | null) {
  root?.querySelectorAll<HTMLElement>('.contact-option[aria-describedby]').forEach((el) => {
    el.removeAttribute('aria-describedby');
  });
}
