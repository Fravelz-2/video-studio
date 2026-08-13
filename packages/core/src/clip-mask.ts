import type { ClipMask } from "./types";

export function clipMaskNeedsCanvas(mask: ClipMask): boolean {
  return mask.invert || mask.feather > 0.02;
}

/** CSS clip-path for simple (no feather, no invert) masks. */
export function clipMaskCssStyle(mask: ClipMask): { clipPath?: string } {
  if (clipMaskNeedsCanvas(mask)) return {};
  if (mask.kind === "ellipse") {
    const cx = (mask.x + mask.w / 2) * 100;
    const cy = (mask.y + mask.h / 2) * 100;
    return {
      clipPath: `ellipse(${(mask.w / 2) * 100}% ${(mask.h / 2) * 100}% at ${cx}% ${cy}%)`,
    };
  }
  const top = mask.y * 100;
  const left = mask.x * 100;
  const right = Math.max(0, (1 - mask.x - mask.w) * 100);
  const bottom = Math.max(0, (1 - mask.y - mask.h) * 100);
  return { clipPath: `inset(${top}% ${right}% ${bottom}% ${left}%)` };
}
