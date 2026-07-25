import {
  clampTracksToDuration,
  createKeyframe,
  ensureTrack,
  findTrack,
  setTracksProperty,
  sortKeyframes,
  splitTracksAt,
  upsertKeyframeOnTrack,
  type AnimProperty,
  type EasingId,
  type KeyframeTrack,
} from "../keyframes";
import { createId } from "../id";
import type { Clip, Project } from "../types";

function mapClipAnimation(
  project: Project,
  clipId: string,
  map: (clip: Clip) => Clip,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((c) => (c.id === clipId ? map(c) : c)),
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function upsertClipKeyframe(
  project: Project,
  clipId: string,
  property: AnimProperty,
  t: number,
  value: number,
  easingOut?: EasingId,
): Project {
  return mapClipAnimation(project, clipId, (clip) => {
    const localT = Math.min(Math.max(0, t), clip.duration);
    let tracks = ensureTrack(clip.animation, property);
    const tr = findTrack(tracks, property)!;
    const next = upsertKeyframeOnTrack(tr, localT, value, easingOut);
    tracks = setTracksProperty(tracks, property, next);
    return { ...clip, animation: tracks };
  });
}

export function deleteClipKeyframe(
  project: Project,
  clipId: string,
  property: AnimProperty,
  keyframeId: string,
): Project {
  return mapClipAnimation(project, clipId, (clip) => {
    const tr = findTrack(clip.animation, property);
    if (!tr) return clip;
    const keyframes = tr.keyframes.filter((kf) => kf.id !== keyframeId);
    const tracks = setTracksProperty(clip.animation, property, {
      ...tr,
      keyframes,
    }).filter((t) => t.keyframes.length > 0 || t.property === property);
    // Drop empty tracks
    const cleaned = tracks.filter((t) => t.keyframes.length > 0);
    return {
      ...clip,
      animation: cleaned.length ? cleaned : undefined,
    };
  });
}

export function moveClipKeyframe(
  project: Project,
  clipId: string,
  property: AnimProperty,
  keyframeId: string,
  nextT: number,
): Project {
  return mapClipAnimation(project, clipId, (clip) => {
    const tr = findTrack(clip.animation, property);
    if (!tr) return clip;
    const t = Math.min(Math.max(0, nextT), clip.duration);
    const keyframes = sortKeyframes(
      tr.keyframes.map((kf) => (kf.id === keyframeId ? { ...kf, t } : kf)),
    );
    return {
      ...clip,
      animation: setTracksProperty(clip.animation, property, {
        ...tr,
        keyframes,
      }),
    };
  });
}

export function setClipKeyframeEasing(
  project: Project,
  clipId: string,
  property: AnimProperty,
  keyframeId: string,
  easingOut: EasingId,
): Project {
  return mapClipAnimation(project, clipId, (clip) => {
    const tr = findTrack(clip.animation, property);
    if (!tr) return clip;
    const keyframes = tr.keyframes.map((kf) =>
      kf.id === keyframeId ? { ...kf, easingOut } : kf,
    );
    return {
      ...clip,
      animation: setTracksProperty(clip.animation, property, {
        ...tr,
        keyframes,
      }),
    };
  });
}

export function clearClipPropertyTrack(
  project: Project,
  clipId: string,
  property: AnimProperty,
): Project {
  return mapClipAnimation(project, clipId, (clip) => {
    const cleaned = (clip.animation ?? []).filter(
      (tr) => tr.property !== property,
    );
    return {
      ...clip,
      animation: cleaned.length ? cleaned : undefined,
    };
  });
}

export type AnimationPreset = "fadeIn" | "fadeOut" | "zoomPunch";

export function applyClipAnimationPreset(
  project: Project,
  clipId: string,
  preset: AnimationPreset,
  opts?: { duration?: number },
): Project {
  return mapClipAnimation(project, clipId, (clip) => {
    const fadeDur = Math.min(opts?.duration ?? 0.5, clip.duration / 2);
    let animation = clip.animation ? [...clip.animation] : [];

    const setProp = (property: AnimProperty, keyframes: KeyframeTrack["keyframes"]) => {
      animation = setTracksProperty(animation, property, { property, keyframes });
    };

    if (preset === "fadeIn") {
      setProp("opacity", [
        createKeyframe(0, 0, "easeOut"),
        createKeyframe(fadeDur, 1, "linear"),
      ]);
    } else if (preset === "fadeOut") {
      const start = Math.max(0, clip.duration - fadeDur);
      setProp("opacity", [
        createKeyframe(start, 1, "easeIn"),
        createKeyframe(clip.duration, 0, "linear"),
      ]);
    } else if (preset === "zoomPunch") {
      const mid = clip.duration / 2;
      const punch = Math.min(0.35, clip.duration / 3);
      const kfs = [
        createKeyframe(Math.max(0, mid - punch), 1, "easeOutQuart"),
        createKeyframe(mid, 1.25, "easeInOutQuart"),
        createKeyframe(Math.min(clip.duration, mid + punch), 1, "linear"),
      ];
      setProp("scaleX", kfs);
      setProp(
        "scaleY",
        kfs.map((k) => ({ ...k, id: createId() })),
      );
    }

    return { ...clip, animation };
  });
}

/** After trim, clamp keyframes to the new duration. */
export function remapClipAnimationAfterTrim(clip: Clip): Clip {
  const animation = clampTracksToDuration(clip.animation, clip.duration);
  return { ...clip, animation };
}

/** Split animation when splitting a clip at local time. */
export function animationForSplit(
  clip: Clip,
  atLocal: number,
): { left?: KeyframeTrack[]; right?: KeyframeTrack[] } {
  return splitTracksAt(clip.animation, atLocal);
}
