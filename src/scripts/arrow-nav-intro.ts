import { bezier, cssEase } from '../lib/motion';
import { introDebug, introDebugOn } from './intro-debug';
import { playUiSound } from './ui-sound';

// Landing intro, from the Jitter export (60fps frames in comments).
// 0f holds the big face, 19.2f starts the shrink, 124.74f is the hand-off
// frame, 202.2f is where everything has landed. 243.6f is the scene end.
const INTRO_MS = 3370; // 202.2f
const INTRO_HOLD_MS = 320; // 19.2f
const INTRO_EYE_CLOSE_MS = 1199; // 71.94f
const INTRO_MID_MS = 2079; // 124.74f
const INTRO_COPY_MS = 2314; // 138.84f
const INTRO_FACE_FROM = 150 / 38.1; // 3.937
const INTRO_FACE_MID = 140.68 / 38.1; // 3.692
const INTRO_PILL_SHIFT = 100;
const INTRO_COPY_SHIFT = 50;
const INTRO_EYE_SQUINT = 30 / 119; // wide slit / tall eye, from the export
const INTRO_FEATURE_SCALE = 1.1; // features are 10% larger until the final shrink

const easeFaceIn = bezier(0.432, 0, 0.756, 0.4);
const easeFaceOut = bezier(0.34, 0, 0, 1);
const EASE_PILL = 'cubic-bezier(0.34, 0, 0, 1)';
const EASE_INTRO_FADE = 'cubic-bezier(0, 0, 0, 1)';
const EASE_INTRO_LINE = 'cubic-bezier(0, 0, 0, 1)';
const EASE_EYE_OPEN = 'cubic-bezier(0.42, 0, 0, 0.999)';
const EASE_EYE_CLOSE = 'cubic-bezier(0.42, 0, 0, 1)';
const EASE_EYE_FINAL = 'cubic-bezier(0.34, 0, 0, 1)';

const introShift = (dir: string): [number, number] => {
  if (dir === 'up') return [0, -INTRO_PILL_SHIFT];
  if (dir === 'down') return [0, INTRO_PILL_SHIFT];
  if (dir === 'left') return [-INTRO_PILL_SHIFT, 0];
  return [INTRO_PILL_SHIFT, 0];
};

export interface IntroDeps {
  nav: HTMLElement;
  reduce: boolean;
  moveMs: () => number;
  syncGlance: () => void;
  onSettledHash: () => void;
}

export function createIntro({ nav, reduce, moveMs, syncGlance, onSettledHash }: IntroDeps) {
  let introOn = true;
  let introPlaying = true;
  const introAnims: Animation[] = [];
  let controlsTimer = 0;
  let hintGen = 0;

  const hintEl = () => nav.querySelector<HTMLElement>('[data-nav-hint]');

  const pulseHint = () => {
    const hint = hintEl();
    if (!hint || reduce || hint.hidden) return;
    hint.animate([{ opacity: 0.9 }, { opacity: 0.3 }], {
      duration: 2200,
      easing: 'linear',
      direction: 'alternate',
      iterations: Infinity,
    });
  };

  const fadeHint = (show: boolean) => {
    const hint = hintEl();
    if (!hint) return;
    const gen = ++hintGen;
    const wasHidden = hint.hidden;
    const from = show && wasHidden ? 0 : Number(getComputedStyle(hint).opacity);
    hint.getAnimations().forEach((anim) => anim.cancel());
    if (reduce) {
      hint.hidden = !show;
      hint.style.opacity = '';
      if (show) pulseHint();
      return;
    }
    if (show) hint.hidden = false;
    const anim = hint.animate([{ opacity: Number.isFinite(from) ? from : 1 }, { opacity: show ? 1 : 0 }], {
      duration: moveMs(),
      easing: cssEase('--ease-out'),
      fill: 'forwards',
    });
    anim.finished
      .finally(() => {
        if (gen !== hintGen) return;
        anim.cancel();
        hint.style.opacity = '';
        if (show) pulseHint();
        else hint.hidden = true;
      })
      .catch(() => {});
  };

  const settleFace = () => {
    nav.querySelector('.arrow-face-blob g')?.removeAttribute('filter');
    nav.querySelector('.arrow-face-blob')?.classList.add('is-face-settled');
  };

  const playIntroControls = () => {
    const anims: Animation[] = [];
    const pillMs = INTRO_MS - INTRO_MID_MS;
    const copyMs = INTRO_MS - INTRO_COPY_MS;
    nav.querySelectorAll<HTMLElement>('.arrow-pill:not([hidden]), .arrow-back:not([hidden])').forEach((el) => {
      if (el.getBoundingClientRect().width < 1) return;
      const dir = el.dataset.dir ?? 'up';
      const [dx, dy] = introShift(dir);
      anims.push(
        el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], {
          duration: pillMs,
          delay: INTRO_MID_MS,
          easing: EASE_PILL,
          fill: 'both',
        }),
      );
      anims.push(
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: copyMs,
          delay: INTRO_COPY_MS,
          easing: EASE_INTRO_FADE,
          fill: 'both',
        }),
      );
    });
    const copy = nav.querySelector<HTMLElement>('.arrow-copy');
    if (copy && !copy.hidden) {
      anims.push(
        copy.animate([{ translate: `0px -${INTRO_COPY_SHIFT}px` }, { translate: '0px 0px' }], {
          duration: copyMs,
          delay: INTRO_COPY_MS,
          easing: EASE_INTRO_LINE,
          fill: 'both',
        }),
      );
      anims.push(
        copy.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: copyMs,
          delay: INTRO_COPY_MS,
          easing: EASE_INTRO_FADE,
          fill: 'both',
        }),
      );
    }
    const hint = nav.querySelector<HTMLElement>('.arrow-hint');
    if (hint && !hint.hidden && hint.getBoundingClientRect().height > 0) {
      anims.push(
        hint.animate([{ translate: `0px ${INTRO_COPY_SHIFT}px` }, { translate: '0px 0px' }], {
          duration: copyMs,
          delay: INTRO_COPY_MS,
          easing: EASE_INTRO_LINE,
          fill: 'both',
        }),
      );
      anims.push(
        hint.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: copyMs,
          delay: INTRO_COPY_MS,
          easing: EASE_INTRO_FADE,
          fill: 'both',
        }),
      );
    }
    introAnims.push(...anims);
    controlsTimer = window.setTimeout(() => nav.classList.add('is-controls'), INTRO_MID_MS);
  };

  const playIntroEyes = (ms: number) => {
    const squint = `scaleY(${INTRO_EYE_SQUINT})`;
    const open = 'scaleY(1)';
    const closeAt = Math.round((INTRO_EYE_CLOSE_MS / ms) * 1000) / 1000;
    const midAt = Math.round((INTRO_MID_MS / ms) * 1000) / 1000;
    const holdAt = Math.round((INTRO_HOLD_MS / ms) * 1000) / 1000;
    nav.querySelectorAll<SVGPathElement>('.arrow-face-blob [data-face-eye]').forEach((eye) => {
      const right = eye.dataset.faceEye === 'right';
      const frames: Keyframe[] = right
        ? [
            { offset: 0, transform: squint, easing: 'linear' },
            { offset: holdAt, transform: squint, easing: EASE_EYE_OPEN },
            { offset: closeAt, transform: open, easing: EASE_EYE_CLOSE },
            { offset: midAt, transform: squint, easing: EASE_EYE_FINAL },
            { offset: 1, transform: open },
          ]
        : [
            { offset: 0, transform: squint, easing: 'linear' },
            { offset: closeAt, transform: squint, easing: EASE_EYE_CLOSE },
            { offset: midAt, transform: open },
          ];
      introAnims.push(eye.animate(frames, { duration: ms, easing: 'linear', fill: 'both' }));
    });
  };

  const playIntroFeatures = () => {
    const move = nav.querySelector<SVGGElement>('.arrow-face-blob [data-face-move]');
    if (!move) return;
    introAnims.push(
      move.animate([{ transform: `scale(${INTRO_FEATURE_SCALE})` }, { transform: 'scale(1)' }], {
        duration: INTRO_MS - INTRO_MID_MS,
        delay: INTRO_MID_MS,
        easing: EASE_EYE_FINAL,
        fill: 'both',
      }),
    );
  };

  const end = () => {
    introPlaying = false;
    introOn = false;
    clearTimeout(controlsTimer);
    nav.classList.add('is-controls');
    introDebug.end();
    introAnims.splice(0).forEach((anim) => anim.cancel());
    nav.classList.remove('is-face-svg');
    const scaleEl = nav.querySelector<HTMLElement>('[data-nav-scale]');
    const blob = nav.querySelector<HTMLElement>('.arrow-face-blob');
    scaleEl?.getAnimations().forEach((anim) => anim.cancel());
    const parts = [scaleEl, blob].filter((el): el is HTMLElement => !!el);
    const drawn = scaleEl ? getComputedStyle(scaleEl) : null;
    if (scaleEl && drawn) {
      const { width, height, transform } = drawn;
      parts.forEach((el) => {
        el.style.transition = 'none';
        el.style.width = width;
        el.style.height = height;
      });
      scaleEl.style.transform = transform;
    }
    settleFace();
    nav.classList.remove('is-intro');
    parts.forEach((el) => el.getBoundingClientRect());
    parts.forEach((el) => {
      el.style.transition = '';
      el.style.width = '';
      el.style.height = '';
    });
    if (scaleEl) scaleEl.style.transform = '';
    nav.setAttribute('data-intro-settled', '');
    syncGlance();
    pulseHint();
  };

  const run = () => {
    const scaleEl = nav.querySelector<HTMLElement>('[data-nav-scale]')!;
    if (reduce) {
      settleFace();
      nav.classList.remove('is-intro');
      introOn = false;
      introPlaying = false;
      nav.setAttribute('data-intro-settled', '');
      pulseHint();
      syncGlance();
      return;
    }
    void playUiSound('intro');
    const phone = matchMedia('(max-width: 759px)').matches;
    const face = parseFloat(getComputedStyle(nav).getPropertyValue('--arrow-face')) || (phone ? 48 : 70);
    scaleEl.style.transform = 'none';
    nav.classList.add('is-face-svg');
    settleFace();
    introDebug.path('svg');
    playIntroEyes(INTRO_MS);
    playIntroFeatures();
    playIntroControls();
    const started = performance.now();
    introDebug.start(started);
    const frame = (now: number) => {
      if (!introPlaying) return;
      const workFrom = introDebugOn ? performance.now() : 0;
      const t = now - started;
      let zoom = INTRO_FACE_FROM;
      if (t > INTRO_HOLD_MS) {
        const hold = Math.min(1, (t - INTRO_HOLD_MS) / (INTRO_MID_MS - INTRO_HOLD_MS));
        zoom = INTRO_FACE_FROM + (INTRO_FACE_MID - INTRO_FACE_FROM) * easeFaceIn(hold);
      }
      if (t > INTRO_MID_MS) {
        const land = Math.min(1, (t - INTRO_MID_MS) / (INTRO_MS - INTRO_MID_MS));
        zoom = INTRO_FACE_MID + (1 - INTRO_FACE_MID) * easeFaceOut(land);
      }
      const size = Math.max(1, Math.round(face * zoom));
      scaleEl.style.width = `${size}px`;
      scaleEl.style.height = `${size}px`;
      if (introDebugOn) introDebug.frame(now, performance.now() - workFrom);
      if (t < INTRO_MS) requestAnimationFrame(frame);
      else {
        end();
        onSettledHash();
      }
    };
    requestAnimationFrame(frame);
  };

  const skipImmediately = () => {
    introPlaying = false;
    introOn = false;
    const still = [...nav.querySelectorAll<HTMLElement>('.arrow-face-scale, .arrow-face-blob')];
    still.forEach((el) => (el.style.transition = 'none'));
    nav.classList.remove('is-intro');
    still.forEach((el) => el.getBoundingClientRect());
    requestAnimationFrame(() => still.forEach((el) => (el.style.transition = '')));
    nav.classList.add('is-controls');
    settleFace();
    nav.setAttribute('data-intro-settled', '');
    const hint = hintEl();
    if (hint) hint.hidden = true;
  };

  return {
    isOn: () => introOn,
    isPlaying: () => introPlaying,
    run,
    end,
    skipImmediately,
    fadeHint,
  };
}
