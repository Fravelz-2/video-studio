import type { ClipFilterId } from "./types";

export function defaultFilterAmount(id: ClipFilterId): number {
  switch (id) {
    case "grayscale":
      return 1;
    case "sepia":
      return 0.85;
    case "blur":
      return 4;
    case "contrastBoost":
      return 1.35;
    case "brightness":
      return 1.15;
    case "saturate":
      return 1.4;
    case "hue":
      return 0;
    case "invert":
      return 1;
    case "vignette":
      return 0.55;
    case "glow":
      return 0.45;
    case "grain":
      return 0.35;
    case "sharpen":
      return 0.45;
    case "duotone":
      return 1;
    case "hatch":
      return 0.65;
    default:
      return 1;
  }
}

export function defaultFilterSoftness(): number {
  return 0.45;
}
