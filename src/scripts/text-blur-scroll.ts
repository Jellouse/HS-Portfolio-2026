import { prefersReducedMotion } from '../lib/browser';
import { revealInstant } from './text-clip';

export function wordRevealState(_word: HTMLElement, _vh: number) {
  return { progress: 1, leaving: false };
}

export function wordRevealProgress(word: HTMLElement, vh: number) {
  return wordRevealState(word, vh).progress;
}

export function clearWordReveal(word: HTMLElement) {
  word.style.removeProperty('--reveal');
  word.style.opacity = '';
  word.style.filter = '';
  word.style.transform = '';
}

export function applyWordReveal(word: HTMLElement, t: number, _leaving = false) {
  clearWordReveal(word);
  if (t >= 1) word.style.clipPath = '';
}

export function paintScrollWords(root: ParentNode = document) {
  if (prefersReducedMotion()) return;
  root.querySelectorAll<HTMLElement>('[data-clip-arm]').forEach((el) => {
    const host = el.classList.contains('clip-mask') ? el.parentElement ?? el : el;
    if (host.getBoundingClientRect().bottom <= 0) revealInstant(host);
  });
}

export function flushScrollWordBlur() {
  paintScrollWords();
}

export function initScrollWordBlur() {
  paintScrollWords();
}
