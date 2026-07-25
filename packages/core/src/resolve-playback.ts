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
  /** All visible video/image layers bottom→top. */
  videoLayers: PlaybackLayer[];
  /** Audible audio layers at playhead. */
  audioLayers: PlaybackLayer[];
  /** Whether original video audio should play (any unmuted video track with clip). */
  videoAudioMuted: boolean;
};

function clipContains(clip: Clip, t: number): boolean {
  return t >= clip.start && t < clip.start + clip.duration;
}

function mediaTimeAt(clip: Clip, t: number): number {
  return clip.in + (t - clip.start);
}

function opacityOf(clip: Clip): number {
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
  return Math.max(max, DEFAULT_TIMELINE_DURATION_SEC);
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
      if (opacityOf(clip) <= 0.001) continue;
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

  const primary = videoLayers.length > 0 ? videoLayers[videoLayers.length - 1]! : null;

  return {
    primary,
    videoLayers,
    audioLayers,
    videoAudioMuted: !anyVideoAudio,
  };
}

export function clipCssTransform(transform: Transform): string {
  const { x, y, scaleX, scaleY, rotation } = transform;
  return `translate(${x}%, ${y}%) scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`;
}

export function clipOpacity(clip: Clip): number {
  return opacityOf(clip);
}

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
