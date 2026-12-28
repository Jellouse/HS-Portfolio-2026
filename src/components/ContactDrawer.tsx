import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { isTypingTarget } from '../lib/browser';
import { canChromeVt, reduceMotion, runChromeVt } from '../lib/chrome-vt';
import { contactChoiceDetail, contactChoiceRows, contactService, isContactPreset } from '../lib/contact-services';
import { CONTACT_TIP_ID, clearContactTip, placeContactTip } from '../lib/contact-tip';
import { typePx } from '../lib/type-scale';
import {
  clearBackSkip,
  playBackSound,
  playSelectSound,
  playSnick,
  playUiSound,
} from '../scripts/ui-sound';

const TITLES: Record<number, string> = {
  1: 'What can i help you with?',
  2: 'Describe your project',
  3: 'Add your email',
};
const THANKS = "Thank you, i'll be in contact soon.";

const BACK_SVG = (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path
      d="M7.11621 1.29297C7.50669 1.68345 7.50669 2.31655 7.11621 2.70703L5.23738 4.58586C4.60741 5.21583 5.05358 6.29297 5.94449 6.29297H13.5C17.0898 6.29302 20 9.20315 20 12.793C19.9999 16.3827 17.0898 19.2929 13.5 19.293H11.4092C10.8569 19.293 10.4092 18.8453 10.4092 18.293C10.4092 17.7407 10.8569 17.293 11.4092 17.293H13.5C15.9852 17.2929 17.9999 15.2782 18 12.793C18 10.3077 15.9852 8.29302 13.5 8.29297H5.71207C4.82116 8.29297 4.37499 9.37011 5.00496 10.0001L7.11621 12.1113C7.50669 12.5018 7.50669 13.1349 7.11621 13.5254C6.72573 13.9159 6.09263 13.9159 5.70215 13.5254L0.293043 8.11629C-0.0974811 7.72576 -0.09748 7.0926 0.293044 6.70207L5.70215 1.29297C6.09263 0.902485 6.72573 0.902486 7.11621 1.29297Z"
      fill="currentColor"
    />
  </svg>
);

type Answers = { service: string; project: string; email: string };

const EMPTY: Answers = { service: '', project: '', email: '' };

function focusables(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>('button:not([disabled]), textarea, input, a[href]')].filter(
    (el) => el.offsetParent !== null && !el.closest('[hidden]'),
  );
}

function syncPanel(el: HTMLElement | null, open: boolean, step: number, answers: Answers = EMPTY) {
  if (!el) return;
  el.dataset.state = open ? 'open' : 'closed';
  el.setAttribute('aria-hidden', open ? 'false' : 'true');
  if (open) el.setAttribute('aria-modal', 'true');
  else el.removeAttribute('aria-modal');
  document.documentElement.classList.toggle('is-contact-open', open);
  syncStep(el, step, answers);
  // `is-closed` is what hides the panel, and it also suppresses the opening
  // animation (`.contact-panel.is-entered { animation: none }`). It has to come
  // off after `syncStep`, or opening runs the step sync with the panel still
  // hidden and the fade never plays, which made the transition inconsistent.
  el.classList.toggle('is-closed', !open);
}

function syncStep(el: HTMLElement | null, step: number, answers: Answers = EMPTY) {
  if (!el) return;
  el.dataset.step = step === 4 ? 'done' : String(step);

  el.querySelectorAll<HTMLElement>('[data-contact-step]').forEach((node) => {
    const slot = Number(node.dataset.contactStep);
    node.hidden = slot !== step;
  });

  const hub = el.querySelector<HTMLElement>('.contact-hub');
  if (hub) {
    if (step >= 1 && step <= 3) hub.setAttribute('data-chrome-vt', '');
    else hub.removeAttribute('data-chrome-vt');
  }

  const back = el.querySelector<HTMLElement>('.arrow-back');
  if (back) {
    if (step > 1) back.setAttribute('data-contact-back', '');
    else back.removeAttribute('data-contact-back');
  }

  const down = el.querySelector<HTMLElement>('[data-contact-down]');
  if (down) {
    const label = step === 1 ? 'Next' : step === 2 ? 'Confirm' : 'Send';
    if (down.textContent !== label) down.textContent = label;
    const disabled =
      step === 1
        ? !answers.service
        : step === 2
          ? !answers.project.trim()
          : step === 3
            ? !answers.email.trim()
            : false;
    down.toggleAttribute('disabled', disabled);
  }
}

export default function ContactDrawer(_props: { email: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [service, setService] = useState('');
  const [project, setProject] = useState('');
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState(THANKS);
  const [live, setLive] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLFormElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const msgRef = useRef<HTMLParagraphElement>(null);
  const lines = useRef(0);
  const pressed = useRef<HTMLElement | null>(null);
  const pressKey = useRef('');
  const stepRef = useRef(step);
  const serviceRef = useRef(service);
  const projectRef = useRef(project);
  const emailValue = useRef(email);
  const moving = useRef(false);
  const tipEl = useRef<HTMLDivElement>(null);
  const tipHover = useRef('');
  const tipFocus = useRef('');
  const tipPress = useRef('');
  const [tip, setTip] = useState('');
  const [tipFrom, setTipFrom] = useState<'hover' | 'focus'>('hover');
  stepRef.current = step;
  serviceRef.current = service;
  projectRef.current = project;
  emailValue.current = email;

  const answersNow = (): Answers => ({
    service: serviceRef.current,
    project: projectRef.current,
    email: emailValue.current,
  });

  const announce = (t: string) => {
    setLive('');
    requestAnimationFrame(() => setLive(t));
  };

  const setStepChrome = (next: number) => {
    const from = stepRef.current;
    if (next === from) return;
    const answers = answersNow();
    const run = () => {
      stepRef.current = next;
      flushSync(() => setStep(next));
      syncStep(panel.current, next, answers);
    };
    if (next === 4 || from === 4 || !canChromeVt()) {
      run();
      if (next >= 1 && next <= 3) announce(`Step ${next} of 3: ${TITLES[next]}`);
      return;
    }
    panel.current?.classList.add('is-entered');
    moving.current = true;
    void runChromeVt(run, { flag: 'contact' }).finally(() => {
      moving.current = false;
      focusStep(next);
      if (next >= 1 && next <= 3) announce(`Step ${next} of 3: ${TITLES[next]}`);
    });
  };

  const hideTip = () => {
    tipHover.current = '';
    tipFocus.current = '';
    tipPress.current = '';
    setTip('');
    clearContactTip(panel.current);
  };

  const syncTip = () => {
    if (!open || stepRef.current !== 1) {
      hideTip();
      return;
    }
    const hoverOk =
      typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
    const next = tipPress.current || (hoverOk && tipHover.current) || tipFocus.current;
    const from = tipPress.current || (hoverOk && tipHover.current) ? 'hover' : 'focus';
    setTipFrom(from);
    setTip(next);
    if (!next) clearContactTip(panel.current);
  };

  const close = useCallback(() => {
    tipHover.current = '';
    tipFocus.current = '';
    tipPress.current = '';
    setTip('');
    clearContactTip(panel.current);
    const el = panel.current;
    const finish = () => {
      flushSync(() => setOpen(false));
      syncPanel(panel.current, false, stepRef.current, answersNow());
    };
    if (!el || reduceMotion() || !el.classList.contains('is-entered')) {
      finish();
      return;
    }
    const anim = el.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      fill: 'both',
    });
    anim.finished.then(finish, finish);
  }, []);

  const goHome = () => {
    flushSync(() => setOpen(false));
    syncPanel(panel.current, false, 1);
    if (location.pathname !== '/') location.assign('/');
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = (e.target as Element).closest<HTMLElement>('[data-contact-open]');
      if (!t) return;
      e.preventDefault();
      opener.current = t;
      const preset = contactService(t.getAttribute('data-contact-service'));
      lines.current = 0;
      if (text.current) text.current.style.height = '';
      const next = isContactPreset(preset) ? 2 : 1;
      serviceRef.current = isContactPreset(preset) ? preset : '';
      flushSync(() => {
        setService(isContactPreset(preset) ? preset : '');
        setProject('');
        setEmail('');
        setMsg(THANKS);
      });
      stepRef.current = next;
      flushSync(() => {
        setStep(next);
        setOpen(true);
      });
      syncPanel(panel.current, true, next, {
        service: isContactPreset(preset) ? preset : '',
        project: '',
        email: '',
      });
      void playUiSound('transition');
      // The button that opened the form is under the pointer. Without this, the
      // option that lands there would show its hover state before the pointer
      // has moved, so a fresh screen would look part-selected.
      hub.current?.removeAttribute('data-pointer');
      announce(`Contact. Step ${next} of 3: ${TITLES[next]}`);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-contact-ready', '');
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    root.classList.toggle('is-contact-open', open);
    if (open) {
      const gap = Math.max(0, window.innerWidth - root.clientWidth);
      if (gap > 0) {
        root.style.setProperty('--scroll-lock', `${gap}px`);
        body.style.paddingRight = `${gap}px`;
      }
    } else {
      root.style.removeProperty('--scroll-lock');
      body.style.removeProperty('padding-right');
    }
  }, [open]);

  // The panel is created hidden, so a CSS animation on it never starts: there is
  // no frame where it is visible and animating. Run the fade here, once it is on
  // screen, and lock it afterwards so a step change does not replay the fade.
  useEffect(() => {
    if (!open) return;
    const el = panel.current;
    if (!el) return;
    el.classList.remove('is-entered');
    if (reduceMotion()) {
      el.classList.add('is-entered');
      return;
    }
    const anim = el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 400,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      fill: 'both',
    });
    const lock = () => el.classList.add('is-entered');
    anim.finished.then(lock, lock);
    return () => {
      anim.cancel();
    };
  }, [open]);

  useEffect(() => {
    if (!open) opener.current?.focus({ preventScroll: true });
    if (!open && step === 4) {
      const t = setTimeout(() => {
        setStep(1);
        setService('');
        setProject('');
        setEmail('');
        setMsg(THANKS);
        lines.current = 0;
        if (text.current) text.current.style.height = '';
      }, 500);
      return () => clearTimeout(t);
    }
  }, [open, step]);

  useEffect(() => {
    if (!open || !hub.current) return;
    const root = hub.current;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const el = (event.target as Element).closest<HTMLElement>('.arrow-pill, .arrow-back, .contact-option');
      if (!el || !root.contains(el) || (el as HTMLButtonElement).disabled) return;
      pressed.current?.classList.remove('is-pressed');
      pressed.current = el;
      el.classList.add('is-pressed');
      // Back sound fires in go(-1) so the leave action always owns it (click,
      // keyup, Escape). Press only snicks non-back controls.
      if (!el.classList.contains('arrow-back')) playSnick();
      // Pressing a service pill shows its tooltip while held, on touch and mouse alike.
      if (el.classList.contains('contact-option') && stepRef.current === 1) {
        tipPress.current = el.dataset.service ?? '';
        syncTip();
      }
    };
    const release = () => {
      pressed.current?.classList.remove('is-pressed');
      pressed.current = null;
      if (tipPress.current) {
        tipPress.current = '';
        syncTip();
      }
    };
    root.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      root.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
    };
  }, [open, step]);

  const measure = useCallback(() => {
    const el = text.current;
    const box = field.current;
    if (!el || !box) return;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || typePx('lh');
    const before = el.getBoundingClientRect().top;
    el.style.height = `${lh}px`;
    const n = Math.max(1, Math.round(el.scrollHeight / lh));
    const style = getComputedStyle(box);
    const maxCss = parseFloat(style.maxHeight);
    const pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const boxH = Number.isFinite(maxCss) && maxCss > 0 ? maxCss : box.clientHeight;
    const max = Math.max(1, Math.floor((boxH - pad) / lh));
    const shown = Math.min(n, max);
    el.style.height = `${shown * lh}px`;
    box.classList.toggle('is-multi', n > 1);
    box.classList.toggle('is-full', n > max);
    if (n <= max) el.scrollTop = 0;
    else if (el.selectionEnd === el.value.length) el.scrollTop = el.scrollHeight;
    if (lines.current && shown !== Math.min(lines.current, max) && !reduceMotion()) {
      const d = before - el.getBoundingClientRect().top;
      if (d) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    lines.current = n;
  }, []);

  useLayoutEffect(() => {
    if (open && step === 2) measure();
  }, [project, step, open, measure]);

  useEffect(() => {
    const r = () => step === 2 && measure();
    addEventListener('resize', r);
    return () => removeEventListener('resize', r);
  }, [step, measure]);

  const optionEls = () =>
    [...(hub.current?.querySelectorAll<HTMLElement>('.contact-option') ?? [])].filter((el) => el.offsetParent !== null);

  const focusStep = (s = step) => {
    const el =
      s === 2
        ? text.current
        : s === 3
          ? emailInput.current
          : s === 1
            ? hub.current?.querySelector<HTMLElement>(`[data-service="${serviceRef.current}"]`) ?? optionEls()[0]
            : s === 4
              ? msgRef.current
              : hub.current?.querySelector<HTMLElement>('.arrow-back');
    el?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (open && !moving.current) requestAnimationFrame(() => focusStep());
  }, [step, open]);

  useEffect(() => {
    if (!open || step !== 1) hideTip();
  }, [open, step]);

  useLayoutEffect(() => {
    const bubble = tipEl.current;
    const root = hub.current;
    if (!bubble || !root || !tip || !open || step !== 1) {
      clearContactTip(panel.current);
      return;
    }
    const pill = root.querySelector<HTMLElement>(`.contact-option[data-service="${CSS.escape(tip)}"]`);
    const heading = root.querySelector<HTMLElement>('.contact-ask-title');
    if (!pill) return;
    placeContactTip(pill, bubble, heading);
    clearContactTip(panel.current);
    pill.setAttribute('aria-describedby', CONTACT_TIP_ID);
  }, [tip, tipFrom, open, step]);

  useEffect(() => {
    if (!open || step !== 1) return;
    const onResize = () => {
      const bubble = tipEl.current;
      const root = hub.current;
      if (!bubble || !root || !tip) return;
      const pill = root.querySelector<HTMLElement>(`.contact-option[data-service="${CSS.escape(tip)}"]`);
      const heading = root.querySelector<HTMLElement>('.contact-ask-title');
      if (pill) placeContactTip(pill, bubble, heading);
    };
    addEventListener('resize', onResize);
    void document.fonts?.ready.then(onResize);
    return () => removeEventListener('resize', onResize);
  }, [tip, open, step]);

  const send = () => {
    const svc = serviceRef.current;
    const proj = projectRef.current.trim();
    const mail = emailValue.current.trim();
    setStepChrome(4);
    void (async () => {
      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ service: svc, project: proj, email: mail }),
        });
        if (!res.ok) throw new Error(String(res.status));
        void playUiSound('success');
        announce(THANKS);
      } catch {
        const m = 'That didn’t go through. Please email hello@humansize.de instead.';
        setMsg(m);
        void playUiSound('error');
        announce(m);
      }
    })();
  };

  const isFilled = (s = stepRef.current) => {
    if (s === 1) return !!serviceRef.current;
    if (s === 2) return !!projectRef.current.trim();
    if (s === 3) return !!emailValue.current && !!emailInput.current?.checkValidity();
    return false;
  };

  const leaveToHome = () => {
    playBackSound();
    // Open plays transition; leave must too. Drop any Back suppress so it
    // cannot swallow this paired level change.
    clearBackSkip();
    void playUiSound('transition');
    close();
  };

  const go = (dir: 1 | -1, s = stepRef.current, ok = isFilled(s)) => {
    if (moving.current) return;
    if (dir === -1) {
      if (s === 1) {
        leaveToHome();
        return;
      }
      // In-form step back: Back owns the cue and suppresses the chrome VT transition.
      playBackSound();
      setStepChrome(Math.min(3, Math.max(1, s + dir)));
      return;
    }
    if (dir === 1 && !ok) {
      void playUiSound('error');
      if (s === 3) emailInput.current?.reportValidity();
      else if (s === 2) text.current?.focus();
      return;
    }
    if (dir === 1 && s === 3) return void send();
    setStepChrome(Math.min(3, Math.max(1, s + dir)));
  };

  const pickService = (value: string) => {
    if (moving.current) return;
    hideTip();
    serviceRef.current = value;
    if (service !== value) flushSync(() => setService(value));
    setStepChrome(2);
  };

  const controlFor = (dir: string) => {
    const root = hub.current;
    if (!root) return null;
    if (dir === 'up' || dir === 'back') return root.querySelector<HTMLElement>('.arrow-back');
    if (dir === 'home') return root.querySelector<HTMLElement>('.contact-home');
    return root.querySelector<HTMLElement>(`.arrow-pill[data-dir="${dir}"]`);
  };

  const activateDir = (dir: string) => {
    const s = stepRef.current;
    if (dir === 'up' || dir === 'back') {
      go(-1, s);
      return;
    }
    if (s === 1) {
      if (dir === 'down') controlFor('down')?.click();
      return;
    }
    if ((s === 2 || s === 3) && dir === 'down') {
      go(1, s);
      return;
    }
    if (s === 4 && (dir === 'down' || dir === 'home')) {
      goHome();
    }
  };

  // Left and Right walk the options in reading order: along a row, then on to
  // the first column of the next row, and round from the ends. The option you
  // land on is the one chosen, so Next comes alive as soon as you move. Up and
  // Down never change the choice; they press Back and Next.
  const moveOption = (key: string) => {
    const list = optionEls();
    if (!list.length) return;
    const active = document.activeElement as HTMLElement | null;
    const at = active ? list.indexOf(active) : -1;
    const shift = key === 'ArrowLeft' ? -1 : 1;
    // Opening focuses the first option so the dialog has somewhere to land.
    // That focus is not a choice. The first Right confirms the option already
    // focused. The next Right walks on from there.
    const confirming = key === 'ArrowRight' && at >= 0 && !serviceRef.current && !active?.hasAttribute('data-chosen');
    const next = confirming ? at : at < 0 ? 0 : (at + shift + list.length) % list.length;
    const el = list[next];
    el.focus();
    const value = el.dataset.service ?? '';
    tipFocus.current = value;
    syncTip();
    serviceRef.current = value;
    if (service !== value) flushSync(() => setService(value));
    // L/R through the service chips (Retail store, Prototype, …).
    playSelectSound();
  };

  useEffect(() => {
    if (!open) return;

    const clearPress = () => {
      pressed.current?.classList.remove('is-pressed');
      pressed.current = null;
      pressKey.current = '';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (e.repeat) return;
        hideTip();
        clearPress();
        leaveToHome();
        return;
      }
      if (e.key === 'Tab' && panel.current) {
        const list = focusables(panel.current);
        if (!list.length) return;
        const i = list.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey) {
          if (i <= 0) {
            e.preventDefault();
            list[list.length - 1].focus();
          }
        } else if (i === list.length - 1 || i < 0) {
          e.preventDefault();
          list[0].focus();
        }
        return;
      }

      const s = stepRef.current;
      if (s === 1) {
        // Left and Right move the selection through the options. Up is Back,
        // Down is Next, and Next stays off until an option has been chosen.
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          if (!e.repeat) moveOption(e.key);
          return;
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          if (e.repeat || pressKey.current || moving.current) return;
          const target = e.key === 'ArrowUp' ? controlFor('back') : controlFor('down');
          if (!target || (target as HTMLButtonElement).disabled) return;
          clearPress();
          pressKey.current = e.key;
          pressed.current = target;
          target.classList.add('is-pressed');
          // ArrowUp back sound plays in go(-1) on keyup; Down still snicks on press.
          if (e.key !== 'ArrowUp') playSnick();
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          if (!e.repeat) go(-1, 1);
        }
        return;
      }

      const inField = isTypingTarget(e.target);
      const navWhileTyping = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Backspace' || e.key === 'Enter';
      if (inField && !navWhileTyping) return;
      if (inField && e.key === 'Enter' && e.shiftKey) return;
      if (inField && e.key === 'Backspace' && (e.target as HTMLInputElement | HTMLTextAreaElement).value) return;

      const map: Record<string, string | undefined> = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        Backspace: 'up',
        Enter: s === 4 ? 'home' : 'down',
      };
      const dir = map[e.key];
      if (!dir) return;
      if ((s === 2 || s === 3) && (dir === 'up' || dir === 'down')) {
      } else if (s === 4 && (dir === 'down' || dir === 'home' || dir === 'up')) {
      } else return;

      e.preventDefault();
      if (e.repeat || pressKey.current || moving.current) return;
      const el = dir === 'home' ? controlFor('home') : controlFor(dir === 'up' ? 'up' : dir);
      if (!el || (el as HTMLButtonElement).disabled) return;
      pressKey.current = e.key;
      pressed.current?.classList.remove('is-pressed');
      pressed.current = el;
      el.classList.add('is-pressed');
      // Back sound plays in go(-1) on keyup; other dirs snick on press.
      if (dir !== 'up') playSnick();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!pressKey.current || e.key !== pressKey.current) return;
      const key = pressKey.current;
      clearPress();
      const map: Record<string, string | undefined> = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        Backspace: 'up',
        Enter: stepRef.current === 4 ? 'home' : 'down',
      };
      const dir = map[key];
      if (dir) activateDir(dir);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      clearPress();
    };
  }, [open, close]);

  const stepAttr = step === 4 ? 'done' : String(step);
  const showStep = open ? step : 1;
  const downLabel = showStep === 1 ? 'Next' : showStep === 2 ? 'Confirm' : 'Send';
  const downDisabled =
    showStep === 1 ? !service : showStep === 2 ? !project.trim() : showStep === 3 ? !email.trim() : false;

  return createPortal(
    <div
      ref={panel}
      className={`contact-panel${open ? '' : ' is-closed'}`}
      data-contact=""
      data-state={open ? 'open' : 'closed'}
      data-step={stepAttr}
      role="dialog"
      aria-modal={open ? true : undefined}
      aria-hidden={open ? undefined : true}
      aria-labelledby="contact-title"
      inert={open ? undefined : true}
    >
      <h2 id="contact-title" className="sr-only">
        Contact
      </h2>
      <form
        ref={hub}
        className="arrow-nav contact-hub is-controls"
        data-contact-hub=""
        data-chrome-vt={open ? '' : undefined}
        noValidate
        onSubmit={(e) => e.preventDefault()}
        onPointerMove={() => hub.current?.setAttribute('data-pointer', '')}
      >
        <p className="sr-only" aria-live="polite" data-contact-live="">
          {live}
        </p>
        <div className="arrow-stage">
          {showStep <= 3 && (
            <>
              <button
                type="button"
                className="arrow-back"
                aria-label="Back"
                data-contact-back={step > 1 ? '' : undefined}
                onClick={() => go(-1)}
              >
                {BACK_SVG}
              </button>
              <div className="contact-center" data-contact-center="">
                  <section className="contact-ask" data-contact-step="1" hidden={showStep !== 1}>
                    <h3 className="contact-ask-title" id="contact-ask-title">
                      What can i help you with?
                    </h3>
                    <div
                      className="contact-options"
                      role="group"
                      aria-labelledby="contact-ask-title"
                      onPointerOver={(e) => {
                        if (e.pointerType === 'touch') return;
                        if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
                        const btn = (e.target as Element).closest<HTMLElement>('.contact-option');
                        if (!btn) return;
                        tipHover.current = btn.dataset.service ?? '';
                        syncTip();
                      }}
                      onPointerOut={(e) => {
                        const next = (e.relatedTarget as Element | null)?.closest?.('.contact-option');
                        if (next && e.currentTarget.contains(next)) return;
                        tipHover.current = '';
                        syncTip();
                      }}
                      onFocus={(e) => {
                        const btn = (e.target as Element).closest<HTMLElement>('.contact-option');
                        if (!btn?.matches(':focus-visible')) return;
                        tipFocus.current = btn.dataset.service ?? '';
                        syncTip();
                      }}
                      onBlur={() => {
                        requestAnimationFrame(() => {
                          const active = document.activeElement as HTMLElement | null;
                          tipFocus.current = active?.matches('.contact-option:focus-visible')
                            ? (active.dataset.service ?? '')
                            : '';
                          syncTip();
                        });
                      }}
                    >
                      {contactChoiceRows.map((row, index) => (
                        <div className="contact-options-row" key={index}>
                          {row.map((value) => (
                            <button
                              key={value}
                              type="button"
                              className="contact-option"
                              data-row={index}
                              data-service={value}
                              data-chosen={service === value ? '' : undefined}
                              onClick={() => pickService(value)}
                            >
                              {value}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </section>
                  <div
                    className="contact-field"
                    data-contact-field=""
                    data-contact-step="2"
                    ref={field}
                    hidden={showStep !== 2}
                  >
                    <label className="sr-only" htmlFor="contact-project">
                      Describe your project
                    </label>
                    <textarea
                      ref={text}
                      id="contact-project"
                      name="project"
                      rows={1}
                      placeholder="Describe your project..."
                      value={project}
                      onChange={() => {}}
                      onInput={(e) => setProject(e.currentTarget.value)}
                    />
                  </div>
                  <div className="contact-field" data-contact-step="3" hidden={showStep !== 3}>
                    <label className="sr-only" htmlFor="contact-email">
                      Add your email
                    </label>
                    <input
                      ref={emailInput}
                      id="contact-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@mail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
              </div>
              <button
                type="button"
                className="arrow-pill"
                data-dir="down"
                data-contact-down=""
                disabled={downDisabled}
                onClick={() => {
                  if (showStep === 1) {
                    if (service) pickService(service);
                  } else go(1);
                }}
              >
                {downLabel}
              </button>
            </>
          )}

          {showStep === 4 && (
            <div className="contact-done-stack">
              <p className="contact-done" data-contact-msg="" ref={msgRef} tabIndex={-1}>
                {msg}
              </p>
              <button type="button" className="arrow-pill contact-home" onClick={goHome}>
                Go home
              </button>
            </div>
          )}
        </div>
        <p className="contact-legal">
          <a href="/privacy/">Privacy policy</a>
          <a href="/impressum/">Impressum</a>
        </p>
        {open && step === 1 && (
          <div
            ref={tipEl}
            id={CONTACT_TIP_ID}
            className="contact-speak arrow-speak-bubble"
            role="tooltip"
            hidden={!tip}
            data-from={tipFrom}
          >
            <svg className="arrow-speak-shape" aria-hidden="true">
              <path />
            </svg>
            <span className="contact-speak-copy">{tip ? contactChoiceDetail(tip) : ''}</span>
          </div>
        )}
      </form>
    </div>,
    document.body,
  );
}
