/**
 * Still Studio output presets and crop helpers (pure, no DOM).
 */

export type PhotoPresetId =
  | "youtube_thumb"
  | "shorts"
  | "square"
  | "project"
  | "custom";

export type PhotoOutputSize = {
  width: number;
  height: number;
};

/** Normalized crop in source image space (0–1). */
export type NormRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type PhotoPresetDef = {
  id: PhotoPresetId;
  label: string;
  /** Fixed size when not project/custom. */
  width?: number;
  height?: number;
};

export const PHOTO_PRESETS: PhotoPresetDef[] = [
  {
    id: "youtube_thumb",
    label: "YouTube",
    width: 1280,
    height: 720,
  },
  {
    id: "shorts",
    label: "Shorts / TikTok",
    width: 1080,
    height: 1920,
  },
  {
    id: "square",
    label: "1:1",
    width: 1080,
    height: 1080,
  },
  { id: "project", label: "Proyecto" },
  { id: "custom", label: "Personalizado" },
];

export function outputSizeForPreset(
  id: PhotoPresetId,
  projectSize?: PhotoOutputSize | null,
  custom?: PhotoOutputSize | null,
): PhotoOutputSize {
  if (id === "project") {
    const w = projectSize?.width ?? 1920;
    const h = projectSize?.height ?? 1080;
    return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
  }
  if (id === "custom") {
    const w = custom?.width ?? 1280;
    const h = custom?.height ?? 720;
    return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
  }
  const preset = PHOTO_PRESETS.find((p) => p.id === id);
  if (!preset?.width || !preset.height) {
    return { width: 1280, height: 720 };
  }
  return { width: preset.width, height: preset.height };
}

/**
 * Cover-fit crop: largest centered rect in the source that matches target aspect (w/h).
 */
export function fitCoverCrop(
  sourceW: number,
  sourceH: number,
  targetAspect: number,
): NormRect {
  const sw = Math.max(1, sourceW);
  const sh = Math.max(1, sourceH);
  const aspect = targetAspect > 0 ? targetAspect : 16 / 9;
  const sourceAspect = sw / sh;

  if (sourceAspect > aspect) {
    // Source wider → crop sides
    const w = aspect / sourceAspect;
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  // Source taller → crop top/bottom
  const h = sourceAspect / aspect;
  return { x: 0, y: (1 - h) / 2, w: 1, h };
}

/**
 * Shrink the cover crop by zoom (>=1) and offset with pan in [-1, 1]
 * relative to available slack inside the source.
 */
export function adjustCrop(
  base: NormRect,
  zoom: number,
  panX: number,
  panY: number,
): NormRect {
  const z = Math.max(1, zoom);
  const w = Math.min(1, base.w / z);
  const h = Math.min(1, base.h / z);
  const slackX = Math.max(0, 1 - w);
  const slackY = Math.max(0, 1 - h);
  const cx = base.x + base.w / 2;
  const cy = base.y + base.h / 2;
  let x = cx - w / 2 + (panX || 0) * (slackX / 2);
  let y = cy - h / 2 + (panY || 0) * (slackY / 2);
  x = Math.min(Math.max(0, x), 1 - w);
  y = Math.min(Math.max(0, y), 1 - h);
  return { x, y, w, h };
}

/** CSS filter string from simple grade knobs (percent-ish). */
export function gradeFilterCss(grade: {
  brightness: number;
  contrast: number;
  saturation: number;
}): string {
  const b = 1 + (grade.brightness || 0) / 100;
  const c = 1 + (grade.contrast || 0) / 100;
  const s = 1 + (grade.saturation || 0) / 100;
  return `brightness(${b}) contrast(${c}) saturate(${s})`;
}
