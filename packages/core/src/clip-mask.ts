import type { ClipMask, MaskPoint } from "./types";

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

let maskPointSeq = 0;

/** Stable id for polygon vertices (UI keys / edits). */
export function createMaskPointId(): string {
  maskPointSeq += 1;
  return `mp-${maskPointSeq.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ensureMaskPointIds(points: MaskPoint[]): MaskPoint[] {
  return points.map((p) => (p.id ? p : { ...p, id: createMaskPointId() }));
}

export function bboxFromPoints(points: MaskPoint[]): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (!points.length) return { x: 0, y: 0, w: 1, h: 1 };
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of points) {
    const x = clamp01(p.x);
    const y = clamp01(p.y);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return {
    x: minX,
    y: minY,
    w: Math.max(0.01, maxX - minX),
    h: Math.max(0.01, maxY - minY),
  };
}

/** Regular n-gon inscribed in the bbox (n ≥ 3). */
export function defaultPolygonInBBox(
  x: number,
  y: number,
  w: number,
  h: number,
  n = 4,
): MaskPoint[] {
  const count = Math.max(3, Math.floor(n));
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const pts: MaskPoint[] = [];
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2;
    pts.push({
      id: createMaskPointId(),
      x: clamp01(cx + Math.cos(a) * rx),
      y: clamp01(cy + Math.sin(a) * ry),
    });
  }
  return pts;
}

/** Horizontal band polygon (engraved-frame style preset). */
export function horizontalBandPolygon(
  y = 0.32,
  h = 0.28,
  inset = 0.08,
): MaskPoint[] {
  const top = clamp01(y);
  const bottom = clamp01(y + h);
  const left = clamp01(inset);
  const right = clamp01(1 - inset);
  return ensureMaskPointIds([
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ]);
}

export function syncMaskBBoxFromPoints(mask: ClipMask): ClipMask {
  if (mask.kind !== "polygon" || !mask.points?.length) return mask;
  const box = bboxFromPoints(mask.points);
  return { ...mask, ...box };
}

/** Move/scale polygon points so they fill a new bbox (keeps relative shape). */
export function remapPolygonToBBox(
  mask: ClipMask,
  box: { x: number; y: number; w: number; h: number },
): ClipMask {
  if (mask.kind !== "polygon" || !mask.points?.length) {
    return normalizeClipMask({ ...mask, ...box });
  }
  const old = bboxFromPoints(mask.points);
  const points = mask.points.map((p) => {
    const u = old.w > 1e-6 ? (p.x - old.x) / old.w : 0.5;
    const v = old.h > 1e-6 ? (p.y - old.y) / old.h : 0.5;
    return {
      id: p.id,
      x: clamp01(box.x + u * box.w),
      y: clamp01(box.y + v * box.h),
    };
  });
  return normalizeClipMask({ ...mask, points, ...box });
}

export function normalizeClipMask(mask: ClipMask): ClipMask {
  const base: ClipMask = {
    kind: mask.kind,
    x: clamp01(mask.x),
    y: clamp01(mask.y),
    w: Math.max(0.01, Math.min(1, mask.w)),
    h: Math.max(0.01, Math.min(1, mask.h)),
    feather: clamp01(mask.feather),
    invert: Boolean(mask.invert),
  };

  if (base.kind === "roundRect") {
    return {
      ...base,
      cornerRadius: Math.min(0.5, Math.max(0, mask.cornerRadius ?? 0.15)),
    };
  }

  if (base.kind === "polygon") {
    const points: MaskPoint[] = [];
    for (const p of mask.points ?? []) {
      const x = clamp01(p.x);
      const y = clamp01(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      points.push(p.id ? { id: p.id, x, y } : { x, y });
    }
    const resolved =
      points.length < 3
        ? defaultPolygonInBBox(base.x, base.y, base.w, base.h, 4)
        : points;
    return syncMaskBBoxFromPoints({ ...base, points: resolved });
  }

  return base;
}

export function clipMaskNeedsCanvas(mask: ClipMask): boolean {
  if (mask.invert || mask.feather > 0.02) return true;
  if (mask.kind === "roundRect" && (mask.cornerRadius ?? 0) > 0.01) return true;
  return false;
}

/** CSS clip-path for simple (no feather, no invert) masks. */
export function clipMaskCssStyle(mask: ClipMask): { clipPath?: string } {
  const m = normalizeClipMask(mask);
  if (clipMaskNeedsCanvas(m)) return {};
  if (m.kind === "ellipse") {
    const cx = (m.x + m.w / 2) * 100;
    const cy = (m.y + m.h / 2) * 100;
    return {
      clipPath: `ellipse(${(m.w / 2) * 100}% ${(m.h / 2) * 100}% at ${cx}% ${cy}%)`,
    };
  }
  if (m.kind === "polygon" && m.points && m.points.length >= 3) {
    const parts = m.points
      .map((p) => `${(p.x * 100).toFixed(2)}% ${(p.y * 100).toFixed(2)}%`)
      .join(", ");
    return { clipPath: `polygon(${parts})` };
  }
  if (m.kind === "roundRect") {
    // CSS inset cannot express corner radius relative to clip box reliably → canvas.
    return {};
  }
  const top = m.y * 100;
  const left = m.x * 100;
  const right = Math.max(0, (1 - m.x - m.w) * 100);
  const bottom = Math.max(0, (1 - m.y - m.h) * 100);
  return { clipPath: `inset(${top}% ${right}% ${bottom}% ${left}%)` };
}
