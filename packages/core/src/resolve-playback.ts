import { resolveClipVisualAt } from "./resolve-animation";
import {
  DEFAULT_TIMELINE_DURATION_SEC,
  MIN_TIMELINE_DURATION_SEC,
} from "./studio-extras";
import type { Clip, Project, Track, Transform } from "./types";
import {
  clipSpeedRate,
  clipTransitionInMul,
} from "./clip-effects";
import {
  transitionNeedsPeek,
  transitionProgress,
  type PlaybackTransition,
} from "./clip-transitions";

export type PlaybackLayer = {
  track: Track;
  clip: Clip;
  /** Media time (seconds) inside the asset at this playhead. */
  mediaTime: number;
  /** Extra opacity multiplier (e.g. crossfade-in). */
  opacityMul?: number;
  transition?: PlaybackTransition;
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
  const rate = clipSpeedRate(clip);
  const local = Math.min(Math.max(0, t - clip.start), clip.duration);
  const media = clip.in + local * rate;
  return Math.min(clip.out, Math.max(clip.in, media));
}

/** Next clip on the same track that abuts (or nearly abuts) this one. */
export function nextAbuttingClip(track: Track, clip: Clip): Clip | null {
  const end = clip.start + clip.duration;
  let best: Clip | null = null;
  for (const c of track.clips) {
    if (c.id === clip.id) continue;
    if (Math.abs(c.start - end) > 0.08) continue;
    if (!best || c.start < best.start) best = c;
  }
  return best;
}

function prevAbuttingClip(track: Track, clip: Clip): Clip | null {
  let best: Clip | null = null;
  for (const c of track.clips) {
    if (c.id === clip.id) continue;
    const end = c.start + c.duration;
    if (Math.abs(end - clip.start) > 0.08) continue;
    if (!best || c.start > best.start) best = c;
  }
  return best;
}

function opacityOf(clip: Clip, timelineT?: number, mul = 1): number {
  const base =
    timelineT != null
      ? resolveClipVisualAt(clip, timelineT).opacity
      : (() => {
          const fx = clip.effects.find((e) => e.type === "opacity");
          return fx && fx.type === "opacity" ? fx.value : 1;
        })();
  return base * mul;
}

/**
 * End of timeline content only (clips + canvas elements with explicit duration).
 * Elements without `duration` stretch to the composition end and are ignored
 * here to avoid circular dependence on {@link compositionDuration}.
 */
export function contentDuration(project: Project | null | undefined): number {
  if (!project) return 0;
  let max = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      max = Math.max(max, clip.start + clip.duration);
    }
  }
  for (const el of project.studio?.canvasElements ?? []) {
    if (el.duration != null && el.duration > 0) {
      max = Math.max(max, (el.start ?? 0) + el.duration);
    }
  }
  return max;
}

/** True when any track holds a clip (video, image, audio, captions…). */
export function hasTimelineClips(project: Project | null | undefined): boolean {
  return Boolean(project?.tracks.some((track) => track.clips.length > 0));
}

/** Manual composition length from studio settings (see {@link compositionDuration}). */
export function timelineDurationFloor(
  project: Project | null | undefined,
): number {
  const raw = project?.studio?.timelineDurationSec;
  if (raw != null && Number.isFinite(raw) && raw > 0) {
    return Math.max(MIN_TIMELINE_DURATION_SEC, raw);
  }
  return DEFAULT_TIMELINE_DURATION_SEC;
}

/**
 * Effective composition length. With timeline clips it is exactly the content
 * end, so exports carry no trailing padding. Without clips (canvas-only text,
 * stickers or nothing) the manual duration applies, extended by any element
 * with an explicit end.
 */
export function compositionDuration(project: Project | null | undefined): number {
  if (!project) return DEFAULT_TIMELINE_DURATION_SEC;
  const content = contentDuration(project);
  if (hasTimelineClips(project) && content > 0) return content;
  return Math.max(timelineDurationFloor(project), content);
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
 * Hidden tracks are skipped for video; muted / non-solo tracks are skipped for audio.
 * Includes early peek of the next clip during a crossfade-out window.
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

  const anyAudioSolo = project.tracks.some(
    (tr) => tr.type === "audio" && tr.solo,
  );
  const trackAudioAudible = (track: (typeof project.tracks)[number]) => {
    if (track.muted) return false;
    if (anyAudioSolo && track.type === "audio" && !track.solo) return false;
    return true;
  };

  const videoLayers: PlaybackLayer[] = [];
  const audioLayers: PlaybackLayer[] = [];
  let anyVideoAudio = false;
  const seen = new Set<string>();

  for (const track of project.tracks) {
    if (track.hidden) continue;
    for (const clip of track.clips) {
      const prev = prevAbuttingClip(track, clip);
      const inMul = clipTransitionInMul(clip, prev, t);
      const prevTr = prev?.transitionOut;
      const peekingPrev =
        Boolean(
          prevTr &&
            transitionNeedsPeek(prevTr.type) &&
            prevTr.durationSec > 0,
        ) &&
        t < clip.start - 1e-4 &&
        t >= prev!.start + prev!.duration - prevTr!.durationSec - 1e-4;

      if (peekingPrev) {
        const endPrev = prev!.start + prev!.duration;
        const d = prevTr!.durationSec;
        const fadeStart = endPrev - d;
        const localFromFade = Math.max(0, t - fadeStart);
        const mediaTime = Math.min(
          clip.out,
          Math.max(clip.in, clip.in + localFromFade * clipSpeedRate(clip)),
        );
        const progress = transitionProgress(prev!, t);
        const layer: PlaybackLayer = {
          track,
          clip,
          mediaTime,
          opacityMul: prevTr!.type === "crossfade" ? inMul : 1,
          transition: {
            type: prevTr!.type,
            progress,
            direction: prevTr!.direction,
            role: "in",
          },
        };
        if (track.type === "video" || track.type === "overlay") {
          if (!seen.has(clip.id)) {
            videoLayers.push(layer);
            seen.add(clip.id);
          }
          if (trackAudioAudible(track)) anyVideoAudio = true;
        }
        continue;
      }

      if (!clipContains(clip, t)) continue;
      const mul = clipTransitionInMul(clip, prev, t);
      if (opacityOf(clip, t, mul) <= 0.001) continue;
      const outProgress = transitionProgress(clip, t);
      const inProgress = prev?.transitionOut
        ? transitionProgress(prev, t)
        : 0;
      let transition: PlaybackTransition | undefined;
      if (
        prev?.transitionOut &&
        transitionNeedsPeek(prev.transitionOut.type) &&
        inProgress > 0 &&
        inProgress < 1 + 1e-4
      ) {
        transition = {
          type: prev.transitionOut.type,
          progress: inProgress,
          direction: prev.transitionOut.direction,
          role: "in",
        };
      } else if (clip.transitionOut && outProgress > 0) {
        transition = {
          type: clip.transitionOut.type,
          progress: outProgress,
          direction: clip.transitionOut.direction,
          role: "out",
        };
      }
      const layer: PlaybackLayer = {
        track,
        clip,
        mediaTime: mediaTimeAt(clip, t),
        opacityMul: mul,
        transition,
      };
      if (track.type === "video" || track.type === "overlay") {
        if (!seen.has(clip.id)) {
          videoLayers.push(layer);
          seen.add(clip.id);
        }
        if (trackAudioAudible(track)) anyVideoAudio = true;
      } else if (track.type === "audio") {
        if (trackAudioAudible(track)) audioLayers.push(layer);
      }
    }

    for (const clip of track.clips) {
      if (track.type !== "video" && track.type !== "overlay") continue;
      const tr = clip.transitionOut;
      if (!tr || !transitionNeedsPeek(tr.type) || tr.durationSec <= 0) continue;
      const end = clip.start + clip.duration;
      const fadeStart = end - tr.durationSec;
      if (t < fadeStart || t > end + 1e-4) continue;
      const next = nextAbuttingClip(track, clip);
      if (!next || seen.has(next.id)) continue;
      const localFromFade = Math.max(0, t - fadeStart);
      const mediaTime = Math.min(
        next.out,
        Math.max(next.in, next.in + localFromFade * clipSpeedRate(next)),
      );
      const progress = transitionProgress(clip, t);
      const mul =
        tr.type === "crossfade"
          ? Math.max(0, Math.min(1, localFromFade / tr.durationSec))
          : 1;
      videoLayers.push({
        track,
        clip: next,
        mediaTime,
        opacityMul: mul,
        transition: {
          type: tr.type,
          progress,
          direction: tr.direction,
          role: "in",
        },
      });
      seen.add(next.id);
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
