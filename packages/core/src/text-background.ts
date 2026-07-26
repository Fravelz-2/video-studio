import type {
  TextBackground,
  TextBackgroundFit,
  TextBackgroundGradient,
  TextBackgroundSolid,
  TextCornerRadii,
  TextPadding,
} from "./studio-extras";
import { scaleDesignPx } from "./responsive-layout";

export const ZERO_TEXT_PADDING: TextPadding = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

export const ZERO_TEXT_CORNER_RADII: TextCornerRadii = {
  tl: 0,
  tr: 0,
  br: 0,
  bl: 0,
};

export const DEFAULT_TEXT_PADDING: TextPadding = {
  top: 8,
  right: 12,
  bottom: 8,
  left: 12,
};

export const DEFAULT_TEXT_CORNER_RADII: TextCornerRadii = {
  tl: 8,
  tr: 8,
  br: 8,
  bl: 8,
};

export const DEFAULT_TEXT_BACKGROUND_SOLID: TextBackgroundSolid = {
  kind: "solid",
  color: "#000000",
  opacity: 0.7,
};

export const DEFAULT_TEXT_BACKGROUND_GRADIENT: TextBackgroundGradient = {
  kind: "gradient",
  colorA: "#000000",
  colorB: "#333333",
  opacity: 0.85,
  angleDeg: 90,
};

export function resolveTextPadding(
  padding: TextPadding | undefined,
): TextPadding {
  if (!padding) return { ...ZERO_TEXT_PADDING };
  return {
    top: Math.max(0, padding.top || 0),
    right: Math.max(0, padding.right || 0),
    bottom: Math.max(0, padding.bottom || 0),
    left: Math.max(0, padding.left || 0),
  };
}

export function resolveTextCornerRadii(
  radii: TextCornerRadii | undefined,
): TextCornerRadii {
  if (!radii) return { ...ZERO_TEXT_CORNER_RADII };
  return {
    tl: Math.max(0, radii.tl || 0),
    tr: Math.max(0, radii.tr || 0),
    br: Math.max(0, radii.br || 0),
    bl: Math.max(0, radii.bl || 0),
  };
}

export function resolveTextBackgroundFit(
  fit: TextBackgroundFit | undefined,
): TextBackgroundFit {
  return fit === "fill" ? "fill" : "hug";
}

/** Parse #rgb / #rrggbb and apply opacity → `rgba(r,g,b,a)`. */
export function hexWithOpacity(hex: string, opacity: number): string {
  const a = Math.max(0, Math.min(1, opacity));
  const raw = (hex || "#000000").trim();
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(raw);
  if (!m) return `rgba(0,0,0,${a})`;
  let h = m[1];
  if (h.length === 3) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export function cssTextBackground(bg: TextBackground | undefined): string | undefined {
  if (!bg) return undefined;
  if (bg.kind === "solid") {
    return hexWithOpacity(bg.color, bg.opacity);
  }
  const a = hexWithOpacity(bg.colorA, bg.opacity);
  const b = hexWithOpacity(bg.colorB, bg.opacity);
  return `linear-gradient(${bg.angleDeg}deg, ${a}, ${b})`;
}

export type TextBgRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

/**
 * Background rect inside element local space (0…boxW × 0…boxH).
 * `contentW/H` = measured text size before padding (for hug).
 */
export function computeTextBackgroundRect(input: {
  boxW: number;
  boxH: number;
  contentW: number;
  contentH: number;
  padding: TextPadding;
  fit: TextBackgroundFit;
  frameHeightPx: number;
}): TextBgRect {
  const pad = {
    top: scaleDesignPx(input.padding.top, input.frameHeightPx),
    right: scaleDesignPx(input.padding.right, input.frameHeightPx),
    bottom: scaleDesignPx(input.padding.bottom, input.frameHeightPx),
    left: scaleDesignPx(input.padding.left, input.frameHeightPx),
  };

  if (input.fit === "fill") {
    return {
      x: 0,
      y: 0,
      w: Math.max(0, input.boxW),
      h: Math.max(0, input.boxH),
    };
  }

  const w = Math.min(
    input.boxW,
    Math.max(0, input.contentW) + pad.left + pad.right,
  );
  const h = Math.min(
    input.boxH,
    Math.max(0, input.contentH) + pad.top + pad.bottom,
  );
  return { x: 0, y: 0, w, h };
}

/** Inset for text drawing when fit is fill (scaled padding). */
export function scaledTextPadding(
  padding: TextPadding,
  frameHeightPx: number,
): TextPadding {
  return {
    top: scaleDesignPx(padding.top, frameHeightPx),
    right: scaleDesignPx(padding.right, frameHeightPx),
    bottom: scaleDesignPx(padding.bottom, frameHeightPx),
    left: scaleDesignPx(padding.left, frameHeightPx),
  };
}

export function scaledTextCornerRadii(
  radii: TextCornerRadii,
  frameHeightPx: number,
): TextCornerRadii {
  return {
    tl: scaleDesignPx(radii.tl, frameHeightPx),
    tr: scaleDesignPx(radii.tr, frameHeightPx),
    br: scaleDesignPx(radii.br, frameHeightPx),
    bl: scaleDesignPx(radii.bl, frameHeightPx),
  };
}

/** Gradient line through rect center for canvas `createLinearGradient`. */
export function linearGradientEndpoints(
  x: number,
  y: number,
  w: number,
  h: number,
  angleDeg: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const rad = ((angleDeg % 360) * Math.PI) / 180;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const len = Math.sqrt(w * w + h * h) / 2;
  const dx = Math.cos(rad) * len;
  const dy = Math.sin(rad) * len;
  return { x0: cx - dx, y0: cy - dy, x1: cx + dx, y1: cy + dy };
}

export function pathRoundedRect(
  ctx: {
    beginPath(): void;
    moveTo(x: number, y: number): void;
    arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
    closePath(): void;
  },
  x: number,
  y: number,
  w: number,
  h: number,
  radii: TextCornerRadii,
): void {
  const tl = Math.min(radii.tl, w / 2, h / 2);
  const tr = Math.min(radii.tr, w / 2, h / 2);
  const br = Math.min(radii.br, w / 2, h / 2);
  const bl = Math.min(radii.bl, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.arcTo(x + w, y, x + w, y + h, tr);
  ctx.arcTo(x + w, y + h, x, y + h, br);
  ctx.arcTo(x, y + h, x, y, bl);
  ctx.arcTo(x, y, x + w, y, tl);
  ctx.closePath();
}
