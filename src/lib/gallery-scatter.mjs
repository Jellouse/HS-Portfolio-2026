/**
 * Scatter layout for category gallery pages.
 * Wide mid-board field: seeded rotation, no tile overlap, clear gutters.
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
const MAX_ROT = 14;
const MAX_ROT_PORTRAIT = 28;
// Tile area vs board. Reference Analogue Store phone field lands ~0.40–0.55.
const FILL = 0.48;
const FILL_PORTRAIT = 0.68;
// Clear gutters — reference never stacks tiles.
const PAD = 8;
const PAD_PORTRAIT = 4;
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

function overlaps(a, b, padding) {
  const aa = rotatedBox(a.w, a.h, a.rot);
  const bb = rotatedBox(b.w, b.h, b.rot);
  const minDx = (aa.w + bb.w) / 2 + padding;
  const minDy = (aa.h + bb.h) / 2 + padding;
  return Math.abs(b.cx - a.cx) < minDx && Math.abs(b.cy - a.cy) < minDy;
}

function overlapFraction(a, b) {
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
  // Narrow bottom hole: only the project pill, so side columns can fill the field.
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
  const margin = options.margin ?? (portrait ? 8 : MARGIN);
  const holes = Array.isArray(options.holes) ? options.holes : [];
  const rand = mulberry32(hashSeed(options.seed));
  const innerW = Math.max(1, board.width - margin * 2);
  const innerH = Math.max(1, board.height - margin * 2);
  const cx0 = board.width / 2;
  const cy0 = board.height / 2;

  const rotCap = portrait ? MAX_ROT_PORTRAIT : MAX_ROT;
  // Mild tilts for landscapes (keeps AABB packable); squares can go steeper.
  const rots = items.map((item, i) => {
    const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
    const squareish = aspect > 0.85 && aspect < 1.2;
    const cap = squareish ? Math.min(rotCap, 26) : Math.min(rotCap * 0.4, portrait ? 12 : 10);
    const mag = 0.3 + rand() * 0.7;
    const sign = i % 2 === 0 ? -1 : 1;
    const flip = rand() < 0.18 ? -1 : 1;
    return sign * flip * mag * cap;
  });
  const jitters = items.map(() => (rand() - 0.5) * 18);
  const order = items.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  // Phone field: almost full width, most of the usable height between chrome.
  // Tall phone field (reference cluster ~75% of usable height, nearly full width).
  const cloudH = portrait ? innerH * (count <= 5 ? 0.64 : count <= 8 ? 0.7 : 0.76) : innerH;
  const cloudW = portrait ? innerW * 0.98 : innerW;
  const rx = cloudW / 2;
  const ry = cloudH / 2;

  const sizeFor = (item, budget) => {
    const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
    let w = Math.sqrt(budget * aspect);
    let h = w / aspect;
    // Smaller caps so many tiles can spread across the field without stacking.
    // Two columns on phone: tiles can be ~half the field wide without stacking.
    const maxW = (portrait ? cloudW : innerW) * (portrait ? (count <= 5 ? 0.58 : count <= 8 ? 0.52 : 0.48) : 0.48);
    const maxH = (portrait ? cloudH : innerH) * (portrait ? (count <= 5 ? 0.28 : count <= 8 ? 0.22 : 0.18) : 0.46);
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

  const baseFill = portrait ? FILL_PORTRAIT : FILL;
  const fill =
    count >= 10 ? baseFill * (portrait ? 1.2 : 0.92) : count <= 3 ? baseFill * 0.95 : baseFill;
  let budget = ((portrait ? cloudW * cloudH : innerW * innerH) * fill) / count;

  const cloudAspect = portrait
    ? cloudW / Math.max(1, cloudH)
    : Math.min(TARGET_ASPECT, Math.max(0.85, Math.sqrt(innerW / Math.max(innerH, 1))));
  const spiralX = Math.sqrt(Math.max(cloudAspect, 0.7));
  const spiralY = 1 / Math.sqrt(Math.max(cloudAspect, 0.7));
  const aspectTarget = portrait ? 0.95 : TARGET_ASPECT;
  const aspectFloor = portrait ? 0.72 : 0.75;

  const inCloud = (body, pad = 1.05) => {
    if (!portrait) return true;
    const ex = (body.cx - cx0) / (rx * pad);
    const ey = (body.cy - cy0) / (ry * pad);
    return ex * ex + ey * ey <= 1;
  };

  // Brick lattice spreads tiles across the field with room for gutters.
  const brickSlots = (() => {
    if (!portrait) return [];
    // Two columns leave room for large tiles + gutters; a third column forced
    // tiny tiles and a sparse field.
    const cols = 2;
    const rows = Math.ceil(count / cols);
    const slots = [];
    let left = count;
    for (let row = 0; row < rows; row += 1) {
      const rowCount = Math.min(cols, left);
      left -= rowCount;
      const y = cy0 + ((row + 0.5) / rows - 0.5) * ry * 1.45;
      const stagger = (row % 2 === 0 ? -1 : 1) * rx * 0.05;
      for (let col = 0; col < rowCount; col += 1) {
        const x = cx0 + ((col + 0.5) / rowCount - 0.5) * rx * 2.15 + stagger;
        slots.push({ cx: x, cy: y });
      }
    }
    // Keep geometric order — shuffling packed large tiles into tight neighbours.
    return slots;
  })();

  const pack = (scale) => {
    const next = new Array(count);
    const seated = [];
    for (const index of order) {
      const item = items[index];
      const { w, h } = sizeFor(item, budget * scale * scale);
      const rot = rots[index];
      let best = null;
      let bestScore = Infinity;
      let fallback = null;
      let fallbackScore = Infinity;

      const candidates = [{ cx: cx0, cy: cy0, r: 0 }];
      const slot = brickSlots[seated.length];
      if (slot) {
        const jx = jitters[index] * 1.2;
        const jy = jitters[(index + 3) % count] * 1.2;
        candidates.push(
          { cx: slot.cx + jx, cy: slot.cy + jy, r: 0 },
          { cx: slot.cx - jy, cy: slot.cy + jx * 0.5, r: 10 },
          { cx: slot.cx + jy * 0.7, cy: slot.cy - jx, r: 10 },
        );
      }
      if (portrait && seated.length) {
        const lane = Math.max(52, Math.round(w * 0.7 + padding));
        const stepY = Math.max(40, Math.round(h * 0.7 + padding));
        const nudge = jitters[index] * 0.35;
        for (const other of seated) {
          candidates.push(
            { cx: other.cx - lane, cy: other.cy + nudge, r: lane },
            { cx: other.cx + lane, cy: other.cy - nudge, r: lane },
            { cx: other.cx - lane * 0.55, cy: other.cy - stepY, r: lane },
            { cx: other.cx + lane * 0.55, cy: other.cy - stepY, r: lane },
            { cx: other.cx - lane * 0.55, cy: other.cy + stepY, r: lane },
            { cx: other.cx + lane * 0.55, cy: other.cy + stepY, r: lane },
          );
        }
      }
      const golden = Math.PI * (3 - Math.sqrt(5));
      const jitter = jitters[index];
      const steps = portrait ? 480 : 340;
      for (let k = 0; k < steps; k += 1) {
        const t = (k + 0.5) / steps;
        const rNorm = Math.sqrt(t);
        const a = k * golden + index * 0.85 + jitter * 0.02;
        candidates.push({
          cx: cx0 + Math.cos(a) * rNorm * rx * spiralX * 0.95,
          cy: cy0 + Math.sin(a) * rNorm * ry * spiralY * 0.95,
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
            ? -160
            : before && after.h > before.h + 10 && after.aspect < before.aspect
              ? 180
              : 0;
        const column =
          portrait && seated.length >= 1
            ? Math.max(0, 48 - Math.abs(body.cx - cx0)) * 2.4
            : 0;
        const side = portrait ? -Math.min(72, Math.abs(body.cx - cx0)) * 1.15 : 0;
        const slotPull =
          slot != null
            ? Math.hypot(body.cx - slot.cx, body.cy - slot.cy) * (portrait ? 1.4 : 0)
            : 0;

        const score =
          distBoard * (portrait ? 0.5 : 4) +
          wide * wide * 28000 +
          tall * tall * (portrait ? 520000 : 28000) +
          widen +
          column +
          side +
          slotPull;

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

  if (portrait && brickSlots.length >= count) {
    // Phone: seat at target size on the brick lattice, then push apart.
    // Uniform binary-search scale was shrinking the whole field to clear one clash.
    let scale = 1;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const next = new Array(count);
      for (let s = 0; s < count; s += 1) {
        const index = order[s];
        const slot = brickSlots[s];
        const { w, h } = sizeFor(items[index], budget * scale * scale);
        const jx = jitters[index] * 0.9;
        const jy = jitters[(index + 3) % count] * 0.9;
        next[index] = {
          cx: Math.round(slot.cx + jx),
          cy: Math.round(slot.cy + jy),
          w,
          h,
          rot: rots[index],
        };
      }
      for (let step = 0; step < 40; step += 1) {
        let moved = false;
        for (let i = 0; i < count; i += 1) {
          for (let j = i + 1; j < count; j += 1) {
            const a = next[i];
            const b = next[j];
            if (!overlaps(a, b, padding)) continue;
            const aa = rotatedBox(a.w, a.h, a.rot);
            const bb = rotatedBox(b.w, b.h, b.rot);
            let dx = b.cx - a.cx;
            let dy = b.cy - a.cy;
            const dist = Math.hypot(dx, dy) || 1;
            const need =
              Math.max(
                (aa.w + bb.w) / 2 + padding - Math.abs(dx),
                (aa.h + bb.h) / 2 + padding - Math.abs(dy),
                2,
              ) * 0.55;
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
            body.cy += body.cy > cy0 ? -8 : 8;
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
          if (overlaps(next[i], next[j], padding)) {
            clean = false;
            break;
          }
        }
        if (!clean) break;
      }
      if (clean) {
        placed = next;
        break;
      }
      scale *= 0.92;
    }
  }

  if (!placed) {
    let lo = portrait ? 0.55 : 0.4;
    let hi = portrait ? 1.2 : 1.08;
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
        const { w, h } = sizeFor(item, budget * 0.04);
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

  // Grow in place while gutters remain — denser field without stacking.
  const growSteps = portrait ? 20 : 10;
  for (let step = 0; step < growSteps; step += 1) {
    let grew = false;
    for (let i = 0; i < count; i += 1) {
      const body = poses[i];
      const aspect = body.w / Math.max(1, body.h);
      const nextW = Math.round(body.w * 1.08);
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

  const settleSteps = portrait ? 8 : 24;
  const settlePull = portrait ? 0.015 : 0.03;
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

  const bounds = clusterBounds(poses);
  const dx = cx0 - bounds.cx;
  const dy = cy0 - bounds.cy;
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
 * Pairwise rotated-AABB overlap test for settled poses.
 * @param {{ x: number, y: number, w: number, h: number, rot: number }[]} poses
 * @param {number=} padding
 */
export function scatterOverlaps(poses, padding = 0) {
  const hits = [];
  for (let i = 0; i < poses.length; i += 1) {
    for (let j = i + 1; j < poses.length; j += 1) {
      const a = poses[i];
      const b = poses[j];
      const aa = rotatedBox(a.w, a.h, a.rot);
      const bb = rotatedBox(b.w, b.h, b.rot);
      const acx = a.x + a.w / 2;
      const acy = a.y + a.h / 2;
      const bcx = b.x + b.w / 2;
      const bcy = b.y + b.h / 2;
      const minDx = (aa.w + bb.w) / 2 + padding;
      const minDy = (aa.h + bb.h) / 2 + padding;
      if (Math.abs(bcx - acx) < minDx && Math.abs(bcy - acy) < minDy) {
        hits.push([i, j]);
      }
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
