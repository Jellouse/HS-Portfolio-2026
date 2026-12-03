import { isExitKey, isTypingTarget } from '../lib/browser';
import { routeAfterSnick } from './arrow-route';
import { projectSections } from './project-sections';
import { armBackTransitionSuppress, playBackSound, playSnick, playUiSound } from './ui-sound';

interface HorizontalStepper {
  left: () => boolean;
  right: () => boolean;
}

interface Props {
  root: HTMLElement;
  back?: HTMLElement | null;
  down?: HTMLElement | null;
  left?: HTMLElement | null;
  right?: HTMLElement | null;
  pressSelector?: string;
  backMode?: 'referrer' | 'arrow-return';
  /** On a project, the arrow keys step through its sections. */
  sections?: boolean;
  /** Horizontal stepper (e.g. shop detail strip) using the same hold/repeat rhythm. */
  horizontal?: HorizontalStepper | null;
  /** Optional step to finish before leaving via the back control. */
  beforeBack?: () => void | Promise<void>;
}

export function bindArrowControls({
  root,
  back,
  down,
  left,
  right,
  pressSelector = '.arrow-pill, .arrow-back',
  backMode = 'referrer',
  sections = false,
  horizontal = null,
  beforeBack,
}: Props) {
  const press = (el: HTMLElement) => {
    root.querySelectorAll('.is-pressed').forEach((item) => item.classList.remove('is-pressed'));
    el.classList.add('is-pressed');
    const isBack = el === back || el.classList.contains('arrow-back');
    if (isBack) playBackSound();
    else playSnick();
  };

  if (back) {
    let leaving = false;
    back.addEventListener('click', (event) => {
      if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
      if (leaving) {
        event.preventDefault();
        return;
      }
      const finish = () => {
        armBackTransitionSuppress();
        if (backMode === 'arrow-return') {
          if (sessionStorage.getItem('arrow-return') === '1' && history.length >= 2) {
            sessionStorage.removeItem('arrow-return');
            history.back();
            return;
          }
        } else if (document.referrer.startsWith(location.origin) && history.length >= 2) {
          history.back();
          return;
        }
        const href = back.getAttribute('href');
        if (!href) return;
        routeAfterSnick(href);
      };
      event.preventDefault();
      const pending = beforeBack?.();
      if (pending && typeof (pending as Promise<void>).then === 'function') {
        leaving = true;
        pending.finally(() => {
          leaving = false;
          finish();
        });
        return;
      }
      finish();
    });
  }

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const el = (event.target as Element).closest<HTMLElement>(pressSelector);
    if (el && root.contains(el) && !el.hidden) press(el);
  });

  const release = () => root.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  const steps = sections ? projectSections(root) : null;

  const stepControl = (key: string) => {
    if (steps) {
      if (key === 'ArrowDown') return steps.down();
      if (key === 'ArrowUp') return steps.up();
    }
    if (horizontal) {
      if (key === 'ArrowLeft') return horizontal.left();
      if (key === 'ArrowRight') return horizontal.right();
    }
    return false;
  };

  const HOLD_FIRST_MS = 480;
  const HOLD_FAST_MS = 180;
  const HOLD_DECAY = 0.78;
  let holdTimer = 0;
  let holdKey = '';

  const stopHold = () => {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = 0;
    holdKey = '';
  };

  const startHold = (key: string) => {
    stopHold();
    holdKey = key;
    let wait = HOLD_FIRST_MS;
    const tick = () => {
      if (!stepControl(key)) {
        stopHold();
        return;
      }
      void playUiSound('step');
      wait = Math.max(HOLD_FAST_MS, Math.round(wait * HOLD_DECAY));
      holdTimer = window.setTimeout(tick, wait);
    };
    holdTimer = window.setTimeout(tick, wait);
  };

  const keyControl = (key: string) => {
    if (key === 'ArrowLeft') return left && !left.hidden ? left : null;
    if (key === 'ArrowRight') return right && !right.hidden ? right : null;
    if (key === 'ArrowDown') return down && !down.hidden && !(down as HTMLButtonElement).disabled ? down : null;
    if (isExitKey(key)) return back ?? null;
    return null;
  };

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.altKey || event.ctrlKey || isTypingTarget(event.target)) return;
    if (document.documentElement.classList.contains('is-contact-open')) return;

    const el = keyControl(event.key);
    const isVerticalStep = !!steps && (event.key === 'ArrowDown' || event.key === 'ArrowUp');
    const isHorizontalStep = !!horizontal && (event.key === 'ArrowLeft' || event.key === 'ArrowRight');

    if (isVerticalStep || isHorizontalStep) {
      event.preventDefault();
      if (event.repeat) return;
      if (stepControl(event.key)) {
        void playUiSound('step');
        startHold(event.key);
      } else if (el) press(el);
      return;
    }

    if (!el) return;
    event.preventDefault();
    if (event.repeat) return;
    press(el);
  });

  window.addEventListener('keyup', (event) => {
    if (holdKey === event.key) stopHold();
    if (document.documentElement.classList.contains('is-contact-open')) return;
    const el = keyControl(event.key);
    if (!el?.classList.contains('is-pressed')) return;
    el.classList.remove('is-pressed');
    el.click();
  });

  window.addEventListener('blur', stopHold);
  addEventListener('wheel', stopHold, { passive: true });
  addEventListener('touchstart', stopHold, { passive: true });
}
