declare global {
  interface Window {
    __hsTimerClose?: boolean;
  }
}

export function initSiteChrome() {
  document.querySelectorAll<HTMLImageElement>('.frame img').forEach((img) => {
    const mark = () => {
      img.classList.add('is-ready');
      const frame = img.closest<HTMLElement>('.frame');
      if (!frame || !frame.classList.contains('is-alpha')) return;
      frame.style.backgroundImage = 'none';
    };
    if (img.complete) mark();
    else img.addEventListener('load', mark, { once: true });
  });

  document.querySelectorAll<HTMLElement>('.site-header').forEach((header) => {
    const sync = () => {
      header.classList.toggle('is-time-open', !!header.querySelector('.who.is-open'));
      const open = !!header.querySelector('.contact.is-open');
      const was = header.classList.contains('is-menu-open');
      header.classList.toggle('is-menu-open', open);
      if (open) header.classList.remove('is-menu-fade', 'is-menu-snap');

      if (was && !open) {
        const cls = window.__hsTimerClose ? 'is-menu-fade' : 'is-menu-snap';
        window.__hsTimerClose = false;
        header.classList.remove('is-menu-fade', 'is-menu-snap');
        header.classList.add(cls);
        setTimeout(() => header.classList.remove(cls), 700);
      }
    };
    new MutationObserver((list) => {
      if (list.some((m) => m.target !== header)) sync();
    }).observe(header, { subtree: true, attributes: true, attributeFilter: ['class'] });
    sync();
  });

  let autoClose = 0;
  const armClose = (el: Element) => {
    clearTimeout(autoClose);
    if (!el.classList.contains('is-open')) return;
    if (!window.matchMedia('(max-width: 759px)').matches) return;
    autoClose = window.setTimeout(() => {
      window.__hsTimerClose = true;
      el.classList.remove('is-open');
      setTimeout(() => {
        window.__hsTimerClose = false;
      }, 0);
    }, 5000);
  };

  document.querySelectorAll<HTMLElement>('.contact').forEach((el) => {
    const button = el.querySelector('.contact-label');
    if (!button) return;
    button.addEventListener('click', () => {
      if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      el.classList.toggle('is-open');
      if (el.classList.contains('is-open')) {
        document.querySelectorAll('.who.is-open').forEach((who) => {
          who.classList.remove('is-open');
        });
      }
      armClose(el);
    });
  });

  document.querySelectorAll<HTMLElement>('.who').forEach((who) => {
    const link = who.querySelector('a');
    if (!link) return;
    link.addEventListener('click', (event) => {
      if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      if (!window.matchMedia('(max-width: 759px)').matches) return;
      event.preventDefault();
      who.classList.toggle('is-open');
      if (who.classList.contains('is-open')) {
        document.querySelectorAll('.contact.is-open').forEach((el) => {
          el.classList.remove('is-open');
        });
      }
      armClose(who);
    });
  });

  const closeOutside = (event: Event) => {
    const target = event.target as Node | null;
    document.querySelectorAll('.contact.is-open, .who.is-open').forEach((el) => {
      if (target && !el.contains(target)) el.classList.remove('is-open');
    });
  };
  document.addEventListener('click', closeOutside);
  document.addEventListener('pointerdown', closeOutside);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document.querySelectorAll('.contact.is-open').forEach((el) => {
      el.classList.remove('is-open');
    });
  });

  const marks = Array.from(document.querySelectorAll<HTMLElement>('.mark')).filter(
    (m) => !m.closest('[hidden]') && !m.classList.contains('mark-blob') && !m.classList.contains('mark-face'),
  );
  if (!marks.length) return;

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const raw = getComputedStyle(marks[0]).getPropertyValue('--mark-scale').trim();
  const parsed = parseFloat(raw);
  const rest = parsed && parsed > 0 ? parsed : 1;
  let current = rest;
  let target = rest;
  let frame = 0;

  const paint = () => {
    const value = current.toFixed(4);
    marks.forEach((mark) => mark.style.setProperty('--mark-scale', value));
  };

  const tick = () => {
    current += (target - current) * 0.12;
    if (Math.abs(target - current) < 0.0008) {
      current = target;
      paint();
      frame = 0;
      return;
    }
    paint();
    frame = requestAnimationFrame(tick);
  };

  const wake = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const stretchMax = () => {
    const max = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--mark-stretch-max'),
    );
    return !max || max < rest ? Math.max(1.35, rest * 1.15) : max;
  };

  window.addEventListener('pointermove', (event) => {
    if (!fine.matches || reduce.matches || event.pointerType === 'touch') return;
    const distance = Math.abs(event.clientX - window.innerWidth / 2);
    const reach = Math.min(1, distance / (window.innerWidth / 2));
    target = rest + (stretchMax() - rest) * reach * reach;
    wake();
  });

  document.documentElement.addEventListener('pointerleave', () => {
    target = rest;
    wake();
  });
}
