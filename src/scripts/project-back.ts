import { bindArrowControls } from './arrow-controls';

export function initProjectBack(
  sections = false,
  options?: {
    beforeBack?: () => void | Promise<void>;
    down?: HTMLElement | null;
    left?: HTMLElement | null;
    right?: HTMLElement | null;
    horizontal?: { left: () => boolean; right: () => boolean } | null;
  },
) {
  const back = document.querySelector<HTMLAnchorElement>('[data-project-back]');
  const root = back?.parentElement;
  if (!back || !root || back.dataset.bound) return;
  back.dataset.bound = 'true';
  bindArrowControls({
    root,
    back,
    down: options?.down,
    left: options?.left,
    right: options?.right,
    horizontal: options?.horizontal,
    backMode: 'arrow-return',
    sections,
    beforeBack: options?.beforeBack,
  });
}
