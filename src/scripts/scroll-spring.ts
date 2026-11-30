import { prefersReducedMotion } from '../lib/browser';
import { cssBezierFn, cssMs } from '../lib/motion';

export const STEP_MS = 360;
const OMEGA = 4.74 / (STEP_MS / 1000);
const MAX_SPEED = 5200;
const REST_PX = 1;
const MAX_DT = 0.05;

export interface ScrollSpringOptions {
  read: () => number;
  write: (pos: number) => void;
  onStart?: () => void;
  onSettle?: () => void;
  onStop?: () => void;
}

export interface ScrollSpring {
  hop: (goal: number) => void;
  shift: (delta: number) => void;
  stop: () => void;
  target: () => number | null;
  expect: () => number | null;
  running: () => boolean;
  whenSettled: () => Promise<void>;
}

export function createScrollSpring({ read, write, onStart, onSettle, onStop }: ScrollSpringOptions): ScrollSpring {
  let pos = 0;
  let vel = 0;
  let goal: number | null = null;
  let frame = 0;
  let last = 0;
  let expected: number | null = null;
  let waiters: (() => void)[] = [];

  const flushWaiters = () => {
    const list = waiters;
    waiters = [];
    for (const resolve of list) resolve();
  };

  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    goal = null;
    expected = null;
    vel = 0;
    pos = read();
  };

  const stop = () => {
    const wasRunning = frame !== 0 || goal !== null;
    reset();
    if (wasRunning) onStop?.();
    flushWaiters();
  };

  const tick = (now: number) => {
    if (goal === null) return;
    const dt = Math.min(MAX_DT, Math.max(0.001, (now - last) / 1000));
    last = now;

    const x = OMEGA * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const gap = pos - goal;
    const pull = (vel + OMEGA * gap) * dt;

    vel = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, (vel - OMEGA * pull) * decay));
    pos = goal + (gap + pull) * decay;

    if (Math.abs(goal - pos) <= REST_PX || (gap !== 0 && Math.sign(pos - goal) !== Math.sign(gap))) {
      const landed = goal;
      expected = landed;
      write(landed);
      reset();
      onSettle?.();
      flushWaiters();
      return;
    }

    expected = Math.round(pos);
    write(pos);
    frame = requestAnimationFrame(tick);
  };

  const hop = (nextGoal: number) => {
    goal = nextGoal;
    if (prefersReducedMotion()) {
      expected = nextGoal;
      write(nextGoal);
      reset();
      onSettle?.();
      flushWaiters();
      return;
    }
    if (!frame) {
      last = performance.now();
      pos = read();
      onStart?.();
      frame = requestAnimationFrame(tick);
    }
  };

  const shift = (delta: number) => {
    if (!delta) return;
    pos += delta;
    if (goal !== null) goal += delta;
    if (expected !== null) expected += delta;
  };

  const whenSettled = () => {
    if (goal === null && !frame) return Promise.resolve();
    return new Promise<void>((resolve) => {
      waiters.push(resolve);
    });
  };

  return {
    hop,
    shift,
    stop,
    target: () => goal,
    expect: () => expected,
    running: () => frame !== 0 || goal !== null,
    whenSettled,
  };
}

export function animateScroll({
  read,
  write,
  to,
  onStart,
  onSettle,
}: {
  read: () => number;
  write: (pos: number) => void;
  to: number;
  onStart?: () => void;
  onSettle?: () => void;
}) {
  const from = read();
  if (prefersReducedMotion() || Math.abs(to - from) <= REST_PX) {
    onStart?.();
    write(to);
    onSettle?.();
    return { cancel: () => {}, finished: Promise.resolve() };
  }
  const ease = cssBezierFn('--ease-nav');
  const duration = cssMs('--dur-nav', 500);
  let frame = 0;
  let done = false;
  let resolveDone!: () => void;
  const finished = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const finish = (landed: boolean) => {
    if (done) return;
    done = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (landed) write(to);
    onSettle?.();
    resolveDone();
  };
  onStart?.();
  const start = performance.now();
  const step = (now: number) => {
    if (done) return;
    const p = Math.min(1, (now - start) / duration);
    write(from + (to - from) * ease(p));
    if (p >= 1) {
      finish(true);
      return;
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return {
    cancel: () => finish(false),
    finished,
  };
}
