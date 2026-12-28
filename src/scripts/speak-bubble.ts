/** One filled path for the face bubble: a pill with a smooth upward tail. */

const n = (value: number) => Math.round(value * 100) / 100;

export type SpeakBubbleDir = 'up' | 'down' | 'left' | 'right';

export type SpeakBubbleOptions = {
  /** Caret points toward the trigger. Default `up`, matching the Digital face. */
  dir?: SpeakBubbleDir;
  /** Horizontal caret center, in bubble pixels. Defaults to the middle. */
  cx?: number;
  /** Vertical caret center, in bubble pixels. Defaults to the middle. */
  cy?: number;
  /** Corner radius. Defaults to half the height, which keeps a single-line pill. */
  radius?: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function speakBubbleUp(w: number, h: number, caret: number, r: number, cx: number) {
  const top = caret;
  const bot = caret + h;
  const half = caret >= 8 ? 8 : 6;
  const tip = 1.6;
  const shoulder = tip + caret * 0.28;
  return [
    `M ${n(r)} ${n(top)}`,
    `H ${n(cx - half)}`,
    `C ${n(cx - half)} ${n(top)} ${n(cx - 3.2)} ${n(shoulder)} ${n(cx - tip)} ${n(tip)}`,
    `Q ${n(cx)} ${n(tip - 1.2)} ${n(cx + tip)} ${n(tip)}`,
    `C ${n(cx + 3.2)} ${n(shoulder)} ${n(cx + half)} ${n(top)} ${n(cx + half)} ${n(top)}`,
    `H ${n(w - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(top + r)}`,
    `V ${n(bot - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(bot)}`,
    `H ${n(r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 0 ${n(bot - r)}`,
    `V ${n(top + r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(top)}`,
    'Z',
  ].join(' ');
}

function speakBubbleDown(w: number, h: number, caret: number, r: number, cx: number) {
  const top = 0;
  const bot = h;
  const half = caret >= 8 ? 8 : 6;
  const tip = 1.6;
  const total = h + caret;
  const tipY = total - tip;
  const peakY = total - (tip - 1.2);
  const shoulderY = total - (tip + caret * 0.28);
  return [
    `M ${n(r)} ${n(top)}`,
    `H ${n(w - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(top + r)}`,
    `V ${n(bot - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(bot)}`,
    `H ${n(cx + half)}`,
    `C ${n(cx + half)} ${n(bot)} ${n(cx + 3.2)} ${n(shoulderY)} ${n(cx + tip)} ${n(tipY)}`,
    `Q ${n(cx)} ${n(peakY)} ${n(cx - tip)} ${n(tipY)}`,
    `C ${n(cx - 3.2)} ${n(shoulderY)} ${n(cx - half)} ${n(bot)} ${n(cx - half)} ${n(bot)}`,
    `H ${n(r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 0 ${n(bot - r)}`,
    `V ${n(top + r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(top)}`,
    'Z',
  ].join(' ');
}

function speakBubbleRight(w: number, h: number, caret: number, r: number, cy: number) {
  const half = caret >= 8 ? 8 : 6;
  const tip = 1.6;
  const total = w + caret;
  const tipX = total - tip;
  const peakX = total - (tip - 1.2);
  const shoulderX = total - (tip + caret * 0.28);
  return [
    `M ${n(r)} 0`,
    `H ${n(w - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}`,
    `V ${n(cy - half)}`,
    `C ${n(w)} ${n(cy - half)} ${n(shoulderX)} ${n(cy - 3.2)} ${n(tipX)} ${n(cy - tip)}`,
    `Q ${n(peakX)} ${n(cy)} ${n(tipX)} ${n(cy + tip)}`,
    `C ${n(shoulderX)} ${n(cy + 3.2)} ${n(w)} ${n(cy + half)} ${n(w)} ${n(cy + half)}`,
    `V ${n(h - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(h)}`,
    `H ${n(r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 0 ${n(h - r)}`,
    `V ${n(r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(r)} 0`,
    'Z',
  ].join(' ');
}

function speakBubbleLeft(w: number, h: number, caret: number, r: number, cy: number) {
  const left = caret;
  const right = caret + w;
  const half = caret >= 8 ? 8 : 6;
  const tip = 1.6;
  const shoulder = tip + caret * 0.28;
  return [
    `M ${n(left + r)} 0`,
    `H ${n(right - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(right)} ${n(r)}`,
    `V ${n(h - r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(right - r)} ${n(h)}`,
    `H ${n(left + r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(left)} ${n(h - r)}`,
    `V ${n(cy + half)}`,
    `C ${n(left)} ${n(cy + half)} ${n(shoulder)} ${n(cy + 3.2)} ${n(tip)} ${n(cy + tip)}`,
    `Q ${n(tip - 1.2)} ${n(cy)} ${n(tip)} ${n(cy - tip)}`,
    `C ${n(shoulder)} ${n(cy - 3.2)} ${n(left)} ${n(cy - half)} ${n(left)} ${n(cy - half)}`,
    `V ${n(r)}`,
    `A ${n(r)} ${n(r)} 0 0 1 ${n(left + r)} 0`,
    'Z',
  ].join(' ');
}

export function speakBubblePath(width: number, height: number, caret: number, options: SpeakBubbleOptions = {}) {
  const dir = options.dir ?? 'up';
  const custom = options.dir != null || options.cx != null || options.cy != null || options.radius != null;
  const side = dir === 'left' || dir === 'right';
  const w = custom ? Math.max(width, 1) : Math.max(width, height);
  const h = height;
  const r = Math.min(options.radius ?? h / 2, h / 2, w / 2);
  const half = caret >= 8 ? 8 : 6;
  if (side) {
    const rawCy = options.cy ?? h / 2;
    const cy = clamp(rawCy, r + half, Math.max(r + half, h - r - half));
    return dir === 'left' ? speakBubbleLeft(w, h, caret, r, cy) : speakBubbleRight(w, h, caret, r, cy);
  }
  const mid = w / 2;
  const rawCx = options.cx ?? mid;
  const cx = custom ? clamp(rawCx, r + half, Math.max(r + half, w - r - half)) : mid;
  return dir === 'down' ? speakBubbleDown(w, h, caret, r, cx) : speakBubbleUp(w, h, caret, r, cx);
}

export function paintSpeakBubbleEl(bubble: HTMLElement, options: SpeakBubbleOptions = {}) {
  const svg = bubble.querySelector<SVGSVGElement>('.arrow-speak-shape');
  const path = svg?.querySelector('path');
  if (!svg || !path) return;
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  if (width < 1 || height < 1) return;
  const caret = Math.round(parseFloat(getComputedStyle(bubble).getPropertyValue('--speak-caret')) || 8);
  const dir = options.dir ?? 'up';
  if (dir === 'left' || dir === 'right') svg.setAttribute('viewBox', `0 0 ${width + caret} ${height}`);
  else svg.setAttribute('viewBox', `0 0 ${width} ${height + caret}`);
  path.setAttribute('d', speakBubblePath(width, height, caret, options));
}

export function repaintSpeakBubble(nav: ParentNode) {
  const bubble = nav.querySelector<HTMLElement>('.arrow-speak-bubble');
  if (!bubble) return;
  paintSpeakBubbleEl(bubble);
}

export function paintSpeakBubble(nav: ParentNode) {
  const bubble = nav.querySelector<HTMLElement>('.arrow-speak-bubble');
  if (!bubble) return;
  const paint = () => repaintSpeakBubble(nav);
  paint();
  const observer = new ResizeObserver(paint);
  observer.observe(bubble);
  void document.fonts?.ready.then(paint);
}
