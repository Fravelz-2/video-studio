export type CanvasCorner = "nw" | "ne" | "sw" | "se";

export const CANVAS_ELEMENT_MIN_PCT = 2;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function clientToCompositionPct(
  clientX: number,
  clientY: number,
  layer: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  if (layer.width <= 0 || layer.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - layer.left) / layer.width) * 100,
    y: ((clientY - layer.top) / layer.height) * 100,
  };
}

/**
 * Resize a composition-relative box from a corner. `pointer` and `orig` are
 * both in % of the same composition layer (0–100).
 */
export function resizeFromCorner(
  corner: CanvasCorner,
  pointer: { x: number; y: number },
  orig: { x: number; y: number; width: number; height: number },
  proportional: boolean,
): { x: number; y: number; width: number; height: number } {
  const right = orig.x + orig.width;
  const bottom = orig.y + orig.height;
  const aspect = orig.height > 1e-6 ? orig.width / orig.height : 1;

  let width: number;
  let height: number;
  let x = orig.x;
  let y = orig.y;

  if (corner === "se") {
    width = pointer.x - orig.x;
    height = pointer.y - orig.y;
  } else if (corner === "sw") {
    width = right - pointer.x;
    height = pointer.y - orig.y;
    x = pointer.x;
  } else if (corner === "ne") {
    width = pointer.x - orig.x;
    height = bottom - pointer.y;
    y = pointer.y;
  } else {
    width = right - pointer.x;
    height = bottom - pointer.y;
    x = pointer.x;
    y = pointer.y;
  }

  // Dragging past the opposite edge would yield negatives — keep a usable box.
  width = Math.max(width, CANVAS_ELEMENT_MIN_PCT);
  height = Math.max(height, CANVAS_ELEMENT_MIN_PCT);

  if (proportional) {
    const scaleW = width / Math.max(orig.width, 1e-6);
    const scaleH = height / Math.max(orig.height, 1e-6);
    let scale = Math.abs(scaleW) >= Math.abs(scaleH) ? scaleW : scaleH;
    scale = Math.max(scale, CANVAS_ELEMENT_MIN_PCT / Math.max(orig.width, 1e-6));
    width = orig.width * scale;
    height = width / aspect;

    if (corner === "se") {
      x = orig.x;
      y = orig.y;
    } else if (corner === "sw") {
      x = right - width;
      y = orig.y;
    } else if (corner === "ne") {
      x = orig.x;
      y = bottom - height;
    } else {
      x = right - width;
      y = bottom - height;
    }
  }

  width = clamp(width, CANVAS_ELEMENT_MIN_PCT, 100);
  height = clamp(height, CANVAS_ELEMENT_MIN_PCT, 100);
  if (proportional) {
    height = clamp(width / aspect, CANVAS_ELEMENT_MIN_PCT, 100);
    width = clamp(height * aspect, CANVAS_ELEMENT_MIN_PCT, 100);
    if (corner === "sw" || corner === "nw") x = right - width;
    if (corner === "ne" || corner === "nw") y = bottom - height;
    if (corner === "se" || corner === "ne") x = orig.x;
    if (corner === "se" || corner === "sw") y = orig.y;
  }

  x = clamp(x, 0, 100 - width);
  y = clamp(y, 0, 100 - height);

  return { x, y, width, height };
}
