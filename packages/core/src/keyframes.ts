import { createId } from "./id";

export type EasingId =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "easeOutQuart"
  | "easeInOutQuart";

export interface Keyframe {
  id: string;
  /** Local time on the animated target (seconds). */
  t: number;
  value: number;
  /** Easing toward the next keyframe. */
  easingOut: EasingId;
}

export type AnimProperty =
  | "x"
  | "y"
  | "scaleX"
  | "scaleY"
  | "rotation"
  | "opacity"
  | "cropX"
  | "cropY"
  | "cropW"
  | "cropH"
  | "gain"
  | "width"
  | "height"
  | "brightness"
  | "contrast"
  | "saturation"
  | "masterVolume"
  | "maskX"
  | "maskY"
  | "maskW"
  | "maskH"
  | "maskFeather";

export interface KeyframeTrack {
  property: AnimProperty;
  keyframes: Keyframe[];
}

export const CLIP_ANIM_PROPERTIES: AnimProperty[] = [
  "x",
  "y",
  "scaleX",
  "scaleY",
  "rotation",
  "opacity",
  "cropX",
  "cropY",
  "cropW",
  "cropH",
  "gain",
  "maskX",
  "maskY",
  "maskW",
  "maskH",
  "maskFeather",
];

export const CANVAS_ANIM_PROPERTIES: AnimProperty[] = [
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "opacity",
];

export const LOOK_ANIM_PROPERTIES: AnimProperty[] = [
  "brightness",
  "contrast",
  "saturation",
  "masterVolume",
];

export function easeLinear(t: number): number {
  return t;
}

export function easeInQuad(t: number): number {
  return t * t;
}

export function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

export function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

export function applyEasing(id: EasingId, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  switch (id) {
    case "easeIn":
      return easeInQuad(x);
    case "easeOut":
      return easeOutQuad(x);
    case "easeInOut":
      return easeInOutQuad(x);
    case "easeOutQuart":
      return easeOutQuart(x);
    case "easeInOutQuart":
      return easeInOutQuart(x);
    case "linear":
    default:
      return easeLinear(x);
  }
}

export function sortKeyframes(keyframes: Keyframe[]): Keyframe[] {
  return [...keyframes].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
}

export function findTrack(
  tracks: KeyframeTrack[] | undefined,
  property: AnimProperty,
): KeyframeTrack | undefined {
  return tracks?.find((tr) => tr.property === property);
}

export function trackHasKeyframes(
  tracks: KeyframeTrack[] | undefined,
  property: AnimProperty,
): boolean {
  const tr = findTrack(tracks, property);
  return Boolean(tr && tr.keyframes.length > 0);
}

/**
 * Interpolate a scalar keyframe list at local time `t`.
 * Holds the first/last value outside the spanned range.
 */
export function interpolateNumber(
  keyframes: Keyframe[],
  t: number,
): number | undefined {
  if (!keyframes.length) return undefined;
  const sorted = sortKeyframes(keyframes);
  if (t <= sorted[0]!.t) return sorted[0]!.value;
  const last = sorted[sorted.length - 1]!;
  if (t >= last.t) return last.value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-9, b.t - a.t);
      const u = applyEasing(a.easingOut, (t - a.t) / span);
      return a.value + (b.value - a.value) * u;
    }
  }
  return last.value;
}

export function sampleTrack(
  tracks: KeyframeTrack[] | undefined,
  property: AnimProperty,
  localT: number,
  fallback: number,
): number {
  const tr = findTrack(tracks, property);
  if (!tr || tr.keyframes.length === 0) return fallback;
  return interpolateNumber(tr.keyframes, localT) ?? fallback;
}

export function createKeyframe(
  t: number,
  value: number,
  easingOut: EasingId = "easeInOut",
): Keyframe {
  return { id: createId(), t, value, easingOut };
}

export function upsertKeyframeOnTrack(
  track: KeyframeTrack,
  t: number,
  value: number,
  easingOut?: EasingId,
  epsilon = 1e-3,
): KeyframeTrack {
  const sorted = sortKeyframes(track.keyframes);
  const existing = sorted.find((kf) => Math.abs(kf.t - t) <= epsilon);
  let keyframes: Keyframe[];
  if (existing) {
    keyframes = sorted.map((kf) =>
      kf.id === existing.id
        ? {
            ...kf,
            t,
            value,
            easingOut: easingOut ?? kf.easingOut,
          }
        : kf,
    );
  } else {
    keyframes = sortKeyframes([
      ...sorted,
      createKeyframe(t, value, easingOut ?? "easeInOut"),
    ]);
  }
  return { ...track, keyframes };
}

export function ensureTrack(
  tracks: KeyframeTrack[] | undefined,
  property: AnimProperty,
): KeyframeTrack[] {
  const list = tracks ? [...tracks] : [];
  if (!list.some((tr) => tr.property === property)) {
    list.push({ property, keyframes: [] });
  }
  return list;
}

export function setTracksProperty(
  tracks: KeyframeTrack[] | undefined,
  property: AnimProperty,
  nextTrack: KeyframeTrack,
): KeyframeTrack[] {
  const list = ensureTrack(tracks, property);
  return list.map((tr) => (tr.property === property ? nextTrack : tr));
}

/** Clamp / drop keyframes outside `[0, duration]`. */
export function clampTracksToDuration(
  tracks: KeyframeTrack[] | undefined,
  duration: number,
): KeyframeTrack[] | undefined {
  if (!tracks?.length) return tracks;
  const dur = Math.max(0, duration);
  return tracks
    .map((tr) => {
      // Sort by time first, then clamp, so collisions keep the later-in-time value.
      const keyframes = sortKeyframes(tr.keyframes)
        .map((kf) => ({
          ...kf,
          t: Math.min(dur, Math.max(0, kf.t)),
        }))
        .filter((kf, i, arr) => {
          const next = arr[i + 1];
          return !next || Math.abs(next.t - kf.t) > 1e-6;
        });
      return { ...tr, keyframes };
    })
    .filter((tr) => tr.keyframes.length > 0);
}

/** Split animation at local time: left keeps t < at; right shifts t' = t - at. */
export function splitTracksAt(
  tracks: KeyframeTrack[] | undefined,
  atLocal: number,
): { left?: KeyframeTrack[]; right?: KeyframeTrack[] } {
  if (!tracks?.length) return {};
  const left: KeyframeTrack[] = [];
  const right: KeyframeTrack[] = [];
  for (const tr of tracks) {
    const leftKfs: Keyframe[] = [];
    const rightKfs: Keyframe[] = [];
    for (const kf of sortKeyframes(tr.keyframes)) {
      if (kf.t <= atLocal + 1e-6) {
        leftKfs.push({ ...kf, t: Math.min(kf.t, atLocal) });
      }
      if (kf.t >= atLocal - 1e-6) {
        rightKfs.push({
          ...kf,
          id: createId(),
          t: Math.max(0, kf.t - atLocal),
        });
      }
    }
    // Seed boundary values so both sides hold correctly.
    const valueAt = interpolateNumber(tr.keyframes, atLocal);
    if (valueAt != null) {
      if (
        leftKfs.length &&
        Math.abs(leftKfs[leftKfs.length - 1]!.t - atLocal) > 1e-3
      ) {
        leftKfs.push(createKeyframe(atLocal, valueAt));
      }
      if (rightKfs.length && Math.abs(rightKfs[0]!.t) > 1e-3) {
        rightKfs.unshift(createKeyframe(0, valueAt));
      } else if (!rightKfs.length && leftKfs.length) {
        rightKfs.push(createKeyframe(0, valueAt));
      }
    }
    if (leftKfs.length) left.push({ property: tr.property, keyframes: leftKfs });
    if (rightKfs.length)
      right.push({ property: tr.property, keyframes: rightKfs });
  }
  return {
    left: left.length ? left : undefined,
    right: right.length ? right : undefined,
  };
}
