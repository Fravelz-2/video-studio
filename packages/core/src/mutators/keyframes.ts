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
    // Drop other keyframes that land on the same time (keep the moved one).
    const keyframes = sortKeyframes(
      tr.keyframes
        .filter(
          (kf) => kf.id === keyframeId || Math.abs(kf.t - t) > 1e-3,
        )
        .map((kf) => (kf.id === keyframeId ? { ...kf, t } : kf)),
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

export type AnimationPreset =
  | "fadeIn"
  | "fadeOut"
  | "zoomPunch"
  | "slideIn"
  | "kenBurnsIn"
  | "kenBurnsLeft"
  | "kenBurnsRight";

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
    } else if (preset === "slideIn") {
      setProp("opacity", [
        createKeyframe(0, 0, "easeOut"),
        createKeyframe(fadeDur, 1, "linear"),
      ]);
      setProp("x", [
        createKeyframe(0, -120, "easeOut"),
        createKeyframe(fadeDur, 0, "linear"),
      ]);
    } else if (preset === "kenBurnsIn") {
      const scaleKfs = [
        createKeyframe(0, 1, "easeInOut"),
        createKeyframe(clip.duration, 1.18, "linear"),
      ];
      setProp("scaleX", scaleKfs);
      setProp(
        "scaleY",
        scaleKfs.map((k) => ({ ...k, id: createId() })),
      );
    } else if (preset === "kenBurnsLeft") {
      setProp("x", [
        createKeyframe(0, 40, "easeInOut"),
        createKeyframe(clip.duration, -40, "linear"),
      ]);
      const scaleKfs = [
        createKeyframe(0, 1.05, "linear"),
        createKeyframe(clip.duration, 1.12, "linear"),
      ];
      setProp("scaleX", scaleKfs);
      setProp(
        "scaleY",
        scaleKfs.map((k) => ({ ...k, id: createId() })),
      );
    } else if (preset === "kenBurnsRight") {
      setProp("x", [
        createKeyframe(0, -40, "easeInOut"),
        createKeyframe(clip.duration, 40, "linear"),
      ]);
      const scaleKfs = [
        createKeyframe(0, 1.05, "linear"),
        createKeyframe(clip.duration, 1.12, "linear"),
      ];
      setProp("scaleX", scaleKfs);
      setProp(
        "scaleY",
        scaleKfs.map((k) => ({ ...k, id: createId() })),
      );
    }

    return { ...clip, animation };
  });
}

/** Upsert a composition/look keyframe on studio.animation (absolute timeline time). */
export function upsertStudioKeyframe(
  project: Project,
  property: AnimProperty,
  t: number,
  value: number,
  easingOut?: EasingId,
): Project {
  const studio = project.studio;
  if (!studio) return project;
  let tracks = ensureTrack(studio.animation, property);
  const tr = findTrack(tracks, property)!;
  const next = upsertKeyframeOnTrack(tr, Math.max(0, t), value, easingOut);
  tracks = setTracksProperty(tracks, property, next);
  return {
    ...project,
    studio: { ...studio, animation: tracks },
    updatedAt: new Date().toISOString(),
  };
}

export function deleteStudioKeyframe(
  project: Project,
  property: AnimProperty,
  keyframeId: string,
): Project {
  const studio = project.studio;
  if (!studio?.animation) return project;
  const tr = findTrack(studio.animation, property);
  if (!tr) return project;
  const keyframes = tr.keyframes.filter((kf) => kf.id !== keyframeId);
  const cleaned = setTracksProperty(studio.animation, property, {
    ...tr,
    keyframes,
  }).filter((t) => t.keyframes.length > 0);
  return {
    ...project,
    studio: {
      ...studio,
      animation: cleaned.length ? cleaned : undefined,
    },
    updatedAt: new Date().toISOString(),
  };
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
