/**
 * Scatter layout for category gallery pages.
 * Organic mid-board field matched to the johann.space Analogue Store references:
 * seeded tilt, true rotated-rect separation (no image overlap), irregular lanes.
 * Deterministic from seed. Scales with any tile count.
 */

/** Category galleries ship `pages`; shop keeps `slides`. Safe for client scripts. */
export function isScatterGallery(node) {
  return !!node && node.kind === 'gallery' && Array.isArray(node.pages) && node.pages.length > 0;
}

export function galleryPageCount(node) {
  if (!node || node.kind !== 'gallery') return 0;
  if (Array.isArray(node.pages) && node.pages.length) return node.pages.length;
  return Array.isArray(node.slides) ? node.slides.length : 0;
}

const MARGIN = 16;
// Desktop reference tilts stay mild (~3–12°). Phone allows a few steeper accents.
const MAX_ROT = 12;
const MAX_ROT_PORTRAIT = 34;
const FILL = 0.34;
const FILL_PORTRAIT = 0.54;
// Visual gutter between rotated tiles (OBB), not the inflated AABB.
const PAD = 4;
const PAD_PORTRAIT = 12;
const TARGET_ASPECT = 1.15;

function hashSeed(input) {
  let h = 2166136261;
  const text = String(input || 'scatter');
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function rotatedBox(w, h, rotDeg) {
  const rad = (rotDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    w: w * c + h * s,
    h: w * s + h * c,
  };
}

/** Corners of a centre-posed rotated rect, CCW. */
function obbCorners(body) {
  const rad = (body.rot * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return local.map(([x, y]) => [body.cx + x * c - y * s, body.cy + x * s + y * c]);
}

function projectAxis(corners, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const [x, y] of corners) {
    const d = x * axis[0] + y * axis[1];
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

/**
 * True rotated-rect overlap (SAT). Optional padding grows each body outward.
 * Matches the reference: AABBs may nestle while the photos stay clear.
 */
function overlaps(a, b, padding = 0) {
  const grow = padding / 2;
  const aa = grow > 0 ? { ...a, w: a.w + padding, h: a.h + padding } : a;
  const bb = grow > 0 ? { ...b, w: b.w + padding, h: b.h + padding } : b;
  const ca = obbCorners(aa);
  const cb = obbCorners(bb);
  const axes = [
    [ca[1][0] - ca[0][0], ca[1][1] - ca[0][1]],
    [ca[3][0] - ca[0][0], ca[3][1] - ca[0][1]],
    [cb[1][0] - cb[0][0], cb[1][1] - cb[0][1]],
    [cb[3][0] - cb[0][0], cb[3][1] - cb[0][1]],
  ];
  for (const [ax, ay] of axes) {
    const len = Math.hypot(ax, ay) || 1;
    const axis = [ax / len, ay / len];
    const pa = projectAxis(ca, axis);
    const pb = projectAxis(cb, axis);
    if (pa.max < pb.min || pb.max < pa.min) return false;
  }
  return true;
}

function overlapFraction(a, b) {
  // Approximate with AABB of the rotated bodies for metrics only.
  const aa = rotatedBox(a.w, a.h, a.rot);
  const bb = rotatedBox(b.w, b.h, b.rot);
  const al = a.cx - aa.w / 2;
  const ar = a.cx + aa.w / 2;
  const at = a.cy - aa.h / 2;
  const ab = a.cy + aa.h / 2;
  const bl = b.cx - bb.w / 2;
  const br = b.cx + bb.w / 2;
  const bt = b.cy - bb.h / 2;
  const bbottom = b.cy + bb.h / 2;
  const iw = Math.max(0, Math.min(ar, br) - Math.max(al, bl));
  const ih = Math.max(0, Math.min(ab, bbottom) - Math.max(at, bt));
  const inter = iw * ih;
  if (inter <= 0) return 0;
  // Only count as overlap if the true OBBs also collide.
  if (!overlaps(a, b, 0)) return 0;
  return inter / Math.min(Math.max(1, a.w * a.h), Math.max(1, b.w * b.h));
}

function inBounds(body, board, margin) {
  const box = rotatedBox(body.w, body.h, body.rot);
  const halfW = box.w / 2;
  const halfH = box.h / 2;
  return (
    body.cx - halfW >= margin - 0.5 &&
    body.cx + halfW <= board.width - margin + 0.5 &&
    body.cy - halfH >= margin - 0.5 &&
    body.cy + halfH <= board.height - margin + 0.5
  );
}

/**
 * Chrome holes for a full-bleed phone board.
 * Only back + bottom pill: L/R float over tiles.
 * @param {{ width: number, height: number }} board
 * @param {{ control?: number, pad?: number }=} opts
 * @returns {{ x: number, y: number, w: number, h: number }[]}
 */
export function phoneChromeHoles(board, opts = {}) {
  const control = opts.control ?? 48;
  const pad = opts.pad ?? 20;
  const w = board.width;
  const h = board.height;
  if (w <= 0 || h <= 0) return [];
  const gap = 8;
  const backW = control + gap * 2;
  const backH = control + gap * 2;
  const bottomH = Math.round(control * 1.15 + gap);
  const pillW = Math.round(Math.min(w * 0.42, control * 4.2));
  return [
    { x: Math.round((w - backW) / 2), y: Math.max(0, pad - gap), w: backW, h: backH },
    {
      x: Math.round((w - pillW) / 2),
      y: Math.round(h - bottomH - gap),
      w: pillW,
      h: bottomH,
    },
  ];
}

function hitsHole(body, holes, pad = 1) {
  if (!holes.length) return false;
  const box = rotatedBox(body.w, body.h, body.rot);
  const left = body.cx - box.w / 2;
  const right = body.cx + box.w / 2;
  const top = body.cy - box.h / 2;
  const bottom = body.cy + box.h / 2;
  for (const hole of holes) {
    if (
      right > hole.x - pad &&
      left < hole.x + hole.w + pad &&
      bottom > hole.y - pad &&
      top < hole.y + hole.h + pad
    ) {
      return true;
    }
  }
  return false;
}

function fits(body, placed, board, padding, margin, holes = []) {
  if (!inBounds(body, board, margin)) return false;
  if (hitsHole(body, holes)) return false;
  for (const other of placed) {
    if (overlaps(body, other, padding)) return false;
  }
  return true;
}

function boundsOf(list) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const item of list) {
    const box = rotatedBox(item.w, item.h, item.rot);
    minX = Math.min(minX, item.cx - box.w / 2);
    maxX = Math.max(maxX, item.cx + box.w / 2);
    minY = Math.min(minY, item.cy - box.h / 2);
    maxY = Math.max(maxY, item.cy + box.h / 2);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    w: maxX - minX,
    h: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    aspect: (maxX - minX) / Math.max(1, maxY - minY),
  };
}

// Traced centres from the clean Analogue Store PNGs (normalised 0–1).
const PHONE_REF_SLOTS = [
  [0.213, 0.085],
  [0.784, 0.096],
  [0.379, 0.235],
  [0.744, 0.251],
  [0.173, 0.372],
  [0.722, 0.418],
  [0.353, 0.552],
  [0.823, 0.593],
  [0.229, 0.692],
  [0.62, 0.741],
];
const DESKTOP_REF_SLOTS = [
  [0.704, 0.16],
  [0.386, 0.201],
  [0.188, 0.218],
  [0.823, 0.405],
  [0.601, 0.459],
  [0.356, 0.49],
  [0.671, 0.704],
  [0.474, 0.761],
  [0.876, 0.776],
  [0.237, 0.801],
];
// Normalised tile widths from the same traces (height follows aspect).
const PHONE_REF_WIDTHS = [0.384, 0.35, 0.24, 0.373, 0.238, 0.384, 0.388, 0.266, 0.391, 0.348];
const DESKTOP_REF_WIDTHS = [0.21, 0.128, 0.209, 0.21, 0.202, 0.211, 0.189, 0.112, 0.109, 0.189];

/**
 * Irregular field slots from the traced references.
 * Same count reuses the measured centres; other counts resample that rhythm.
 */
function fieldSlots(count, board, portrait, rand) {
  const cx0 = board.width / 2;
  const template = portrait ? PHONE_REF_SLOTS : DESKTOP_REF_SLOTS;
  const pick = [];
  if (count <= template.length) {
    // Evenly sample the reference rhythm so fewer tiles keep the same shape.
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0 : i / (count - 1);
      const idx = Math.round(t * (template.length - 1));
      pick.push(template[idx]);
    }
  } else {
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const pos = t * (template.length - 1);
      const i0 = Math.floor(pos);
      const i1 = Math.min(template.length - 1, i0 + 1);
      const u = pos - i0;
      const a = template[i0];
      const b = template[i1];
      pick.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
  }
  // Tiny seeded jitter so different seeds don't stack identically, but stay close.
  return pick.map(([nx, ny]) => ({
    cx: nx * board.width + (rand() - 0.5) * board.width * 0.02,
    cy: ny * board.height + (rand() - 0.5) * board.height * 0.015,
    // Keep a soft pull strength marker for scoring.
    anchor: true,
  }));
}

/**
 * @param {{ width: number, height: number }[]} items natural sizes
 * @param {{ width: number, height: number }} board
 * @param {{ seed?: string, padding?: number, margin?: number, holes?: { x: number, y: number, w: number, h: number }[] }=} options
 * @returns {{ x: number, y: number, w: number, h: number, rot: number }[]}
 */
export function layoutScatter(items, board, options = {}) {
  const count = items.length;
  if (!count || board.width <= 0 || board.height <= 0) return [];

  const portrait = board.height > board.width * 1.05;
  const padding = options.padding ?? (portrait ? PAD_PORTRAIT : PAD);
  const margin = options.margin ?? (portrait ? Math.max(8, Math.round(board.width * 0.02)) : MARGIN);
  const holes = Array.isArray(options.holes) ? options.holes : [];
  const rand = mulberry32(hashSeed(options.seed));
  const innerW = Math.max(1, board.width - margin * 2);
  const innerH = Math.max(1, board.height - margin * 2);
  const cx0 = board.width / 2;
  const cy0 = board.height / 2;

  const rotCap = portrait ? MAX_ROT_PORTRAIT : MAX_ROT;
  // Rotation mix from the clean references:
  // desktop mostly ±3–12°; phone mostly mild with a few square accents up to ~33°.
  const phoneAccentRots = [13, 3, 19, 2, 33, 17, 5, 24, 4, 3];
  const deskAccentRots = [5, 5, 13, 11, 9, 4, 3, 3, 5, 3];
  const rots = items.map((item, i) => {
    const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
    const squareish = aspect > 0.85 && aspect < 1.2;
    const template = portrait ? phoneAccentRots : deskAccentRots;
    const base = template[i % template.length];
    // Keep the measured magnitude, jitter a little, flip sign organically.
    let mag = base * (0.85 + rand() * 0.3);
    if (!portrait) mag = Math.min(mag, rotCap);
    if (portrait && !squareish) mag = Math.min(mag, 18);
    if (portrait && squareish && base >= 16) mag = Math.min(Math.max(mag, base * 0.9), rotCap);
    // Reference frames lean clockwise, but keep at least some counter-tilts.
    let sign = rand() < (portrait ? 0.22 : 0.2) ? -1 : 1;
    if (i === 0) sign = -1;
    if (i === 1) sign = 1;
    return sign * mag;
  });

  const jitters = items.map(() => (rand() - 0.5) * 18);
  // Keep item index order so aspect mix lines up with the traced slot rhythm.
  const order = items.map((_, i) => i);

  const cloudH = portrait ? innerH * (count <= 5 ? 0.7 : count <= 8 ? 0.74 : 0.78) : innerH;
  const cloudW = portrait ? innerW * 0.98 : innerW;
  const rx = cloudW / 2;
  const ry = cloudH / 2;

  const baseFill = portrait ? FILL_PORTRAIT : FILL;
  // Sparse pages use more of the board; dense ones stay closer to the trace.
  const fill =
    count >= 10
      ? baseFill * (portrait ? 1.12 : 0.95)
      : count <= 2
        ? baseFill * (portrait ? 1.22 : 1.55)
        : count <= 4
          ? baseFill * (portrait ? 1.16 : 1.35)
          : baseFill * (portrait ? 1.08 : 1);
  let budget = ((portrait ? cloudW * cloudH : innerW * innerH) * fill) / count;

  const widthTemplate = portrait ? PHONE_REF_WIDTHS : DESKTOP_REF_WIDTHS;
  const sizeFor = (item, scale = 1, index = 0) => {
    const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
    let w;
    let h;
    if (count === widthTemplate.length) {
      // Same count as the traced field: start from measured widths.
      w = board.width * widthTemplate[index % widthTemplate.length] * scale;
      h = w / aspect;
    } else {
      // Mild per-tile scale so sparse boards do not look uniform.
      const variety = 0.82 + ((index * 37 + count * 11) % 100) / 100 * 0.42;
      w = Math.sqrt(budget * scale * scale * aspect) * variety;
      h = w / aspect;
    }
    // Few tiles may take a larger share; dense boards keep the trace caps.
    const maxW =
      (portrait ? cloudW : innerW) *
      (portrait
        ? count <= 5
          ? 0.56
          : count <= 8
            ? 0.44
            : 0.4
        : count <= 2
          ? 0.4
          : count <= 4
            ? 0.34
            : count <= 6
              ? 0.26
              : 0.21);
    const maxH =
      (portrait ? cloudH : innerH) *
      (portrait
        ? count <= 5
          ? 0.26
          : count <= 8
            ? 0.18
            : 0.16
        : count <= 2
          ? 0.42
          : count <= 4
            ? 0.36
            : 0.28);
    if (w > maxW) {
      w = maxW;
      h = w / aspect;
    }
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    return {
      w: Math.max(24, Math.round(w)),
      h: Math.max(24, Math.round(h)),
    };
  };

  const cloudAspect = portrait
    ? cloudW / Math.max(1, cloudH)
    : Math.min(TARGET_ASPECT, Math.max(0.85, Math.sqrt(innerW / Math.max(innerH, 1))));
  const spiralX = Math.sqrt(Math.max(cloudAspect, 0.7));
  const spiralY = 1 / Math.sqrt(Math.max(cloudAspect, 0.7));
  const aspectTarget = portrait ? 0.7 : TARGET_ASPECT;
  const aspectFloor = portrait ? 0.55 : 0.75;

  const inCloud = (body, pad = 1.08) => {
    if (!portrait) return true;
    const ex = (body.cx - cx0) / (rx * pad);
    const ey = (body.cy - cy0) / (ry * pad);
    return ex * ex + ey * ey <= 1;
  };

  const slots = fieldSlots(count, board, portrait, rand);

  const pack = (scale) => {
    const next = new Array(count);
    const seated = [];
    for (let s = 0; s < order.length; s += 1) {
      const index = order[s];
      const item = items[index];
      const { w, h } = sizeFor(item, scale, index);
      const rot = rots[index];
      let best = null;
      let bestScore = Infinity;
      let fallback = null;
      let fallbackScore = Infinity;

      const candidates = [{ cx: cx0, cy: cy0, r: 0 }];
      const slot = slots[index] || slots[s];
      if (slot) {
        const jx = jitters[index] * 0.8;
        const jy = jitters[(index + 3) % count] * 0.8;
        candidates.push(
          { cx: slot.cx + jx, cy: slot.cy + jy, r: 0 },
          { cx: slot.cx - jy, cy: slot.cy + jx * 0.4, r: 8 },
          { cx: slot.cx + jy * 0.6, cy: slot.cy - jx * 0.5, r: 8 },
          { cx: slot.cx + (rand() - 0.5) * w * 0.4, cy: slot.cy + (rand() - 0.5) * h * 0.4, r: 12 },
        );
      }
      if (seated.length) {
        const lane = Math.max(40, Math.round(w * 0.65 + padding));
        const stepY = Math.max(36, Math.round(h * 0.7 + padding));
        const nudge = jitters[index] * 0.3;
        for (const other of seated) {
          candidates.push(
            { cx: other.cx - lane, cy: other.cy + nudge, r: lane },
            { cx: other.cx + lane, cy: other.cy - nudge, r: lane },
            { cx: other.cx - lane * 0.45, cy: other.cy - stepY, r: lane },
            { cx: other.cx + lane * 0.45, cy: other.cy - stepY, r: lane },
            { cx: other.cx - lane * 0.45, cy: other.cy + stepY, r: lane },
            { cx: other.cx + lane * 0.45, cy: other.cy + stepY, r: lane },
          );
        }
      }
      const golden = Math.PI * (3 - Math.sqrt(5));
      const jitter = jitters[index];
      const steps = portrait ? 420 : 320;
      for (let k = 0; k < steps; k += 1) {
        const t = (k + 0.5) / steps;
        const rNorm = Math.sqrt(t);
        const a = k * golden + index * 0.85 + jitter * 0.02;
        candidates.push({
          cx: cx0 + Math.cos(a) * rNorm * rx * spiralX * 0.95,
          cy: cy0 + Math.sin(a) * rNorm * ry * spiralY * (portrait ? 0.85 : 0.95),
          r: rNorm * Math.min(rx, ry),
        });
      }

      const before = seated.length ? boundsOf(seated) : null;

      for (const spot of candidates) {
        const body = {
          cx: Math.round(spot.cx),
          cy: Math.round(spot.cy),
          w,
          h,
          rot,
        };
        if (!fits(body, seated, board, padding, margin, holes)) continue;

        const after = boundsOf(seated.concat(body));
        const distBoard = Math.hypot(body.cx - cx0, body.cy - cy0);
        const wide = Math.max(0, after.aspect - aspectTarget);
        const tall = Math.max(0, aspectFloor - after.aspect);
        const widen =
          before && after.w > before.w + 4 && after.aspect > before.aspect
            ? -140
            : before && after.h > before.h + 10 && after.aspect < before.aspect
              ? 160
              : 0;
        // Prefer off-centre seats so the field doesn't collapse into a spine.
        const column =
          portrait && seated.length >= 1
            ? Math.max(0, board.width * 0.12 - Math.abs(body.cx - cx0)) * 3
            : 0;
        const side = portrait ? -Math.min(board.width * 0.2, Math.abs(body.cx - cx0)) * 1.1 : 0;
        const slotPull =
          slot != null ? Math.hypot(body.cx - slot.cx, body.cy - slot.cy) * (portrait ? 2.6 : 1.6) : 0;
        // Penalise sitting on the same x as a neighbour (brick look).
        let align = 0;
        for (const other of seated) {
          const dx = Math.abs(body.cx - other.cx);
          const dy = Math.abs(body.cy - other.cy);
          if (dx < board.width * 0.06) align += 90;
          if (dy < board.height * 0.035) align += 50;
        }

        const score =
          distBoard * (portrait ? 0.35 : 3.2) +
          wide * wide * 24000 +
          tall * tall * (portrait ? 400000 : 24000) +
          widen +
          column +
          side +
          slotPull +
          align;

        if (inCloud(body)) {
          if (score < bestScore) {
            bestScore = score;
            best = body;
            if (seated.length === 0 && distBoard < 18) break;
          }
        } else if (score < fallbackScore) {
          fallbackScore = score;
          fallback = body;
        }
      }

      const found = best || fallback;
      if (!found) return null;
      seated.push(found);
      next[index] = found;
    }
    return next;
  };

  let placed = null;

  // Seat on traced field slots at target size, then separate with OBB pushes.
  // Prefer keeping scale=1 (reference size). Fall back to zero padding before shrinking.
  {
    const usingTrace = count === widthTemplate.length;
    const padSchedule = usingTrace ? [padding, Math.max(0, padding - 2), 0] : [padding];
    outer: for (const padTry of padSchedule) {
      let scale = 1;
      const attempts = usingTrace ? 8 : 14;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const next = new Array(count);
        for (let s = 0; s < count; s += 1) {
          const index = order[s];
          const slot = slots[index] || slots[s] || { cx: cx0, cy: cy0 };
          const { w, h } = sizeFor(items[index], scale, index);
          const jx = jitters[index] * (usingTrace ? 0.08 : 0.55);
          const jy = jitters[(index + 3) % count] * (usingTrace ? 0.08 : 0.55);
          next[index] = {
            cx: Math.round(slot.cx + jx),
            cy: Math.round(slot.cy + jy),
            w,
            h,
            rot: rots[index],
          };
        }
        for (let step = 0; step < 56; step += 1) {
          let moved = false;
          for (let i = 0; i < count; i += 1) {
            for (let j = i + 1; j < count; j += 1) {
              const a = next[i];
              const b = next[j];
              if (!overlaps(a, b, padTry)) continue;
              let dx = b.cx - a.cx;
              let dy = b.cy - a.cy;
              const dist = Math.hypot(dx, dy) || 1;
              const aa = rotatedBox(a.w, a.h, a.rot);
              const bb = rotatedBox(b.w, b.h, b.rot);
              const need =
                Math.max(
                  (aa.w + bb.w) / 2 + padTry - Math.abs(dx),
                  (aa.h + bb.h) / 2 + padTry - Math.abs(dy),
                  2,
                ) * 0.4;
              dx = (dx / dist) * need;
              dy = (dy / dist) * need;
              a.cx = Math.round(a.cx - dx);
              a.cy = Math.round(a.cy - dy);
              b.cx = Math.round(b.cx + dx);
              b.cy = Math.round(b.cy + dy);
              moved = true;
            }
          }
          for (let i = 0; i < count; i += 1) {
            const body = next[i];
            const box = rotatedBox(body.w, body.h, body.rot);
            body.cx = Math.min(
              board.width - margin - box.w / 2,
              Math.max(margin + box.w / 2, body.cx),
            );
            body.cy = Math.min(
              board.height - margin - box.h / 2,
              Math.max(margin + box.h / 2, body.cy),
            );
            if (hitsHole(body, holes)) {
              body.cy += body.cy > cy0 ? -10 : 10;
              body.cx += body.cx > cx0 ? 6 : -6;
            }
          }
          if (!moved) break;
        }
        let clean = true;
        for (let i = 0; i < count; i += 1) {
          if (!inBounds(next[i], board, margin) || hitsHole(next[i], holes)) {
            clean = false;
            break;
          }
          for (let j = i + 1; j < count; j += 1) {
            if (overlaps(next[i], next[j], 0)) {
              clean = false;
              break;
            }
          }
          if (!clean) break;
        }
        if (clean) {
          placed = next;
          break outer;
        }
        // Only shrink after zero-padding has been tried for traced fields.
        if (!usingTrace || padTry === 0) scale *= 0.93;
        else break;
      }
    }
  }

  if (!placed) {
    let lo = portrait ? 0.5 : 0.4;
    let hi = portrait ? 1.15 : 1.08;
    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) / 2;
      const trial = pack(mid);
      if (trial) {
        placed = trial;
        lo = mid;
      } else {
        hi = mid;
      }
    }
  }
  if (!placed) {
    let scale = 1;
    const shrink = portrait ? 0.9 : 0.86;
    for (let attempt = 0; attempt < 14; attempt += 1) {
      placed = pack(scale);
      if (placed) break;
      scale *= shrink;
    }
  }
  if (!placed) {
    placed =
      pack(0.25) ||
      items.map((item, index) => {
        const { w, h } = sizeFor(item, 0.25, index);
        return { cx: cx0, cy: cy0, w, h, rot: rots[index] };
      });
  }

  const toPose = (body) => ({
    x: Math.round(body.cx - body.w / 2),
    y: Math.round(body.cy - body.h / 2),
    w: body.w,
    h: body.h,
    rot: Math.round(body.rot * 10) / 10,
    cx: 0,
    cy: 0,
  });

  let poses = placed.map((body) => {
    const pose = toPose(body);
    pose.cx = pose.x + pose.w / 2;
    pose.cy = pose.y + pose.h / 2;
    return pose;
  });

  // Grow in place while gutters remain. Skip when sizes already come from the trace.
  const usingTraceSizes = count === widthTemplate.length;
  const growSteps = usingTraceSizes
    ? portrait
      ? 8
      : 0
    : portrait
      ? 28
      : count <= 4
        ? 18
        : 10;
  const growFactor = portrait ? 1.05 : count <= 4 ? 1.05 : 1.04;
  for (let step = 0; step < growSteps; step += 1) {
    let grew = false;
    for (let i = 0; i < count; i += 1) {
      const body = poses[i];
      const aspect = body.w / Math.max(1, body.h);
      const nextW = Math.round(body.w * growFactor);
      const nextH = Math.max(24, Math.round(nextW / aspect));
      if (nextW <= body.w) continue;
      const trial = {
        ...body,
        w: nextW,
        h: nextH,
        x: Math.round(body.cx - nextW / 2),
        y: Math.round(body.cy - nextH / 2),
      };
      trial.cx = trial.x + trial.w / 2;
      trial.cy = trial.y + trial.h / 2;
      const others = poses.filter((_, j) => j !== i);
      if (fits(trial, others, board, padding, margin, holes)) {
        poses[i] = trial;
        grew = true;
      }
    }
    if (!grew) break;
  }

  const settleSteps = usingTraceSizes ? 0 : portrait ? 10 : 20;
  const settlePull = portrait ? 0.012 : 0.028;
  for (let step = 0; step < settleSteps; step += 1) {
    for (let i = 0; i < count; i += 1) {
      const body = poses[i];
      const trial = {
        ...body,
        cx: body.cx + (cx0 - body.cx) * settlePull,
        cy: body.cy + (cy0 - body.cy) * settlePull,
      };
      trial.x = Math.round(trial.cx - trial.w / 2);
      trial.y = Math.round(trial.cy - trial.h / 2);
      trial.cx = trial.x + trial.w / 2;
      trial.cy = trial.y + trial.h / 2;
      const others = poses.filter((_, j) => j !== i);
      if (fits(trial, others, board, padding, margin, holes)) poses[i] = trial;
    }
  }

  const clusterBounds = (list) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const body of list) {
      const box = rotatedBox(body.w, body.h, body.rot);
      minX = Math.min(minX, body.cx - box.w / 2);
      maxX = Math.max(maxX, body.cx + box.w / 2);
      minY = Math.min(minY, body.cy - box.h / 2);
      maxY = Math.max(maxY, body.cy + box.h / 2);
    }
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  };

  const shiftCluster = (dx, dy) => {
    const next = poses.map((body) => {
      const cx = body.cx + dx;
      const cy = body.cy + dy;
      const x = Math.round(cx - body.w / 2);
      const y = Math.round(cy - body.h / 2);
      return {
        ...body,
        x,
        y,
        cx: x + body.w / 2,
        cy: y + body.h / 2,
      };
    });
    for (const body of next) {
      if (!inBounds(body, board, margin) || hitsHole(body, holes)) return null;
    }
    return next;
  };

  // Soft centre — traced slots already place the cloud; only nudge gently.
  const targetCy = portrait ? board.height * 0.4 : cy0;
  const bounds = clusterBounds(poses);
  const usingTraceShift = count === widthTemplate.length;
  const dx = (cx0 - bounds.cx) * (usingTraceShift ? 0.08 : portrait ? 0.65 : 1);
  const dy = (targetCy - bounds.cy) * (usingTraceShift ? 0.05 : portrait ? 0.45 : 1);
  const fullShift = shiftCluster(dx, dy);
  if (fullShift) {
    poses = fullShift;
  } else if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
    let loShift = 0;
    let hiShift = 1;
    let best = poses;
    for (let i = 0; i < 12; i += 1) {
      const mid = (loShift + hiShift) / 2;
      const trial = shiftCluster(dx * mid, dy * mid);
      if (trial) {
        best = trial;
        loShift = mid;
      } else {
        hiShift = mid;
      }
    }
    poses = best;
  }

  return poses.map(({ x, y, w, h, rot }) => ({ x, y, w, h, rot }));
}

/**
 * Pairwise true OBB overlap test for settled poses.
 * @param {{ x: number, y: number, w: number, h: number, rot: number }[]} poses
 * @param {number=} padding
 */
export function scatterOverlaps(poses, padding = 0) {
  const hits = [];
  for (let i = 0; i < poses.length; i += 1) {
    for (let j = i + 1; j < poses.length; j += 1) {
      const a = poses[i];
      const b = poses[j];
      const aa = { cx: a.x + a.w / 2, cy: a.y + a.h / 2, w: a.w, h: a.h, rot: a.rot };
      const bb = { cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, rot: b.rot };
      if (overlaps(aa, bb, padding)) hits.push([i, j]);
    }
  }
  return hits;
}

/**
 * Peak pairwise overlap as a fraction of the smaller tile area.
 * @param {{ x: number, y: number, w: number, h: number, rot: number }[]} poses
 */
export function scatterMaxOverlap(poses) {
  let peak = 0;
  for (let i = 0; i < poses.length; i += 1) {
    const a = poses[i];
    const aa = { cx: a.x + a.w / 2, cy: a.y + a.h / 2, w: a.w, h: a.h, rot: a.rot };
    for (let j = i + 1; j < poses.length; j += 1) {
      const b = poses[j];
      const bb = { cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, rot: b.rot };
      peak = Math.max(peak, overlapFraction(aa, bb));
    }
  }
  return peak;
}

/** Composition metrics used by the reference self-test. */
export function scatterComposition(poses, board) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let area = 0;
  const rots = [];
  for (const pose of poses) {
    const box = rotatedBox(pose.w, pose.h, pose.rot);
    const cx = pose.x + pose.w / 2;
    const cy = pose.y + pose.h / 2;
    minX = Math.min(minX, cx - box.w / 2);
    maxX = Math.max(maxX, cx + box.w / 2);
    minY = Math.min(minY, cy - box.h / 2);
    maxY = Math.max(maxY, cy + box.h / 2);
    area += pose.w * pose.h;
    rots.push(pose.rot);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  return {
    cover: area / Math.max(1, board.width * board.height),
    clusterW: width / Math.max(1, board.width),
    clusterH: height / Math.max(1, board.height),
    aspect: width / Math.max(1, height),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    overlaps: scatterOverlaps(poses, 0).length,
    maxOverlap: scatterMaxOverlap(poses),
    rotMin: Math.min(...rots, 0),
    rotMax: Math.max(...rots, 0),
    rotAbsMax: Math.max(...rots.map((r) => Math.abs(r)), 0),
  };
}

/** Feature vector for loss against a traced reference field. */
export function scatterFeatures(poses, board) {
  const W = board.width;
  const H = board.height;
  const bodies = poses.map((p) => ({
    cx: p.x + p.w / 2,
    cy: p.y + p.h / 2,
    w: p.w,
    h: p.h,
    rot: p.rot,
  }));
  let area = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of bodies) {
    const box = rotatedBox(b.w, b.h, b.rot);
    area += b.w * b.h;
    minX = Math.min(minX, b.cx - box.w / 2);
    maxX = Math.max(maxX, b.cx + box.w / 2);
    minY = Math.min(minY, b.cy - box.h / 2);
    maxY = Math.max(maxY, b.cy + box.h / 2);
  }
  const clusterW = (maxX - minX) / W;
  const clusterH = (maxY - minY) / H;
  const cxs = bodies.map((b) => b.cx / W);
  const cys = bodies.map((b) => b.cy / H);
  const ws = bodies.map((b) => b.w / W);
  const hs = bodies.map((b) => b.h / H);
  const asps = bodies.map((b) => b.w / Math.max(1, b.h));
  const mean = (arr) => arr.reduce((s, v) => s + v, 0) / Math.max(1, arr.length);
  const std = (arr) => {
    const m = mean(arr);
    return Math.sqrt(mean(arr.map((v) => (v - m) ** 2)));
  };
  const nnds = bodies.map((a, i) => {
    let best = 1e9;
    for (let j = 0; j < bodies.length; j += 1) {
      if (i === j) continue;
      const b = bodies[j];
      best = Math.min(best, Math.hypot((a.cx - b.cx) / W, (a.cy - b.cy) / H));
    }
    return best;
  });
  const GY = 8;
  const GX = 6;
  const grid = Array.from({ length: GY }, () => Array(GX).fill(0));
  for (const b of bodies) {
    const box = rotatedBox(b.w, b.h, b.rot);
    const tl = b.cx - box.w / 2;
    const tr = b.cx + box.w / 2;
    const tt = b.cy - box.h / 2;
    const tb = b.cy + box.h / 2;
    for (let iy = 0; iy < GY; iy += 1) {
      for (let ix = 0; ix < GX; ix += 1) {
        const cx0 = (ix / GX) * W;
        const cx1 = ((ix + 1) / GX) * W;
        const cy0 = (iy / GY) * H;
        const cy1 = ((iy + 1) / GY) * H;
        const iw = Math.max(0, Math.min(tr, cx1) - Math.max(tl, cx0));
        const ih = Math.max(0, Math.min(tb, cy1) - Math.max(tt, cy0));
        grid[iy][ix] += (iw * ih) / (W * H);
      }
    }
  }
  return {
    count: bodies.length,
    cover: area / Math.max(1, W * H),
    clusterW,
    clusterH,
    clusterAspect: (maxX - minX) / Math.max(1, maxY - minY),
    cxMean: mean(cxs),
    cyMean: mean(cys),
    cxStd: std(cxs),
    cyStd: std(cys),
    wMean: mean(ws),
    hMean: mean(hs),
    wStd: std(ws),
    hStd: std(hs),
    aspMean: mean(asps),
    aspStd: std(asps),
    nndMean: mean(nnds),
    nndStd: std(nnds),
    nndMin: Math.min(...nnds),
    leftFrac: mean(cxs.map((x) => (x < 0.5 ? 1 : 0))),
    grid,
    cxs: [...cxs].sort((a, b) => a - b),
    cys: [...cys].sort((a, b) => a - b),
  };
}

function absDelta(a, b) {
  return Math.abs((a ?? 0) - (b ?? 0));
}

function sortedL1(a = [], b = []) {
  const n = Math.max(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i += 1) s += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  return s / Math.max(1, n);
}

function gridL2(a = [], b = []) {
  let s = 0;
  let n = 0;
  for (let y = 0; y < Math.max(a.length, b.length); y += 1) {
    const rowA = a[y] || [];
    const rowB = b[y] || [];
    for (let x = 0; x < Math.max(rowA.length, rowB.length); x += 1) {
      const d = (rowA[x] ?? 0) - (rowB[x] ?? 0);
      s += d * d;
      n += 1;
    }
  }
  return Math.sqrt(s / Math.max(1, n));
}

/**
 * Weighted loss vs traced reference features. Lower is closer.
 * @returns {{ total: number, parts: Record<string, number> }}
 */
export function scatterLoss(features, reference) {
  const parts = {
    cover: absDelta(features.cover, reference.cover) * 4,
    clusterW: absDelta(features.clusterW, reference.clusterW) * 3,
    clusterH: absDelta(features.clusterH, reference.clusterH) * 3,
    clusterAspect: absDelta(features.clusterAspect, reference.clusterAspect) * 2,
    cxMean: absDelta(features.cxMean, reference.cxMean) * 2,
    cyMean: absDelta(features.cyMean, reference.cyMean) * 3,
    cxStd: absDelta(features.cxStd, reference.cxStd) * 4,
    cyStd: absDelta(features.cyStd, reference.cyStd) * 4,
    wMean: absDelta(features.wMean, reference.wMean) * 5,
    hMean: absDelta(features.hMean, reference.hMean) * 5,
    nndMean: absDelta(features.nndMean, reference.nndMean) * 4,
    nndMin: absDelta(features.nndMin, reference.nndMin) * 3,
    leftFrac: absDelta(features.leftFrac, reference.leftFrac) * 2,
    cys: sortedL1(features.cys, reference.cys) * 3,
    cxs: sortedL1(features.cxs, reference.cxs) * 2,
    grid: gridL2(features.grid, reference.grid) * 40,
  };
  const total = Object.values(parts).reduce((s, v) => s + v, 0);
  return { total, parts };
}
