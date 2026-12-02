/**
 * Scatter layout for category gallery pages.
 * Balanced tile area, original aspect, slight rotation, padding, center bias.
 * No gravity. Deterministic from seed. No tile overlap.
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

const PAD = 8;
const MARGIN = 16;
const MAX_ROT = 5;
const MAX_ROT_PORTRAIT = 8;
// Keep room for a second row. Higher fill forced a single long belt on wide boards.
const FILL = 0.28;
// Phone: denser than desktop so the cloud reads large, still with clear gaps.
const FILL_PORTRAIT = 0.4;
const PAD_PORTRAIT = 6;
const TARGET_ASPECT = 1.25;
const ASPECT_SOFT = 1.4;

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
 * Only back + bottom pill: L/R float over tiles. Side holes forced a tall
 * spine that read as a scared vertical stack instead of a cloud.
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
  // Slim bottom strip so tiles can still sit beside the pill.
  const bottomH = Math.round(control * 1.35 + gap * 2);
  return [
    { x: Math.round((w - backW) / 2), y: Math.max(0, pad - gap), w: backW, h: backH },
    {
      x: Math.round(w * 0.22),
      y: Math.round(h - bottomH - gap),
      w: Math.round(w * 0.56),
      h: bottomH,
    },
  ];
}

function hitsHole(body, holes, pad = 4) {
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
  // Phone full-bleed board: small edge margin; chrome is carved out as holes.
  const margin = options.margin ?? (portrait ? 8 : MARGIN);
  const holes = Array.isArray(options.holes) ? options.holes : [];
  const rand = mulberry32(hashSeed(options.seed));
  const innerW = Math.max(1, board.width - margin * 2);
  const innerH = Math.max(1, board.height - margin * 2);
  const cx0 = board.width / 2;
  // Phone: keep the cloud on the geometric centre so it reads as a ball.
  const cy0 = board.height / 2;

  const rotCap = portrait ? MAX_ROT_PORTRAIT : MAX_ROT;
  const rots = items.map(() => (rand() * 2 - 1) * rotCap);
  const jitters = items.map(() => (rand() - 0.5) * 12);
  const order = items.map((_, i) => i);
  // Stable shuffle from the same PRNG.
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const sizeFor = (item, budget) => {
    const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
    let w = Math.sqrt(budget * aspect);
    let h = w / aspect;
    // Phone caps height tighter than width so tiles do not force a tall stack.
    const maxW = innerW * (portrait ? (count <= 7 ? 0.5 : 0.4) : 0.5);
    const maxH = innerH * (portrait ? (count <= 7 ? 0.22 : 0.18) : 0.5);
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
  const fill = count >= 10 ? baseFill * (portrait ? 0.9 : 0.85) : baseFill;
  let budget = (innerW * innerH * fill) / count;

  // Phone: slightly wide spiral so the cloud grows as a ball, not a column.
  // Desktop stays a balanced soft ellipse.
  const cloudAspect = portrait
    ? 1.12
    : Math.min(TARGET_ASPECT, Math.max(0.85, Math.sqrt(innerW / Math.max(innerH, 1))));
  const spiralX = Math.sqrt(cloudAspect);
  const spiralY = 1 / Math.sqrt(cloudAspect);
  const aspectSoft = portrait ? 1.3 : ASPECT_SOFT;
  const aspectTarget = portrait ? 1.05 : TARGET_ASPECT;
  const aspectFloor = portrait ? 0.8 : 0.8;

  const runningAspect = (seated, body) => {
    const list = seated.concat(body);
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
    return (maxX - minX) / Math.max(1, maxY - minY);
  };

  const pack = (scale) => {
    const next = new Array(count);
    const seated = [];
    for (const index of order) {
      const item = items[index];
      const { w, h } = sizeFor(item, budget * scale * scale);
      const rot = rots[index];
      let balanced = null;
      let balancedDist = Infinity;
      let fallback = null;
      let fallbackScore = Infinity;

      // Center first, then a golden-angle spiral in the cloud ellipse.
      const candidates = [{ cx: cx0, cy: cy0 }];
      const golden = Math.PI * (3 - Math.sqrt(5));
      const jitter = jitters[index];
      const steps = portrait ? 420 : 320;
      const step = portrait ? 3.5 : 5;
      // Phone: prefer a ball-sized radius; still allow farther spots as fallback.
      const preferR = portrait ? Math.min(innerW, innerH) * 0.48 : Infinity;
      for (let k = 0; k < steps; k += 1) {
        const r = 6 + k * step + jitter;
        const a = k * golden + index * 0.7;
        candidates.push({
          cx: cx0 + Math.cos(a) * r * spiralX,
          cy: cy0 + Math.sin(a) * r * spiralY,
          r,
        });
      }

      for (const spot of candidates) {
        const body = {
          cx: Math.round(spot.cx),
          cy: Math.round(spot.cy),
          w,
          h,
          rot,
        };
        if (!fits(body, seated, board, padding, margin, holes)) continue;
        const dist = (body.cx - cx0) ** 2 + (body.cy - cy0) ** 2;
        const aspect = seated.length ? runningAspect(seated, body) : aspectTarget;
        const reach = typeof spot.r === 'number' ? spot.r : Math.sqrt(dist);
        // Phone: only treat near-round, in-ball spots as "balanced".
        const roundEnough = portrait
          ? aspect >= aspectFloor && aspect <= aspectSoft && reach <= preferR
          : aspect <= aspectSoft;
        if (roundEnough && dist < balancedDist) {
          balancedDist = dist;
          balanced = body;
          if (dist < 36 * 36) break;
        }
        const wide = Math.max(0, aspect - aspectTarget);
        const tall = Math.max(0, aspectFloor - aspect);
        const far = portrait ? Math.max(0, reach - preferR) : 0;
        // Phone: roundness beats centre-hugging (which made vertical stacks).
        const score =
          Math.sqrt(dist) * (portrait ? 3 : 10) +
          wide * wide * 90000 +
          tall * tall * (portrait ? 220000 : 28000) +
          far * far * 8;
        if (score < fallbackScore) {
          fallbackScore = score;
          fallback = body;
        }
      }

      const found = balanced || fallback;
      if (!found) return null;
      seated.push(found);
      next[index] = found;
    }
    return next;
  };

  // Grow to the largest no-overlap size that still packs, then fall back by shrinking.
  let placed = null;
  let lo = portrait ? 0.55 : 0.35;
  let hi = portrait ? 1.4 : 1.05;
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
    placed = pack(0.25) || items.map((item, index) => {
      const { w, h } = sizeFor(item, budget * 0.04);
      return { cx: cx0, cy: cy0, w, h, rot: rots[index] };
    });
  }

  // Soft pull toward center using the same x/y box the DOM will use,
  // so rounding cannot invent collisions after the fact.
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

  // Soft settle. Phone uses fewer, gentler steps so the ball does not collapse
  // into a centre column.
  const settleSteps = portrait ? 18 : 48;
  const settlePull = portrait ? 0.03 : 0.05;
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

  // Recenter the whole cluster so its bounding box sits on the board middle.
  // Keep the relative scatter; only translate as a group, and stay in bounds.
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
    // Take as much of the recenter as still fits inside the board.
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
 * Axis-aligned overlap test for settled poses (rotated AABB + padding).
 * @param {{ x: number, y: number, w: number, h: number, rot: number }[]} poses
 * @param {number=} padding
 */
export function scatterOverlaps(poses, padding = PAD) {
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
