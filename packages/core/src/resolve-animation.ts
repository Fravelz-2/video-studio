import type { CanvasElement, EditorLook, StudioExtras } from "./studio-extras";
import {
  sampleTrack,
  type KeyframeTrack,
} from "./keyframes";
import type { Clip, ClipMask, Transform } from "./types";
import { DEFAULT_TRANSFORM } from "./types";
import { clipTransitionOutMul } from "./clip-effects";
import { normalizeClipMask } from "./clip-mask";

export type ResolvedClipVisual = {
  transform: Transform;
  opacity: number;
  gain: number;
  localT: number;
  mask?: ClipMask;
};

export type ResolvedCanvasElement = CanvasElement & {
  localT: number;
  active: boolean;
};

function baseOpacity(clip: Clip): number {
  const fx = clip.effects.find((e) => e.type === "opacity" && e.enabled !== false);
  return fx && fx.type === "opacity" ? fx.value : 1;
}

function baseGain(clip: Clip): number {
  const fx = clip.effects.find((e) => e.type === "gain" && e.enabled !== false);
  if (fx && fx.type === "gain") {
    // dB → linear amplitude
    return Math.pow(10, fx.db / 20);
  }
  return 1;
}

export function clipLocalTime(clip: Clip, timelineT: number): number {
  return Math.min(Math.max(0, timelineT - clip.start), clip.duration);
}

/**
 * Resolve clip visual/audio scalars at timeline time, merging base + keyframes.
 */
export function resolveClipVisualAt(
  clip: Clip,
  timelineT: number,
): ResolvedClipVisual {
  const localT = clipLocalTime(clip, timelineT);
  const base = clip.transform ?? DEFAULT_TRANSFORM;
  const crop = base.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const anim = clip.animation;

  const transform: Transform = {
    x: sampleTrack(anim, "x", localT, base.x),
    y: sampleTrack(anim, "y", localT, base.y),
    scaleX: sampleTrack(anim, "scaleX", localT, base.scaleX),
    scaleY: sampleTrack(anim, "scaleY", localT, base.scaleY),
    rotation: sampleTrack(anim, "rotation", localT, base.rotation),
    crop: {
      x: sampleTrack(anim, "cropX", localT, crop.x),
      y: sampleTrack(anim, "cropY", localT, crop.y),
      w: sampleTrack(anim, "cropW", localT, crop.w),
      h: sampleTrack(anim, "cropH", localT, crop.h),
    },
  };

  const mask = clip.mask
    ? (() => {
        const sampled = {
          ...clip.mask,
          x: sampleTrack(anim, "maskX", localT, clip.mask.x),
          y: sampleTrack(anim, "maskY", localT, clip.mask.y),
          w: sampleTrack(anim, "maskW", localT, clip.mask.w),
          h: sampleTrack(anim, "maskH", localT, clip.mask.h),
          feather: sampleTrack(anim, "maskFeather", localT, clip.mask.feather),
        };
        return normalizeClipMask(sampled);
      })()
    : undefined;

  return {
    transform,
    opacity:
      sampleTrack(anim, "opacity", localT, baseOpacity(clip)) *
      clipTransitionOutMul(clip, timelineT),
    gain:
      sampleTrack(anim, "gain", localT, baseGain(clip)) *
      clipTransitionOutMul(clip, timelineT),
    localT,
    mask,
  };
}

export function elementTimelineBounds(
  el: CanvasElement,
  compositionDuration: number,
): { start: number; duration: number; end: number } {
  const start = el.start ?? 0;
  const duration =
    el.duration != null && el.duration > 0
      ? el.duration
      : Math.max(0, compositionDuration - start);
  return { start, duration, end: start + duration };
}

export function resolveCanvasElementAt(
  el: CanvasElement,
  timelineT: number,
  compositionDuration: number,
): ResolvedCanvasElement {
  const { start, duration } = elementTimelineBounds(el, compositionDuration);
  const active =
    timelineT >= start - 1e-4 && timelineT <= start + duration + 1e-4;
  const localT = Math.min(Math.max(0, timelineT - start), duration);
  const anim = el.animation;

  return {
    ...el,
    active,
    localT,
    x: sampleTrack(anim, "x", localT, el.x),
    y: sampleTrack(anim, "y", localT, el.y),
    width: sampleTrack(anim, "width", localT, el.width),
    height: sampleTrack(anim, "height", localT, el.height),
    rotation: sampleTrack(anim, "rotation", localT, el.rotation),
    opacity: sampleTrack(anim, "opacity", localT, el.opacity),
  };
}

export function resolveLookAt(
  studio: StudioExtras,
  timelineT: number,
): EditorLook {
  const look = studio.look;
  const anim = studio.animation;
  return {
    ...look,
    masterVolume: sampleTrack(
      anim,
      "masterVolume",
      timelineT,
      look.masterVolume,
    ),
    colorGrade: {
      brightness: sampleTrack(
        anim,
        "brightness",
        timelineT,
        look.colorGrade.brightness,
      ),
      contrast: sampleTrack(
        anim,
        "contrast",
        timelineT,
        look.colorGrade.contrast,
      ),
      saturation: sampleTrack(
        anim,
        "saturation",
        timelineT,
        look.colorGrade.saturation,
      ),
    },
  };
}

export type CompositionZoomState = {
  scale: number;
  focusX: number;
  focusY: number;
  rotateX: number;
  rotateY: number;
  perspective: number;
};

/**
 * Composition zoom from studio.animation tracks (absolute timeline time).
 * Returns null when there is no scale animation activity (scale ≈ 1 and no tracks).
 */
export function resolveCompositionZoomAt(
  studio: StudioExtras,
  timelineT: number,
): CompositionZoomState | null {
  const anim = studio.animation;
  if (!anim?.length) return null;
  const hasScale =
    sampleTrack(anim, "scaleX", timelineT, 1) !== 1 ||
    sampleTrack(anim, "scaleY", timelineT, 1) !== 1 ||
    Boolean(
      anim.find(
        (tr) =>
          (tr.property === "scaleX" || tr.property === "scaleY") &&
          tr.keyframes.length > 0,
      ),
    );
  if (!hasScale) return null;
  const scaleX = sampleTrack(anim, "scaleX", timelineT, 1);
  const scaleY = sampleTrack(anim, "scaleY", timelineT, 1);
  return {
    scale: (scaleX + scaleY) / 2,
    focusX: sampleTrack(anim, "x", timelineT, 50),
    focusY: sampleTrack(anim, "y", timelineT, 50),
    rotateX: 0,
    rotateY: 0,
    perspective: 800,
  };
}

export function getPropertyBaseValue(
  clip: Clip,
  property: import("./keyframes").AnimProperty,
): number {
  const t = clip.transform;
  const crop = t.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  switch (property) {
    case "x":
      return t.x;
    case "y":
      return t.y;
    case "scaleX":
      return t.scaleX;
    case "scaleY":
      return t.scaleY;
    case "rotation":
      return t.rotation;
    case "opacity":
      return baseOpacity(clip);
    case "cropX":
      return crop.x;
    case "cropY":
      return crop.y;
    case "cropW":
      return crop.w;
    case "cropH":
      return crop.h;
    case "gain":
      return baseGain(clip);
    case "maskX":
      return clip.mask?.x ?? 0.1;
    case "maskY":
      return clip.mask?.y ?? 0.1;
    case "maskW":
      return clip.mask?.w ?? 0.8;
    case "maskH":
      return clip.mask?.h ?? 0.8;
    case "maskFeather":
      return clip.mask?.feather ?? 0;
    default:
      return 0;
  }
}

export type { KeyframeTrack };
