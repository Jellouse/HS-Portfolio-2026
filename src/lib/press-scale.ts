/** Controls that shrink on press via `--press` / `.is-pressed`. */
export const PRESS_SCALE_SEL =
  '.arrow-pill, .arrow-back, .arrow-project, .arrow-flight, .arrow-speak-link, .shop-buy-button, .shop-button, .service-inquire, .contact-option';

/** Drop `.is-pressed` so the control returns to full size. */
export function clearPressScale(root: ParentNode = document) {
  root.querySelectorAll('.is-pressed').forEach((el) => {
    el.classList.remove('is-pressed');
    el.removeAttribute('aria-pressed');
  });
}

/**
 * Clear press and lock scale at 1 for the outgoing view-transition snapshot.
 * Call immediately before startViewTransition / navigation.
 */
export function clearPressScaleForVt(root: ParentNode = document) {
  clearPressScale(root);
  const html = document.documentElement;
  html.dataset.vtPressClear = '';
  void html.offsetHeight;
}

export function bindPressScale() {
  if (document.documentElement.dataset.pressScaleBound === '1') return;
  document.documentElement.dataset.pressScaleBound = '1';

  const pressable = (event: Event) => {
    const el = (event.target as Element | null)?.closest?.<HTMLElement>(PRESS_SCALE_SEL);
    if (!el || (el as HTMLButtonElement).disabled || el.hidden) return null;
    return el;
  };

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0) return;
      const el = pressable(event);
      if (!el) return;
      clearPressScale();
      delete document.documentElement.dataset.vtPressClear;
      el.classList.add('is-pressed');
      el.setAttribute('aria-pressed', 'true');
    },
    true,
  );

  const release = () => clearPressScale();
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') release();
  });
  addEventListener('pageswap', () => clearPressScaleForVt());
  addEventListener('pagehide', release);
  addEventListener('pagereveal', () => {
    delete document.documentElement.dataset.vtPressClear;
  });
  addEventListener('pageshow', () => {
    delete document.documentElement.dataset.vtPressClear;
  });
}
