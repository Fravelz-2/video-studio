import { createId } from "./id";
import {
  createKeyframe,
  easeInOutQuart,
  easeOutQuart,
  sortKeyframes,
  type Keyframe,
  type KeyframeTrack,
} from "./keyframes";
import type { Clip, Effect, Project } from "./types";
import {
  DEFAULT_STUDIO_EXTRAS,
  type StudioExtras,
  type ZoomFragment,
} from "./studio-extras";

function zoomLevelToFactor(level: number): number {
  const minZoom = 1.2;
  const maxZoom = 4.0;
  const normalized = (level - 1) / 9;
  return minZoom + (maxZoom - minZoom) * normalized;
}

function speedToTransitionSec(speed: number): number {
  const minMs = 150;
  const maxMs = 2000;
  const normalized = (speed - 1) / 9;
  return (maxMs - (maxMs - minMs) * normalized) / 1000;
}

/**
 * Convert a ZoomFragment into composition-absolute scale/x/y tracks (as
 * discrete keyframes approximating entry/hold/exit).
 */
export function zoomFragmentToTracks(frag: ZoomFragment): KeyframeTrack[] {
  const start = frag.startTime;
  const end = frag.endTime;
  const transition = speedToTransitionSec(frag.speed);
  const entryEnd = start + transition;
  const exitStart = end;
  const exitEnd = end + transition;
  const scale = zoomLevelToFactor(frag.zoomLevel);
  const fx = frag.focusX;
  const fy = frag.focusY;
  const endX = frag.movementEnabled ? (frag.movementEndX ?? fx) : fx;
  const endY = frag.movementEnabled ? (frag.movementEndY ?? fy) : fy;

  const scaleKfs: Keyframe[] = sortKeyframes([
    createKeyframe(start, 1, "easeOutQuart"),
    createKeyframe(entryEnd, scale, "linear"),
    createKeyframe(exitStart, scale, "easeOutQuart"),
    createKeyframe(exitEnd, 1, "linear"),
  ]);
  const xKfs: Keyframe[] = sortKeyframes([
    createKeyframe(start, fx, "easeInOutQuart"),
    createKeyframe(entryEnd, fx, "easeInOutQuart"),
    createKeyframe(exitStart, endX, "linear"),
    createKeyframe(exitEnd, endX, "linear"),
  ]);
  const yKfs: Keyframe[] = sortKeyframes([
    createKeyframe(start, fy, "easeInOutQuart"),
    createKeyframe(entryEnd, fy, "easeInOutQuart"),
    createKeyframe(exitStart, endY, "linear"),
    createKeyframe(exitEnd, endY, "linear"),
  ]);

  // Suppress unused import warnings if tree-shaken differently — keep easings referenced.
  void easeOutQuart;
  void easeInOutQuart;

  return [
    { property: "scaleX", keyframes: scaleKfs },
    { property: "scaleY", keyframes: scaleKfs.map((k) => ({ ...k, id: createId() })) },
    { property: "x", keyframes: xKfs },
    { property: "y", keyframes: yKfs },
  ];
}

function mergeTracks(into: KeyframeTrack[], extra: KeyframeTrack[]): KeyframeTrack[] {
  const map = new Map<string, Keyframe[]>();
  for (const tr of [...into, ...extra]) {
    const prev = map.get(tr.property) ?? [];
    map.set(tr.property, sortKeyframes([...prev, ...tr.keyframes]));
  }
  return [...map.entries()].map(([property, keyframes]) => ({
    property: property as KeyframeTrack["property"],
    keyframes,
  }));
}

function effectZoomToClipTracks(
  effect: Extract<Effect, { type: "zoom" }>,
  clipStart: number,
): KeyframeTrack[] {
  const scale: Keyframe[] = [];
  const x: Keyframe[] = [];
  const y: Keyframe[] = [];
  for (const kf of effect.keyframes) {
    const t = Math.max(0, kf.t - clipStart);
    scale.push(createKeyframe(t, kf.scale, "easeInOut"));
    x.push(createKeyframe(t, kf.x, "easeInOut"));
    y.push(createKeyframe(t, kf.y, "easeInOut"));
  }
  return [
    { property: "scaleX", keyframes: sortKeyframes(scale) },
    {
      property: "scaleY",
      keyframes: sortKeyframes(scale.map((k) => ({ ...k, id: createId() }))),
    },
    { property: "x", keyframes: sortKeyframes(x) },
    { property: "y", keyframes: sortKeyframes(y) },
  ];
}

function migrateClip(clip: Clip): Clip {
  const zoomFx = clip.effects.find((e): e is Extract<Effect, { type: "zoom" }> => e.type === "zoom");
  if (!zoomFx || zoomFx.keyframes.length === 0) return clip;
  const tracks = effectZoomToClipTracks(zoomFx, clip.start);
  const animation = mergeTracks(clip.animation ?? [], tracks);
  return {
    ...clip,
    animation,
    effects: clip.effects.filter((e) => e.type !== "zoom"),
  };
}

/**
 * Normalize a project: fold legacy zoomFragments / Effect.zoom into keyframe tracks.
 * Clears zoomFragments after migration into studio.animation (composition space).
 */
export function migrateProjectAnimation(project: Project): Project {
  let studio: StudioExtras = {
    ...DEFAULT_STUDIO_EXTRAS,
    ...project.studio,
    look: { ...DEFAULT_STUDIO_EXTRAS.look, ...project.studio?.look },
    mockup: { ...DEFAULT_STUDIO_EXTRAS.mockup, ...project.studio?.mockup },
    camera: { ...DEFAULT_STUDIO_EXTRAS.camera, ...project.studio?.camera },
    canvasElements: project.studio?.canvasElements ?? [],
    zoomFragments: project.studio?.zoomFragments ?? [],
  };

  let animation = studio.animation ? [...studio.animation] : [];
  if (studio.zoomFragments.length > 0) {
    for (const frag of studio.zoomFragments) {
      animation = mergeTracks(animation, zoomFragmentToTracks(frag));
    }
    studio = {
      ...studio,
      animation,
      zoomFragments: [],
      selectedZoomId: null,
    };
  }

  const tracks = project.tracks.map((track) => ({
    ...track,
    clips: track.clips.map(migrateClip),
  }));

  return {
    ...project,
    tracks,
    studio,
  };
}
