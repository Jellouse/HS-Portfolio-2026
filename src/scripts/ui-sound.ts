/** Site UI sounds. Samples live in /public/sounds; defaults are the studio pack. */

export type SoundSlotId =
  | 'tap'
  | 'select'
  | 'hover'
  | 'step'
  | 'back'
  | 'nav'
  | 'transition'
  | 'contactOpen'
  | 'contactClose'
  | 'menuOpen'
  | 'menuClose'
  | 'intro'
  | 'success'
  | 'error'
  | 'ambient';

export type SlotSource = 'synth' | 'sample' | 'none';

export type SlotConfig = {
  enabled: boolean;
  source: SlotSource;
  /** Public URL for sample slots, e.g. `/sounds/select.mp3`. */
  sampleId: string | null;
  volume: number;
  rate: number;
  detune: number;
  loop: boolean;
  fadeInMs: number;
  fadeOutMs: number;
  delayMs: number;
  throttleMs: number;
  randomOffset: boolean;
};

export type SoundConfig = {
  masterVolume: number;
  muted: boolean;
  respectReducedMotion: boolean;
  duckAmbient: boolean;
  duckAmount: number;
  slots: Record<SoundSlotId, SlotConfig>;
};

const BACK_SKIP_KEY = 'hs-sound-back-skip';
const BACK_SKIP_MS = 2500;
const SNICK_MS = 120;

const SLOT_IDS: SoundSlotId[] = [
  'tap',
  'select',
  'hover',
  'step',
  'back',
  'nav',
  'transition',
  'contactOpen',
  'contactClose',
  'menuOpen',
  'menuClose',
  'intro',
  'success',
  'error',
  'ambient',
];

type Note = {
  hz: number;
  to?: number;
  glide?: number;
  ms: number;
  gain: number;
  atk: number;
  at?: number;
  noise?: BiquadFilterType;
  q?: number;
};

const snick: Note[] = [
  { hz: 4800, ms: 7, gain: 0.14, noise: 'bandpass', q: 8, atk: 1 },
  { hz: 3240, ms: 7, gain: 0.069, noise: 'bandpass', q: 2, atk: 1 },
  { hz: 1120, to: 700, glide: 18, ms: 21, gain: 0.023, atk: 1 },
  { hz: 4800, ms: 7, gain: 0.035, noise: 'bandpass', q: 8, atk: 1, at: 90 },
];

const defaultSlot = (source: SlotSource = 'none', extra: Partial<SlotConfig> = {}): SlotConfig => ({
  enabled: source !== 'none',
  source,
  sampleId: null,
  volume: 1,
  rate: 1,
  detune: 0,
  loop: false,
  fadeInMs: 0,
  fadeOutMs: 0,
  delayMs: 0,
  throttleMs: 0,
  randomOffset: false,
  ...extra,
});

/** Tuned in the sound studio; shipped paths replace IndexedDB sample ids. */
export function defaultSoundConfig(): SoundConfig {
  return {
    masterVolume: 0.85,
    muted: false,
    respectReducedMotion: true,
    duckAmbient: false,
    duckAmount: 0.35,
    slots: {
      tap: defaultSlot('none', { enabled: false, volume: 0.13, rate: 0.82, detune: -100 }),
      select: defaultSlot('sample', {
        sampleId: '/sounds/select.mp3',
        volume: 0.13,
        rate: 2.76,
        detune: -970,
        throttleMs: 30,
      }),
      hover: defaultSlot('none', { enabled: false, volume: 0.4 }),
      step: defaultSlot('none', { enabled: false, volume: 0.02, rate: 2.17 }),
      back: defaultSlot('none', {
        enabled: false,
        source: 'sample',
        sampleId: '/sounds/success.mp3',
        rate: 1.87,
        detune: -1010,
        fadeOutMs: 2000,
      }),
      nav: defaultSlot('none', { enabled: false, source: 'synth' }),
      transition: defaultSlot('sample', {
        sampleId: '/sounds/transition.mp3',
        volume: 1,
        rate: 0.78,
        detune: -260,
        fadeInMs: 130,
      }),
      contactOpen: defaultSlot('none', {
        enabled: false,
        source: 'sample',
        sampleId: '/sounds/transition.mp3',
      }),
      contactClose: defaultSlot('none', {
        enabled: false,
        source: 'sample',
        sampleId: '/sounds/transition.mp3',
      }),
      menuOpen: defaultSlot('none', {
        enabled: false,
        source: 'sample',
        sampleId: '/sounds/transition.mp3',
      }),
      menuClose: defaultSlot('none', { enabled: false }),
      intro: defaultSlot('sample', {
        sampleId: '/sounds/intro.mp3',
        volume: 0.115,
        fadeInMs: 400,
      }),
      success: defaultSlot('sample', {
        sampleId: '/sounds/success.mp3',
        volume: 0.33,
      }),
      error: defaultSlot('sample', {
        sampleId: '/sounds/error.mp3',
        volume: 0.29,
      }),
      ambient: defaultSlot('none', {
        enabled: false,
        volume: 0.06,
        fadeInMs: 850,
        fadeOutMs: 600,
        randomOffset: true,
      }),
    },
  };
}

let config: SoundConfig = defaultSoundConfig();
let ac: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let master: GainNode | null = null;
let ambientGain: GainNode | null = null;
let duckGain: GainNode | null = null;
let ambientSource: AudioBufferSourceNode | null = null;
let ambientSampleId: string | null = null;
let duckTimer = 0;
let started = 0;
let lastDuration = SNICK_MS;
let skipNextTransition = false;
const buffers = new Map<string, AudioBuffer>();
const decoding = new Map<string, Promise<AudioBuffer | null>>();
const pendingSlots: SoundSlotId[] = [];
let resumeHooked = false;
let gestureArmed = false;
let introAwaiting = false;
let introStarting = false;
let booted = false;

function armGestureUnlock() {
  if (gestureArmed || typeof window === 'undefined') return;
  gestureArmed = true;
  const unlock = () => resumeUiAudio();
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true });
}

function flushPendingSounds() {
  if (pendingSlots.length) {
    const queued = pendingSlots.splice(0);
    for (const id of queued) void playUiSound(id, { fromQueue: true });
  }
  if (introAwaiting) void playIntroWhenReady();
}

async function playIntroWhenReady() {
  if (!introAwaiting || introStarting) return;
  introStarting = true;
  try {
    const slot = config.slots.intro;
    if (!slot?.enabled || slot.source === 'none') {
      introAwaiting = false;
      return;
    }
    if (slot.source === 'sample' && slot.sampleId) await ensureBuffer(slot.sampleId, 'high');
    if (!introAwaiting) return;
    const ctx = wake();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      armGestureUnlock();
      return;
    }
    void playUiSound('intro', { fromQueue: true });
  } finally {
    introStarting = false;
  }
}

function hookResume(ctx: AudioContext) {
  if (resumeHooked) return;
  resumeHooked = true;
  ctx.addEventListener('statechange', () => {
    if (ctx.state === 'running') flushPendingSounds();
  });
}

const wake = () => {
  const Ctx = window.AudioContext;
  if (!Ctx) return null;
  if (!ac) {
    ac = new Ctx();
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    master = ac.createGain();
    master.gain.value = config.muted ? 0 : config.masterVolume;
    duckGain = ac.createGain();
    duckGain.gain.value = 1;
    ambientGain = ac.createGain();
    ambientGain.gain.value = 0;
    duckGain.connect(master);
    ambientGain.connect(duckGain);
    master.connect(ac.destination);
    hookResume(ac);
  }
  if (ac.state !== 'running') ac.resume().then(() => flushPendingSounds()).catch(() => {});
  syncMasterGain();
  return ac;
};

export function resumeUiAudio() {
  const ctx = wake();
  if (!ctx) return;
  if (ctx.state === 'running') {
    flushPendingSounds();
    return;
  }
  ctx.resume().then(() => flushPendingSounds()).catch(() => {});
}

function syncMasterGain() {
  if (!master || !ac) return;
  const now = ac.currentTime;
  const target = config.muted ? 0.0001 : Math.max(0.0001, config.masterVolume);
  master.gain.cancelScheduledValues(now);
  master.gain.setTargetAtTime(target, now, 0.03);
}

function reducedMotionQuiet() {
  return config.respectReducedMotion && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function playSynthSnick(volume = 1) {
  if (!wake() || !ac || !noise || !master) return SNICK_MS;
  const base = ac.currentTime + 0.005;
  for (const note of snick) {
    const t0 = base + (note.at || 0) / 1000;
    const t1 = t0 + note.ms / 1000;
    const glide = note.glide ? t0 + note.glide / 1000 : t1;
    let head: AudioNode;
    let src: AudioBufferSourceNode | OscillatorNode;
    if (note.noise) {
      const buffer = ac.createBufferSource();
      buffer.buffer = noise;
      buffer.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = note.noise;
      filter.frequency.setValueAtTime(note.hz, t0);
      if (note.to) filter.frequency.exponentialRampToValueAtTime(note.to, glide);
      if (note.q !== undefined) filter.Q.value = note.q;
      buffer.connect(filter);
      src = buffer;
      head = filter;
    } else {
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.hz, t0);
      if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, glide);
      src = osc;
      head = osc;
    }
    const gain = ac.createGain();
    const attack = Math.min(note.atk / 1000, (note.ms / 1000) * 0.6);
    const peak = Math.max(0.0001, note.gain * volume);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    head.connect(gain).connect(master);
    if (src instanceof AudioBufferSourceNode) src.start(t0, Math.random() * 1.5);
    else src.start(t0);
    src.stop(t1 + 0.02);
  }
  return SNICK_MS;
}

async function ensureBuffer(id: string, priority: RequestPriority = 'auto'): Promise<AudioBuffer | null> {
  const hit = buffers.get(id);
  if (hit) return hit;
  const pending = decoding.get(id);
  if (pending) return pending;
  if (!wake() || !ac) return null;
  const work = (async () => {
    try {
      const res = await fetch(id, { priority });
      if (!res.ok) return null;
      const data = await res.arrayBuffer();
      const buf = await ac!.decodeAudioData(data.slice(0));
      buffers.set(id, buf);
      return buf;
    } catch {
      return null;
    } finally {
      decoding.delete(id);
    }
  })();
  decoding.set(id, work);
  return work;
}

function duckAmbientBrief(ms: number) {
  if (!config.duckAmbient || !duckGain || !ac || !ambientSource) return;
  const now = ac.currentTime;
  const amount = Math.max(0.05, Math.min(1, config.duckAmount));
  duckGain.gain.cancelScheduledValues(now);
  duckGain.gain.setTargetAtTime(amount, now, 0.04);
  window.clearTimeout(duckTimer);
  duckTimer = window.setTimeout(() => {
    if (!duckGain || !ac) return;
    duckGain.gain.setTargetAtTime(1, ac.currentTime, 0.12);
  }, Math.max(120, ms));
}

function startSampleVoice(slotId: SoundSlotId, slot: SlotConfig, buf: AudioBuffer) {
  if (!wake() || !ac || !master || !slot.sampleId) return 0;
  const rate = Math.max(0.25, Math.min(4, slot.rate || 1));
  const delay = Math.max(0, slot.delayMs) / 1000;
  const t0 = ac.currentTime + 0.005 + delay;
  const fadeIn = Math.max(0, slot.fadeInMs) / 1000;
  const fadeOut = Math.max(0, slot.fadeOutMs) / 1000;
  const loop = slot.loop || slotId === 'ambient';
  const duration = loop ? Math.max(400, fadeIn * 1000 + 400) : (buf.duration / rate) * 1000;
  const peak = Math.max(0.0001, slot.volume);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  src.detune.value = slot.detune;
  src.loop = loop;
  const offset = slot.randomOffset ? Math.random() * Math.max(0, buf.duration * 0.85) : 0;

  if (slotId === 'ambient') {
    stopAmbient(false);
    if (!ambientGain) return 0;
    src.connect(ambientGain);
    ambientGain.gain.cancelScheduledValues(t0);
    ambientGain.gain.setValueAtTime(0.0001, t0);
    if (fadeIn > 0) ambientGain.gain.exponentialRampToValueAtTime(peak, t0 + fadeIn);
    else ambientGain.gain.setValueAtTime(peak, t0);
    ambientSource = src;
    ambientSampleId = slot.sampleId;
    src.start(t0, offset);
    return duration;
  }

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  if (fadeIn > 0) gain.gain.exponentialRampToValueAtTime(peak, t0 + fadeIn);
  else gain.gain.setValueAtTime(peak, t0);

  if (!loop && fadeOut > 0) {
    const end = t0 + buf.duration / rate;
    const fadeAt = Math.max(t0 + fadeIn, end - fadeOut);
    gain.gain.setValueAtTime(peak, fadeAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
  }

  src.connect(gain).connect(master);
  src.start(t0, loop ? offset : 0);
  if (!loop) src.stop(t0 + buf.duration / rate + 0.02);
  duckAmbientBrief(Math.min(duration, 900));
  return duration;
}

async function playSample(slotId: SoundSlotId, slot: SlotConfig) {
  if (!slot.sampleId) return 0;
  const cached = buffers.get(slot.sampleId);
  if (cached) return startSampleVoice(slotId, slot, cached);
  const buf = await ensureBuffer(slot.sampleId);
  if (!buf) return 0;
  return startSampleVoice(slotId, slot, buf);
}

export function stopAmbient(fade = true) {
  if (!ambientSource || !ac || !ambientGain) {
    ambientSource = null;
    ambientSampleId = null;
    return;
  }
  const src = ambientSource;
  ambientSource = null;
  ambientSampleId = null;
  const now = ac.currentTime;
  const fadeOut = fade ? Math.max(0.05, config.slots.ambient.fadeOutMs / 1000) : 0.02;
  ambientGain.gain.cancelScheduledValues(now);
  ambientGain.gain.setTargetAtTime(0.0001, now, fadeOut / 3);
  window.setTimeout(() => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  }, fadeOut * 1000 + 40);
}

function readBackSkipAt() {
  try {
    const raw = sessionStorage.getItem(BACK_SKIP_KEY);
    if (!raw) return 0;
    const at = Number(raw);
    return Number.isFinite(at) ? at : 0;
  } catch {
    return 0;
  }
}

export function peekBackSkip() {
  if (skipNextTransition) return true;
  const at = readBackSkipAt();
  if (!at) return false;
  if (Date.now() - at > BACK_SKIP_MS) {
    try {
      sessionStorage.removeItem(BACK_SKIP_KEY);
    } catch {
      /* private mode */
    }
    return false;
  }
  return true;
}

function consumeBackSkip() {
  if (!peekBackSkip()) return false;
  skipNextTransition = false;
  try {
    sessionStorage.removeItem(BACK_SKIP_KEY);
  } catch {
    /* private mode */
  }
  return true;
}

export async function playUiSound(
  slotId: SoundSlotId,
  opts: { force?: boolean; fromQueue?: boolean } = {},
) {
  if (
    reducedMotionQuiet() &&
    slotId !== 'tap' &&
    slotId !== 'select' &&
    slotId !== 'step' &&
    slotId !== 'back' &&
    !opts.force
  ) {
    return 0;
  }
  if ((slotId === 'transition' || slotId === 'nav') && !opts.force && consumeBackSkip()) return 0;
  const slot = config.slots[slotId];
  if (!slot || (!slot.enabled && !opts.force) || slot.source === 'none') return 0;
  if (config.muted && !opts.force) return 0;

  if (slotId === 'intro' && !opts.fromQueue && !opts.force) {
    introAwaiting = true;
    void playIntroWhenReady();
    return 0;
  }

  const ctx = wake();
  if (!ctx) return 0;
  if (ctx.state !== 'running') {
    if (!pendingSlots.includes(slotId)) pendingSlots.push(slotId);
    armGestureUnlock();
    return 0;
  }

  if (slotId === 'intro') introAwaiting = false;

  let ms = 0;
  if (slot.source === 'synth') {
    ms = playSynthSnick(slot.volume);
    duckAmbientBrief(ms);
  } else if (slot.source === 'sample') {
    const cached = slot.sampleId ? buffers.get(slot.sampleId) : null;
    if (cached) ms = startSampleVoice(slotId, slot, cached);
    else void playSample(slotId, slot);
  }

  if (slotId === 'tap' || slotId === 'select' || slotId === 'step' || slotId === 'back') {
    started = performance.now();
    lastDuration = Math.max(40, Math.min(ms || SNICK_MS, 400));
  }
  return ms;
}

export const playSnick = () => {
  void playUiSound('tap');
};

export function playSelectSound() {
  void playUiSound('select');
}

function backSlotArmed() {
  const slot = config.slots.back;
  return slot.enabled && slot.source !== 'none';
}

export function playBackSound() {
  if (backSlotArmed()) {
    armBackTransitionSuppress();
    void playUiSound('back');
    return;
  }
  void playUiSound('tap');
}

export function backOwnsTransition() {
  return backSlotArmed();
}

export function armBackTransitionSuppress() {
  if (!backSlotArmed()) return;
  skipNextTransition = true;
  try {
    sessionStorage.setItem(BACK_SKIP_KEY, String(Date.now()));
  } catch {
    /* private mode */
  }
}

export function clearBackSkip() {
  skipNextTransition = false;
  try {
    sessionStorage.removeItem(BACK_SKIP_KEY);
  } catch {
    /* private mode */
  }
}

export function snickRemaining(): number {
  if (!started) return 0;
  return Math.max(0, lastDuration - (performance.now() - started));
}

/** Prefetch enabled samples and arm unlock for autoplay-gated browsers. */
export function bootUiSounds() {
  if (booted || typeof window === 'undefined') return;
  booted = true;
  const intro = config.slots.intro;
  if (intro.enabled && intro.source === 'sample' && intro.sampleId) {
    void ensureBuffer(intro.sampleId, 'high');
  }
  for (const id of SLOT_IDS) {
    if (id === 'intro') continue;
    const slot = config.slots[id];
    if (slot.enabled && slot.source === 'sample' && slot.sampleId) void ensureBuffer(slot.sampleId);
  }
  armGestureUnlock();
  resumeUiAudio();
}
