# Canonical TypeScript interfaces

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Source of truth for runtime types: `packages/core`. This doc mirrors the contracts; if they diverge, **code wins after updating this file in the same PR**.

```ts
/** Shared IDs */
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
  createdAt: string; // ISO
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

export type ClipFilterId =
  | "none" | "grayscale" | "sepia" | "blur" | "contrastBoost"
  | "brightness" | "saturate" | "hue" | "invert"
  | "vignette" | "glow" | "grain" | "sharpen";

export type Effect =
  | { type: "speed"; rate: number; enabled?: boolean; stackId?: string }
  | { type: "opacity"; value: number; enabled?: boolean; stackId?: string }
  | { type: "gain"; db: number; enabled?: boolean; stackId?: string }
  | {
      type: "filter";
      id: ClipFilterId;
      amount?: number;
      softness?: number;
      enabled?: boolean;
      stackId?: string;
    }
  | { type: "zoom"; keyframes: Array<{ t: number; scale: number; x: number; y: number }> };

export type ClipTransitionType = "fade" | "crossfade" | "wipe" | "slide" | "zoom";
export type ClipTransitionDirection = "left" | "right" | "up" | "down" | "in" | "out";

export interface ClipTransition {
  type: ClipTransitionType;
  durationSec: number;
  direction?: ClipTransitionDirection;
}

export type ClipMask = {
  kind: "rect" | "ellipse";
  x: number; y: number; w: number; h: number;
  feather: number;
  invert: boolean;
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
  transitionOut?: ClipTransition;
  mask?: ClipMask;
  /** Per-property keyframe tracks (local time). See keyframes.ts */
  animation?: KeyframeTrack[];
  label?: string;
}

/** Keyframe animation (source: packages/core/src/keyframes.ts) */
export type EasingId =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "easeOutQuart"
  | "easeInOutQuart";

export interface Keyframe {
  id: string;
  t: number;
  value: number;
  easingOut: EasingId;
}

export type AnimProperty =
  | "x" | "y" | "scaleX" | "scaleY" | "rotation" | "opacity"
  | "cropX" | "cropY" | "cropW" | "cropH" | "gain"
  | "width" | "height"
  | "brightness" | "contrast" | "saturation" | "masterVolume"
  | "maskX" | "maskY" | "maskW" | "maskH" | "maskFeather";

export interface KeyframeTrack {
  property: AnimProperty;
  keyframes: Keyframe[];
}

export interface Track {
  id: Id;
  type: TrackType;
  name: string;
  muted: boolean;
  locked: boolean;
  hidden: boolean;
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
```

## Mutation rules

- Pure functions in `packages/core` (e.g. `splitClip`, `rippleDelete`, `applySilenceCuts`) take `Project` → new `Project`.
- Worker applies mutators then persists; UI applies mutators optimistically then syncs.
- Never encode media inside mutators.

## API sketch (web → DB)

Auth: `Authorization: Bearer ${STUDIO_API_TOKEN}` (or Supabase session cookie). Query `?token=` is allowlisted only on media/export/library GET downloads — not on all APIs. Agent-facing docs: `/docs` (source: `apps/web/content/agents/`). MCP: `pnpm mcp` / `docs/ops/mcp.md`.

| Method | Path | Body / result |
| --- | --- | --- |
| GET | `/api/presets` | `{ presets: Pipeline[] }` — agent-only; UI Automate no lo consume |
| GET | `/api/projects` | list (≤50) |
| POST | `/api/projects` | `{ name? }` → `{ project }` |
| GET | `/api/projects/:id` | `Project` + assets + recent jobs |
| PATCH | `/api/projects/:id` | name / fps / size / timeline |
| DELETE | `/api/projects/:id` | delete |
| POST | `/api/projects/from-prompt` | `{ prompt, name? }` → draft project |
| GET | `/api/assets` | list (≤50) |
| POST | `/api/assets` | multipart `file` (+ optional `projectId`) → `Asset` (+ project) |
| GET | `/api/assets/:id/timeline-preview` | preview status |
| POST | `/api/assets/:id/timeline-preview` | generate poster / waveform inline |
| GET | `/api/assets/:id/timeline/:file` | waveform / filmstrip |
| GET | `/api/media/:assetId` | stream source file |
| GET | `/api/jobs` | list (≤30) + steps |
| POST | `/api/jobs` | `{ projectId, presetId?, steps?, type, … }` → `{ job }` |
| GET | `/api/jobs/:id` | `Job` + steps + result |
| POST | `/api/jobs/:id/cancel` | cancel |
| POST | `/api/jobs/:id/retry` | `{ mode, stepId? }` |
| POST | `/api/jobs/:id/resume` | `{ selectedHighlights }` after review |
| GET | `/api/exports/:jobId/:file` | allowlist artifact download |
