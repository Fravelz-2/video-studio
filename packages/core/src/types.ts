export type Id = string;

export type AssetKind = "video" | "audio" | "image";

export interface AssetProbe {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
}

export interface Asset {
  id: Id;
  kind: AssetKind;
  originalName: string;
  storagePath: string;
  mimeType: string;
  bytes: number;
  probe: AssetProbe;
  checksum?: string;
  createdAt: string;
}

export type TrackType = "video" | "audio" | "caption" | "overlay";

export interface Transform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  crop?: { x: number; y: number; w: number; h: number };
}

export type Effect =
  | { type: "speed"; rate: number; enabled?: boolean; stackId?: string }
  | { type: "opacity"; value: number; enabled?: boolean; stackId?: string }
  | { type: "gain"; db: number; enabled?: boolean; stackId?: string }
  | {
      type: "filter";
      id: ClipFilterId;
      /** Intensity / radius. Meaning depends on `id`. */
      amount?: number;
      /** Vignette falloff 0–1. */
      softness?: number;
      enabled?: boolean;
      stackId?: string;
    }
  | {
      type: "zoom";
      keyframes: Array<{ t: number; scale: number; x: number; y: number }>;
      enabled?: boolean;
      stackId?: string;
    };

export type ClipFilterId =
  | "none"
  | "grayscale"
  | "sepia"
  | "blur"
  | "contrastBoost"
  | "brightness"
  | "saturate"
  | "hue"
  | "invert"
  | "vignette"
  | "glow"
  | "grain"
  | "sharpen"
  | "duotone"
  | "hatch";

export type ClipTransitionType = "fade" | "crossfade" | "wipe" | "slide" | "zoom";

export type ClipTransitionDirection =
  | "left"
  | "right"
  | "up"
  | "down"
  | "in"
  | "out";

export interface ClipTransition {
  type: ClipTransitionType;
  durationSec: number;
  direction?: ClipTransitionDirection;
}

export type MaskPoint = { x: number; y: number; id?: string };

export type ClipMask = {
  kind: "rect" | "ellipse" | "roundRect" | "polygon";
  /** Normalized 0–1 relative to the clip dest rect (same space as crop). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0–1 feather. */
  feather: number;
  invert: boolean;
  /** roundRect only: 0–0.5 relative to min(w,h). */
  cornerRadius?: number;
  /** polygon only: closed path in normalized 0–1 space. */
  points?: MaskPoint[];
};

export const DEFAULT_CLIP_MASK: ClipMask = {
  kind: "rect",
  x: 0.1,
  y: 0.1,
  w: 0.8,
  h: 0.8,
  feather: 0,
  invert: false,
};

export interface Clip {
  id: Id;
  assetId: Id;
  start: number;
  duration: number;
  in: number;
  out: number;
  transform: Transform;
  effects: Effect[];
  /** Fade/crossfade/wipe/slide/zoom applied at the end of this clip. */
  transitionOut?: ClipTransition;
  /** Geometric alpha mask (one per clip). */
  mask?: ClipMask;
  /** Per-property keyframe tracks (local time 0…duration). */
  animation?: import("./keyframes").KeyframeTrack[];
  label?: string;
}

export interface Track {
  id: Id;
  type: TrackType;
  name: string;
  muted: boolean;
  locked: boolean;
  hidden: boolean;
  /** Solo this track in the mixer (others effectively muted when any solo is on). */
  solo?: boolean;
  clips: Clip[];
}

export interface Marker {
  id: Id;
  time: number;
  label: string;
  color: string;
  kind: "manual" | "highlight" | "scene";
}

export interface Project {
  id: Id;
  name: string;
  fps: number;
  width: number;
  height: number;
  tracks: Track[];
  assetIds: Id[];
  markers: Marker[];
  transcriptId?: Id;
  /** OpenVid-ported studio extras (canvas, zoom, look, mockup). */
  studio?: import("./studio-extras").StudioExtras;
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptWord {
  id: Id;
  start: number;
  end: number;
  text: string;
  confidence?: number;
}

export interface Transcript {
  id: Id;
  ownerId: Id;
  projectId: Id;
  language: string;
  words: TranscriptWord[];
  fullText: string;
}

export type JobStatus =
  | "queued"
  | "running"
  | "awaiting_review"
  | "completed"
  | "failed"
  | "cancelled";

export type JobType = "pipeline" | "export" | "probe" | "transcribe" | "preview";

export type PipelineStepKey =
  | "probe"
  | "silence-cut"
  | "transcribe"
  | "burn-captions"
  | "auto-zoom"
  | "fit-vertical"
  | "bed-music"
  | "thumbnail"
  | "copywriting"
  | "noise-reduce"
  | "highlight-detect"
  | "clip-batch"
  | "script"
  | "tts"
  | "visuals"
  | "assemble"
  | "export"
  | "timeline-preview";

export interface HighlightCandidate {
  start: number;
  end: number;
  score: number;
  reason: string;
}

export interface ScriptScene {
  id: string;
  narration: string;
  visualHint: string;
  durationSec: number;
}

export interface PipelineStepDef {
  key: PipelineStepKey;
  options?: Record<string, unknown>;
}

export interface Pipeline {
  id: string;
  name: string;
  steps: PipelineStepDef[];
}

export interface JobPayload {
  presetId?: string;
  steps: PipelineStepDef[];
  exportProfile?: string;
  prompt?: string;
  selectedHighlights?: HighlightCandidate[];
  /** Absolute-or-storage-relative working media path after pause. */
  workingPath?: string;
  /** Explicit asset for preview jobs. */
  assetId?: string;
}

export interface JobResult {
  artifacts: Array<{
    kind: "video" | "audio" | "srt" | "image" | "json";
    path: string;
    label: string;
  }>;
  stats?: Record<string, number | string>;
}

export interface Job {
  id: Id;
  projectId: Id;
  type: JobType;
  status: JobStatus;
  progress: number;
  payload: JobPayload;
  result?: JobResult;
  error?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface JobStep {
  id: Id;
  jobId: Id;
  key: PipelineStepKey;
  status: JobStatus;
  progress: number;
  log?: string;
  result?: Record<string, unknown>;
}

export const DEFAULT_TRANSFORM: Transform = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
};

export function emptyProbe(): AssetProbe {
  return {
    durationSec: null,
    width: null,
    height: null,
    fps: null,
    videoCodec: null,
    audioCodec: null,
  };
}
