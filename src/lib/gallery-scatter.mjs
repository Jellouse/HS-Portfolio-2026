/**
 * Scatter layout for category gallery pages.
 * Balanced tile area, original aspect, slight rotation, padding, center bias.
 * No gravity. Deterministic from seed.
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
const MAX_ROT_PORTRAIT = 14;
// Keep room for a second row. Higher fill forced a single long belt on wide boards.
const FILL = 0.28;
// Portrait collage allows a soft AABB kiss when measuring overlaps in tests.
const PAD_PORTRAIT = -8;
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

function fits(body, placed, board, padding, margin) {
  if (!inBounds(body, board, margin)) return false;
  for (const other of placed) {
    if (overlaps(body, other, padding)) return false;
  }
  return true;
}

/**
 * @param {{ width: number, height: number }[]} items natural sizes
 * @param {{ width: number, height: number }} board
 * @param {{ seed?: string, padding?: number, margin?: number }=} options
 * @returns {{ x: number, y: number, w: number, h: number, rot: number }[]}
 */
export function layoutScatter(items, board, options = {}) {
  const count = items.length;
  if (!count || board.width <= 0 || board.height <= 0) return [];

  const portrait = board.height > board.width * 1.05;
  const padding = options.padding ?? (portrait ? PAD_PORTRAIT : PAD);
  // Phone: leave a quiet side band for L/R, then fill the rest more liberally.
  const margin = options.margin ?? (portrait ? 10 : MARGIN);
  const rand = mulberry32(hashSeed(options.seed));
  const innerW = Math.max(1, board.width - margin * 2);
  const innerH = Math.max(1, board.height - margin * 2);
  const cx0 = board.width / 2;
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
    const maxW = innerW * (portrait ? 0.62 : 0.5);
    const maxH = innerH * (portrait ? 0.38 : 0.5);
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

  let placed = [];

  const toPose = (body) => ({
    x: Math.round(body.cx - body.w / 2),
    y: Math.round(body.cy - body.h / 2),
    w: body.w,
    h: body.h,
    rot: Math.round(body.rot * 10) / 10,
    cx: 0,
    cy: 0,
  });

  let poses;

  if (portrait) {
    // Phone collage: large thumbs with intentional soft overlap.
    // A hard no-overlap pack shrinks them into a tiny boxed stack.
    const across = count <= 6 ? 1.75 : count <= 9 ? 2.0 : 2.25;
    let budget = (innerW / across) ** 2;
    // Taller cloud so the tossed stack reads as a field, not a pile.
    const cloudAspect = Math.min(0.85, Math.max(0.55, Math.sqrt(innerW / Math.max(innerH, 1))));
    const spiralX = Math.sqrt(cloudAspect);
    const spiralY = 1 / Math.sqrt(cloudAspect);
    // Keep centres far enough apart that tiles kiss instead of stacking.
    const minCentre = Math.max(56, Math.round(innerW * (count >= 10 ? 0.2 : 0.24)));

    const packCollage = (scale) => {
      const next = new Array(count);
      const seated = [];
      for (const index of order) {
        const item = items[index];
        const { w, h } = sizeFor(item, budget * scale * scale);
        const rot = rots[index];
        let best = null;
        let bestScore = Infinity;
        const candidates = [];
        const golden = Math.PI * (3 - Math.sqrt(5));
        const jitter = jitters[index];
        // Skip the exact centre after the first tile so later ones fan out.
        const start = seated.length === 0 ? -1 : 0;
        for (let k = start; k < 480; k += 1) {
          if (k < 0) {
            candidates.push({ cx: cx0, cy: cy0 });
            continue;
          }
          const r = 18 + k * 5.5 + jitter;
          const a = k * golden + index * 1.1;
          candidates.push({
            cx: cx0 + Math.cos(a) * r * spiralX,
            cy: cy0 + Math.sin(a) * r * spiralY,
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
          if (!inBounds(body, board, margin)) continue;
          let crowd = 0;
          let tooClose = false;
          for (const other of seated) {
            const d = Math.hypot(body.cx - other.cx, body.cy - other.cy);
            if (d < minCentre * 0.55) {
              tooClose = true;
              break;
            }
            if (d < minCentre) crowd += (minCentre - d) ** 2;
          }
          if (tooClose) continue;
          const dist = Math.hypot(body.cx - cx0, body.cy - cy0);
          const score = crowd * 80 + dist * 2;
          if (score < bestScore) {
            bestScore = score;
            best = body;
            if (crowd === 0 && dist < 80) break;
          }
        }
        if (!best) return null;
        seated.push(best);
        next[index] = best;
      }
      return next;
    };

    let scale = 1;
    for (let attempt = 0; attempt < 14; attempt += 1) {
      placed = packCollage(scale);
      if (placed) break;
      scale *= 0.9;
    }
    if (!placed) {
      placed = packCollage(0.5) || items.map((item, index) => {
        const { w, h } = sizeFor(item, budget * 0.25);
        const a = (index / count) * Math.PI * 2;
        return {
          cx: Math.round(cx0 + Math.cos(a) * innerW * 0.18),
          cy: Math.round(cy0 + Math.sin(a) * innerH * 0.16),
          w,
          h,
          rot: rots[index],
        };
      });
    }

    poses = placed.map((body) => {
      const pose = toPose(body);
      pose.cx = pose.x + pose.w / 2;
      pose.cy = pose.y + pose.h / 2;
      return pose;
    });
  } else {
    // Desktop: balanced no-overlap cloud.
    const fill = count >= 10 ? FILL * 0.85 : FILL;
    let budget = (innerW * innerH * fill) / count;

    const cloudAspect = Math.min(TARGET_ASPECT, Math.max(0.85, Math.sqrt(innerW / Math.max(innerH, 1))));
    const spiralX = Math.sqrt(cloudAspect);
    const spiralY = 1 / Math.sqrt(cloudAspect);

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

        const candidates = [{ cx: cx0, cy: cy0 }];
        const golden = Math.PI * (3 - Math.sqrt(5));
        const jitter = jitters[index];
        for (let k = 0; k < 320; k += 1) {
          const r = 6 + k * 5 + jitter;
          const a = k * golden + index * 0.7;
          candidates.push({
            cx: cx0 + Math.cos(a) * r * spiralX,
            cy: cy0 + Math.sin(a) * r * spiralY,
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
          if (!fits(body, seated, board, padding, margin)) continue;
          const dist = (body.cx - cx0) ** 2 + (body.cy - cy0) ** 2;
          const aspect = seated.length ? runningAspect(seated, body) : TARGET_ASPECT;
          if (aspect <= ASPECT_SOFT && dist < balancedDist) {
            balancedDist = dist;
            balanced = body;
            if (dist < 40 * 40) break;
          }
          const wide = Math.max(0, aspect - TARGET_ASPECT);
          const tall = Math.max(0, 0.8 - aspect);
          const score = Math.sqrt(dist) * 10 + wide * wide * 90000 + tall * tall * 28000;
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

    let scale = 1;
    for (let attempt = 0; attempt < 14; attempt += 1) {
      placed = pack(scale);
      if (placed) break;
      scale *= 0.86;
    }

    if (!placed) {
      scale = 0.2;
      placed = pack(scale) || items.map((item, index) => {
        const { w, h } = sizeFor(item, budget * 0.04);
        return { cx: cx0, cy: cy0, w, h, rot: rots[index] };
      });
    }

    poses = placed.map((body) => {
      const pose = toPose(body);
      pose.cx = pose.x + pose.w / 2;
      pose.cy = pose.y + pose.h / 2;
      return pose;
    });

    for (let step = 0; step < 48; step += 1) {
      for (let i = 0; i < count; i += 1) {
        const body = poses[i];
        const trial = {
          ...body,
          cx: body.cx + (cx0 - body.cx) * 0.05,
          cy: body.cy + (cy0 - body.cy) * 0.05,
        };
        trial.x = Math.round(trial.cx - trial.w / 2);
        trial.y = Math.round(trial.cy - trial.h / 2);
        trial.cx = trial.x + trial.w / 2;
        trial.cy = trial.y + trial.h / 2;
        const others = poses.filter((_, j) => j !== i);
        if (fits(trial, others, board, padding, margin)) poses[i] = trial;
      }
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
      if (!inBounds(body, board, margin)) return null;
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
    let lo = 0;
    let hi = 1;
    let best = poses;
    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) / 2;
      const trial = shiftCluster(dx * mid, dy * mid);
      if (trial) {
        best = trial;
        lo = mid;
      } else {
        hi = mid;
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
