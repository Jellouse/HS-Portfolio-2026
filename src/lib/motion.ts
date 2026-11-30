import { prefersReducedMotion } from './browser';

export function cssEase(token: string, fallback = 'cubic-bezier(0.53, 0, 0.12, 0.99)'): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
}

export function cssMs(token: string, fallback = 500): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const num = Number.parseFloat(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return raw.endsWith('ms') ? num : raw.endsWith('s') ? num * 1000 : num;
}

export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const sample = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a: number, b: number, t: number) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const dx = sample(x1, x2, t) - x;
      if (Math.abs(dx) < 1e-4) break;
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t = Math.min(1, Math.max(0, t - dx / d));
    }
    return sample(y1, y2, t);
  };
}

export function cssBezierFn(token: string, fallback: [number, number, number, number] = [0.53, 0, 0.12, 0.99]) {
  const raw = cssEase(token, '');
  const match = raw.match(/cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/);
  const [x1, y1, x2, y2] = match ? match.slice(1).map(Number) : fallback;
  return bezier(x1, y1, x2, y2);
}

export function animateFade(
  el: HTMLElement,
  from: number,
  to: number,
  {
    duration = cssMs('--dur-nav', 500),
    easing = cssEase('--ease-nav'),
    delay = 0,
    onDone,
  }: { duration?: number; easing?: string; delay?: number; onDone?: () => void } = {},
) {
  el.getAnimations().forEach((a) => a.cancel());
  if (prefersReducedMotion()) {
    onDone?.();
    return null;
  }
  const anim = el.animate([{ opacity: from }, { opacity: to }], {
    duration,
    delay,
    easing,
    fill: 'both',
  });
  anim.finished
    .finally(() => {
      onDone?.();
      anim.cancel();
    })
    .catch(() => {});
  return anim;
}
