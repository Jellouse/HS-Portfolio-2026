import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './browser';
import { clearPressScaleForVt } from './press-scale';
import { playUiSound } from '../scripts/ui-sound';

export type ChromeVtType = 'chrome-shrink' | 'chrome-grow';

export type ChromeVtOptions = {
  flag?: string;
  types?: ChromeVtType[];
};

export function reduceMotion() {
  return prefersReducedMotion();
}

export function canChromeVt() {
  return typeof document.startViewTransition === 'function' && !reduceMotion();
}
export function runChromeVt(update: () => void, opts: ChromeVtOptions = {}): Promise<void> {
  const root = document.documentElement;
  // Old VT snapshot must not include a pressed shrink.
  clearPressScaleForVt();
  if (!canChromeVt()) {
    update();
    delete root.dataset.vtPressClear;
    return Promise.resolve();
  }
  // Contact steps, services chrome morphs, and other same-document level hops.
  void playUiSound('transition');
  const flag = opts.flag ?? '';
  root.dataset.chromeVtRun = flag;
  if (flag === 'contact') {
    root.dataset.contactVt = '';
  }

  const finish = () => {
    delete root.dataset.chromeVtRun;
    delete root.dataset.contactVt;
    delete root.dataset.vtPressClear;
  };

  try {
    const vt = document.startViewTransition({
      update: () => {
        flushSync(update);
      },
      types: opts.types ?? [],
    });
    return vt.finished.then(finish, finish);
  } catch {
    const vt = document.startViewTransition(() => flushSync(update));
    return vt.finished.then(finish, finish);
  }
}
