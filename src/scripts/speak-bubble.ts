/** One filled path for the face bubble: a pill with a smooth upward tail. */

const n = (value: number) => Math.round(value * 100) / 100;

export function speakBubblePath(width: number, height: number, caret: number) {
  const w = Math.max(width, height);
  const h = height;
  const r = h / 2;
  const top = caret;
  const bot = caret + h;
  const cx = w / 2;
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

export function repaintSpeakBubble(nav: ParentNode) {
  const bubble = nav.querySelector<HTMLElement>('.arrow-speak-bubble');
  const svg = bubble?.querySelector<SVGSVGElement>('.arrow-speak-shape');
  const path = svg?.querySelector('path');
  if (!bubble || !svg || !path) return;
  const width = bubble.offsetWidth;
  const height = bubble.offsetHeight;
  if (width < 1 || height < 1) return;
  const caret = Math.round(parseFloat(getComputedStyle(bubble).getPropertyValue('--speak-caret')) || 8);
  svg.setAttribute('viewBox', `0 0 ${width} ${height + caret}`);
  path.setAttribute('d', speakBubblePath(width, height, caret));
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
