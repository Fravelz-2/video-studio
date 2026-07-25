import { resolveClipVisualAt } from "./resolve-animation";
import { DEFAULT_TIMELINE_DURATION_SEC } from "./studio-extras";
import type { Clip, Project, Track, Transform } from "./types";

export type PlaybackLayer = {
  track: Track;
  clip: Clip;
  /** Media time (seconds) inside the asset at this playhead. */
  mediaTime: number;
};

export type PlaybackFrame = {
  /** Topmost visible video/image layer (last video/overlay track wins). */
  primary: PlaybackLayer | null;
  /**
   * Layer that should drive the HTML media element in preview.
   * Prefers `video` tracks so branding overlays don't replace the clip.
   */
  mediaPrimary: PlaybackLayer | null;
  /** Visible overlay-track layers at playhead (bottom→top), excluding mediaPrimary. */
  overlayLayers: PlaybackLayer[];
  /** All visible video/image layers bottom→top. */
  videoLayers: PlaybackLayer[];
  /** Audible audio layers at playhead. */
  audioLayers: PlaybackLayer[];
  /** Whether original video audio should play (any unmuted video track with clip). */
  videoAudioMuted: boolean;
};

function clipContains(clip: Clip, t: number): boolean {
  // Inclusive end so the last frame of a clip still resolves.
  return t >= clip.start && t <= clip.start + clip.duration + 1e-4;
}

function mediaTimeAt(clip: Clip, t: number): number {
  const local = Math.min(Math.max(0, t - clip.start), clip.duration);
  return clip.in + local;
}

function opacityOf(clip: Clip, timelineT?: number): number {
  if (timelineT != null) {
    return resolveClipVisualAt(clip, timelineT).opacity;
  }
  const fx = clip.effects.find((e) => e.type === "opacity");
  return fx && fx.type === "opacity" ? fx.value : 1;
}

/** End of the last clip on the timeline (or default empty duration). */
export function compositionDuration(project: Project | null | undefined): number {
  if (!project) return DEFAULT_TIMELINE_DURATION_SEC;
  let max = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      max = Math.max(max, clip.start + clip.duration);
    }
  }
  // Empty timeline keeps a default length for the ruler; otherwise use real end.
  if (max <= 0) return DEFAULT_TIMELINE_DURATION_SEC;
  return max;
}

/** First timeline time at/after `from` that has a visible video/overlay clip. */
export function nextVideoClipStart(
  project: Project | null | undefined,
  from: number,
): number | null {
  if (!project) return null;
  let best: number | null = null;
  for (const track of project.tracks) {
    if (track.hidden) continue;
    if (track.type !== "video" && track.type !== "overlay") continue;
    for (const clip of track.clips) {
      if (clip.start + clip.duration <= from + 1e-4) continue;
      const start = Math.max(from, clip.start);
      if (best == null || start < best) best = start;
    }
  }
  return best;
}

/**
 * Resolve which clips are active at timeline time `t`.
 * Hidden tracks are skipped for video; muted tracks are skipped for audio.
 */
export function resolvePlaybackAt(
  project: Project | null | undefined,
  t: number,
): PlaybackFrame {
  const empty: PlaybackFrame = {
    primary: null,
    mediaPrimary: null,
    overlayLayers: [],
    videoLayers: [],
    audioLayers: [],
    videoAudioMuted: true,
  };
  if (!project) return empty;

  const videoLayers: PlaybackLayer[] = [];
  const audioLayers: PlaybackLayer[] = [];
  let anyVideoAudio = false;

  for (const track of project.tracks) {
    if (track.hidden) continue;
    for (const clip of track.clips) {
      if (!clipContains(clip, t)) continue;
      if (opacityOf(clip, t) <= 0.001) continue;
      const layer: PlaybackLayer = {
        track,
        clip,
        mediaTime: mediaTimeAt(clip, t),
      };
      if (track.type === "video" || track.type === "overlay") {
        videoLayers.push(layer);
        if (!track.muted) anyVideoAudio = true;
      } else if (track.type === "audio") {
        if (!track.muted) audioLayers.push(layer);
      }
    }
  }

  const primary =
    videoLayers.length > 0 ? videoLayers[videoLayers.length - 1]! : null;
  const fromVideoTrack = videoLayers.filter((l) => l.track.type === "video");
  const mediaPrimary =
    fromVideoTrack.length > 0
      ? fromVideoTrack[fromVideoTrack.length - 1]!
      : primary;
  const mediaId = mediaPrimary?.clip.id;
  const overlayLayers = videoLayers.filter(
    (l) => l.track.type === "overlay" && l.clip.id !== mediaId,
  );

  return {
    primary,
    mediaPrimary,
    overlayLayers,
    videoLayers,
    audioLayers,
    videoAudioMuted: !anyVideoAudio,
  };
}

export function clipCssTransform(transform: Transform): string {
  const { x, y, scaleX, scaleY, rotation } = transform;
  return `translate(${x}%, ${y}%) scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`;
}

export function clipOpacity(clip: Clip, timelineT?: number): number {
  return opacityOf(clip, timelineT);
}

export {
  resolveClipVisualAt,
  resolveCanvasElementAt,
  resolveLookAt,
  clipLocalTime,
  getPropertyBaseValue,
  elementTimelineBounds,
} from "./resolve-animation";
export type {
  ResolvedClipVisual,
  ResolvedCanvasElement,
} from "./resolve-animation";

export function clipCropStyle(transform: Transform): {
  clipPath?: string;
  objectPosition?: string;
} {
  const crop = transform.crop;
  if (!crop) return {};
  const top = crop.y * 100;
  const left = crop.x * 100;
  const right = Math.max(0, (1 - crop.x - crop.w) * 100);
  const bottom = Math.max(0, (1 - crop.y - crop.h) * 100);
  return {
    clipPath: `inset(${top}% ${right}% ${bottom}% ${left}%)`,
  };
}

/** Flatten visible video clips on non-hidden tracks into export segments (timeline order). */
export function flattenVideoSegments(project: Project): Array<{
  clip: Clip;
  trackId: string;
  timelineStart: number;
  timelineEnd: number;
}> {
  const segs: Array<{
    clip: Clip;
    trackId: string;
    timelineStart: number;
    timelineEnd: number;
  }> = [];
  for (const track of project.tracks) {
    if (track.hidden) continue;
    if (track.type !== "video" && track.type !== "overlay") continue;
    for (const clip of track.clips) {
      segs.push({
        clip,
        trackId: track.id,
        timelineStart: clip.start,
        timelineEnd: clip.start + clip.duration,
      });
    }
  }
  segs.sort((a, b) => a.timelineStart - b.timelineStart);
  return segs;
}
