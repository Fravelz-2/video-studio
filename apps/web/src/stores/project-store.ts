"use client";

import type {
  AnimProperty,
  AnimationPreset,
  Asset,
  CanvasElement,
  Clip,
  ClipFilterId,
  ClipMask,
  ClipTransition,
  EasingId,
  EditorLook,
  Marker,
  MockupState,
  Project,
  StudioExtras,
  TemplateBinding,
  TemplateVariableValues,
  Track,
  Transform,
} from "@video-studio/core";
import {
  applyClipAnimationPreset,
  addTrack as addTrackMutator,
  assetFitsTrack,
  collectSnapTargets,
  compositionDuration,
  createId,
  DEFAULT_CLIP_MASK,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TIMELINE_DURATION_SEC,
  MIN_TIMELINE_DURATION_SEC,
  deleteClipKeyframe,
  deleteStudioKeyframe,
  elementTimelineBounds,
  ensureTrack,
  findNonOverlappingPlacement,
  findTrack,
  frameSnap,
  getPropertyBaseValue,
  migrateProjectAnimation,
  moveClipKeyframe,
  moveClipGroup,
  moveClipResult,
  pxThresholdToSec,
  resolveCanvasElementAt,
  resolveClipVisualAt,
  resolveLookAt,
  rippleDeleteMany,
  setClipEffect,
  setClipKeyframeEasing,
  setTracksProperty,
  snapTime,
  splitClip,
  trackHasKeyframes,
  trackTypeForAssetKind,
  trimClip,
  upsertClipKeyframe,
  upsertKeyframeOnTrack,
  upsertStudioKeyframe,
  addCatalogEffect,
  toggleEffectEnabled,
  removeEffectFromStack,
  reorderEffectStack,
  updateEffectParams,
  slipClip,
  slideClip,
  rollEdit,
  insertSpacer,
  closeGapsOnTrack,
} from "@video-studio/core";
import { create } from "zustand";

export type EditorAsset = Pick<
  Asset,
  "id" | "kind" | "originalName" | "mimeType" | "bytes" | "probe"
> & { createdAt?: string };

/** Single-file preview shown when the player is in `media` mode. */
export type MediaPreviewSource = {
  id: string;
  label: string;
  mediaKind: "video" | "audio" | "image";
  src: string;
};

export type EditorModuleId =
  | "medios"
  | "ia"
  | "texto"
  | "filtros"
  | "elementos"
  | "audio"
  | "mockups"
  | "ajustes";

export type EditorToolId = "select" | "razor" | "multi";

export type ClipSelectMode = "replace" | "toggle" | "range" | "toEnd";

export type ColorEq = {
  brightness: number;
  contrast: number;
  saturation: number;
};

type TrackFlags = Partial<Pick<Track, "hidden" | "locked" | "muted" | "solo">>;

export type DropCaretState = {
  trackId: string;
  timeSec: number;
  valid: boolean;
} | null;

const SNAP_STORAGE_KEY = "vs.timeline.snap";

function ensureStudio(project: Project): StudioExtras {
  return {
    ...DEFAULT_STUDIO_EXTRAS,
    ...project.studio,
    look: {
      ...DEFAULT_STUDIO_EXTRAS.look,
      ...project.studio?.look,
      colorGrade: {
        ...DEFAULT_STUDIO_EXTRAS.look.colorGrade,
        ...project.studio?.look?.colorGrade,
      },
    },
    mockup: {
      ...DEFAULT_STUDIO_EXTRAS.mockup,
      ...project.studio?.mockup,
      pose: {
        ...DEFAULT_STUDIO_EXTRAS.mockup.pose,
        ...project.studio?.mockup?.pose,
      },
    },
    camera: { ...DEFAULT_STUDIO_EXTRAS.camera, ...project.studio?.camera },
    canvasElements: project.studio?.canvasElements ?? [],
    zoomFragments: project.studio?.zoomFragments ?? [],
    animation: project.studio?.animation,
  };
}

function withStudio(project: Project, studio: Partial<StudioExtras>): Project {
  const current = ensureStudio(project);
  return {
    ...project,
    studio: { ...current, ...studio },
    updatedAt: new Date().toISOString(),
  };
}

type EditorState = {
  project: Project | null;
  assets: EditorAsset[];
  selectedClipId: string | null;
  selectedClipIds: string[];
  playhead: number;
  playing: boolean;
  playbackRate: number;
  mediaDuration: number;
  /** What the central player shows: composition timeline vs a single media source. */
  playerSource: "timeline" | "media";
  /** Active source when `playerSource === "media"`. */
  mediaPreview: MediaPreviewSource | null;
  past: Project[];
  future: Project[];
  timelineZoom: number;
  timelineHeight: number;
  inspectorWidth: number;
  catalogWidth: number;
  activeModule: EditorModuleId;
  catalogOpen: boolean;
  inspectorOpen: boolean;
  /** Collapses the timeline panel to maximize preview (mobile-friendly). */
  timelineCollapsed: boolean;
  activeTool: EditorToolId;
  colorEq: ColorEq;
  saveStatus: "idle" | "dirty" | "saving" | "saved" | "error";
  presetId: string;
  shortcutsHelpOpen: boolean;
  projectsModalOpen: boolean;
  projectsModalDetailId: string | null;
  exportModalOpen: boolean;
  editorNotice: string | null;
  snapEnabled: boolean;
  dropCaret: DropCaretState;
  /** In/out work area on the timeline ruler (seconds). */
  workArea: { start: number; end: number } | null;
  saveRequestNonce: number;
  selectedAnimProperty: AnimProperty | null;
  graphEditorOpen: boolean;
  sourceTemplateId: string | null;
  variableValues: TemplateVariableValues;
  templateBindings: TemplateBinding[];
  draftTemplateBindings: TemplateBinding[];
  setProject: (p: Project) => void;
  load: (
    p: Project,
    assets?: EditorAsset[],
    meta?: {
      sourceTemplateId?: string | null;
      variableValues?: TemplateVariableValues;
      templateBindings?: TemplateBinding[];
    },
  ) => void;
  setAssets: (assets: EditorAsset[]) => void;
  selectClip: (
    id: string | null,
    opts?: { mode?: ClipSelectMode },
  ) => void;
  setSelectedClipIds: (ids: string[]) => void;
  selectClipsFromTimeToEnd: (fromStart: number) => void;
  isClipSelected: (id: string) => boolean;
  setPlayhead: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setPlaybackRate: (rate: number) => void;
  bumpPlaybackRate: (direction: 1 | -1) => void;
  seekRelative: (deltaSec: number) => void;
  seekToStart: () => void;
  seekToEnd: () => void;
  setMediaDuration: (sec: number) => void;
  /** Manual composition length floor (seconds). Content can still extend it. */
  setTimelineDurationSec: (sec: number) => void;
  setPlayerSource: (source: "timeline" | "media") => void;
  openMediaPreview: (source: MediaPreviewSource) => void;
  clearMediaPreview: () => void;
  setTimelineZoom: (z: number) => void;
  nudgeTimelineZoom: (delta: number) => void;
  setTimelineHeight: (h: number) => void;
  setInspectorWidth: (w: number) => void;
  setCatalogWidth: (w: number) => void;
  setActiveModule: (m: EditorModuleId) => void;
  openModule: (m: EditorModuleId) => void;
  applyProjectFormat: (opts: {
    w: number;
    h: number;
    aspect: string;
  }) => void;
  setCatalogOpen: (open: boolean) => void;
  toggleCatalog: () => void;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;
  setTimelineCollapsed: (collapsed: boolean) => void;
  toggleTimelineCollapsed: () => void;
  setActiveTool: (tool: EditorToolId) => void;
  setColorEq: (eq: ColorEq | ((prev: ColorEq) => ColorEq)) => void;
  setSaveStatus: (s: EditorState["saveStatus"]) => void;
  setPresetId: (id: string) => void;
  setShortcutsHelpOpen: (open: boolean) => void;
  toggleShortcutsHelp: () => void;
  openProjectsModal: (detailId?: string | null) => void;
  closeProjectsModal: () => void;
  setProjectsModalDetailId: (id: string | null) => void;
  openExportModal: () => void;
  closeExportModal: () => void;
  setEditorNotice: (msg: string | null) => void;
  setVariableValues: (values: TemplateVariableValues) => void;
  addDraftTemplateBinding: (binding: TemplateBinding) => void;
  clearDraftTemplateBindings: () => void;
  applyVariablesRemote: () => Promise<{ ok: boolean; error?: string }>;
  toggleSnap: () => void;
  setSnapEnabled: (on: boolean) => void;
  setDropCaret: (caret: DropCaretState) => void;
  setWorkArea: (area: { start: number; end: number } | null) => void;
  clearWorkArea: () => void;
  previewMoveClip: (
    clipId: string,
    target: { trackId: string; start: number },
  ) => boolean;
  requestSave: () => void;
  markDirty: () => void;
  splitAtTime: (
    time: number,
    opts?: {
      clipIds?: string[];
      elementId?: string;
      /** If cut time is outside the item, split at midpoint instead. */
      allowMidpoint?: boolean;
    },
  ) => void;
  clearSelection: () => void;
  deleteContextual: () => void;
  commit: (next: Project) => void;
  undo: () => void;
  redo: () => void;
  splitAtPlayhead: () => void;
  deleteSelectedRipple: () => void;
  updateSelectedClipTransform: (partial: Partial<Transform>) => void;
  updateSelectedClipOpacity: (value: number) => void;
  updateSelectedClipGain: (db: number) => void;
  updateSelectedClipSpeed: (rate: number) => void;
  updateSelectedClipFilter: (id: ClipFilterId) => void;
  updateSelectedClipTransitionOut: (
    next: ClipTransition | null,
  ) => void;
  updateSelectedClipMask: (next: Partial<ClipMask> | null) => void;
  addEffectFromCatalog: (catalogId: string) => void;
  toggleSelectedEffect: (stackId: string) => void;
  removeSelectedEffect: (stackId: string) => void;
  reorderSelectedEffects: (fromIndex: number, toIndex: number) => void;
  updateSelectedEffectParams: (
    stackId: string,
    params: Record<string, number>,
  ) => void;
  slipSelectedClip: (deltaSec: number) => void;
  slideSelectedClip: (deltaSec: number) => void;
  rollSelectedCut: (deltaSec: number) => void;
  insertSpacerAtPlayhead: (durationSec?: number) => void;
  closeGapsOnSelectedTrack: () => void;
  updateSelectedClipLabel: (label: string) => void;
  toggleLookKeyframeAtPlayhead: (property: AnimProperty) => void;
  toggleCanvasKeyframeAtPlayhead: (property: AnimProperty) => void;
  setTrackFlags: (trackId: string, flags: TrackFlags) => void;
  addTrack: (type: Track["type"]) => void;
  addMarkerAtPlayhead: () => void;
  removeMarkerAtPlayhead: () => boolean;
  toggleMarkerAtPlayhead: () => void;
  placeAssetOnTimeline: (
    asset: EditorAsset,
    opts?: { trackId?: string; start?: number },
  ) => void;
  moveClipTo: (clipId: string, target: { trackId: string; start: number }) => void;
  trimClipById: (
    clipId: string,
    next: { in?: number; out?: number; start?: number },
  ) => void;
  beginGesture: () => void;
  applyEphemeral: (next: Project) => void;
  endGesture: () => void;
  cancelGesture: () => void;
  addCanvasElement: (el: CanvasElement) => void;
  updateCanvasElement: (id: string, patch: Partial<CanvasElement>) => void;
  deleteCanvasElement: (id: string) => void;
  selectCanvasElement: (id: string | null) => void;
  setLook: (patch: Partial<EditorLook>) => void;
  setMockup: (patch: Partial<MockupState>) => void;
  setAudioMix: (
    patch: Partial<Pick<EditorLook, "muteOriginalAudio" | "masterVolume">>,
  ) => void;
  createMediaFolder: (name: string) => void;
  deleteMediaFolder: (folderId: string) => void;
  moveAssetToFolder: (assetId: string, folderId: string | null) => void;
  trimSelectedClip: (next: { in?: number; out?: number }) => void;
  setSelectedAnimProperty: (p: AnimProperty | null) => void;
  setGraphEditorOpen: (open: boolean) => void;
  toggleClipKeyframeAtPlayhead: (property: AnimProperty) => void;
  upsertClipKeyframeAtPlayhead: (
    property: AnimProperty,
    value: number,
  ) => void;
  moveSelectedClipKeyframe: (
    property: AnimProperty,
    keyframeId: string,
    nextLocalT: number,
  ) => void;
  deleteSelectedClipKeyframe: (
    property: AnimProperty,
    keyframeId: string,
  ) => void;
  setSelectedClipKeyframeEasing: (
    property: AnimProperty,
    keyframeId: string,
    easing: EasingId,
  ) => void;
  applyAnimationPreset: (preset: AnimationPreset) => void;
  gestureBaseline: Project | null;
};

function findClip(
  project: Project,
  clipId: string,
): { track: Track; clip: Clip } | null {
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

/** Manual/scene markers within ~1 frame of `time`. */
function findMarkerNearTime(
  project: Project,
  time: number,
  fps: number,
): Marker | null {
  const eps = 1 / Math.max(1, fps || 30);
  let best: Marker | null = null;
  let bestDist = Infinity;
  for (const m of project.markers) {
    if (m.label === "__color") continue;
    const d = Math.abs(m.time - time);
    if (d <= eps + 1e-9 && d < bestDist) {
      best = m;
      bestDist = d;
    }
  }
  return best;
}

/** Linked A/V partner for a clip, if any. */
function linkedAvPartnerId(
  project: Project,
  clipId: string,
): string | null {
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.id === clipId) continue;
      if (isLinkedAvPair(project, clipId, clip.id)) return clip.id;
    }
  }
  return null;
}

function isLinkedAvPair(
  project: Project,
  aId: string,
  bId: string,
): boolean {
  const selected = findClip(project, aId);
  const candidate = findClip(project, bId);
  if (!selected || !candidate) return false;
  const aType = selected.track.type;
  const bType = candidate.track.type;
  const isAvPair =
    (aType === "video" && bType === "audio") ||
    (aType === "audio" && bType === "video");
  if (!isAvPair) return false;
  if (selected.clip.assetId !== candidate.clip.assetId) return false;
  const a0 = selected.clip.start;
  const a1 = a0 + selected.clip.duration;
  const b0 = candidate.clip.start;
  const b1 = b0 + candidate.clip.duration;
  return a0 < b1 - 0.01 && b0 < a1 - 0.01;
}

function expandWithLinkedAv(project: Project, ids: string[]): string[] {
  const set = new Set(ids);
  for (const id of ids) {
    const partner = linkedAvPartnerId(project, id);
    if (partner) set.add(partner);
  }
  return [...set];
}

function rangeClipIdsOnTrack(
  project: Project,
  fromId: string,
  toId: string,
): string[] {
  const from = findClip(project, fromId);
  const to = findClip(project, toId);
  if (!from || !to || from.track.id !== to.track.id) return [toId];
  const sorted = [...from.track.clips].sort((a, b) => a.start - b.start);
  const i0 = sorted.findIndex((c) => c.id === fromId);
  const i1 = sorted.findIndex((c) => c.id === toId);
  if (i0 < 0 || i1 < 0) return [toId];
  const [a, b] = i0 < i1 ? [i0, i1] : [i1, i0];
  return sorted.slice(a, b + 1).map((c) => c.id);
}

/** All clips that start at or after `fromStart` (any track). */
function clipIdsFromTimeToEnd(project: Project, fromStart: number): string[] {
  const ids: string[] = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.start >= fromStart - 1e-6) ids.push(clip.id);
    }
  }
  return ids;
}

/** Select timeline clips and clear canvas/zoom selection. */
function clipSelectionPatch(
  project: Project,
  clipIds: string[],
): Partial<EditorState> {
  const unique = expandWithLinkedAv(project, clipIds);
  return {
    selectedClipIds: unique,
    selectedClipId: unique.length ? unique[unique.length - 1]! : null,
    project: withStudio(project, {
      selectedElementId: null,
      selectedZoomId: null,
    }),
  };
}

function mapClip(
  project: Project,
  clipId: string,
  map: (clip: Clip) => Clip,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === clipId ? map(c) : c)),
    })),
    updatedAt: new Date().toISOString(),
  };
}

/** Drop in-progress drag baseline without reverting project (for discrete edits). */
function clearGestureBaseline(
  get: () => EditorState,
  set: (partial: Partial<EditorState>) => void,
) {
  if (!get().gestureBaseline) return;
  set({ gestureBaseline: null, dropCaret: null });
}

function cutTimeForClip(clip: Clip, time: number, fps: number): number | null {
  const eps = 1 / Math.max(1, fps);
  const at = frameSnap(Math.max(0, time), fps);
  if (at > clip.start + eps && at < clip.start + clip.duration - eps) {
    return at;
  }
  // Playhead outside / on edge → split in half so "dividir en 2" always works.
  const mid = frameSnap(clip.start + clip.duration / 2, fps);
  if (mid > clip.start + eps && mid < clip.start + clip.duration - eps) {
    return mid;
  }
  return null;
}

function splitCanvasElementAt(
  project: Project,
  elementId: string,
  time: number,
  allowMidpoint: boolean,
): { project: Project; didSplit: boolean; keepId: string | null } {
  const studio = ensureStudio(project);
  const el = studio.canvasElements.find((e) => e.id === elementId);
  if (!el) return { project, didSplit: false, keepId: null };
  const compDur = compositionDuration(project);
  const { start, duration } = elementTimelineBounds(el, compDur);
  const eps = 1 / Math.max(1, project.fps);
  let at = frameSnap(Math.max(0, time), project.fps);
  if (!(at > start + eps && at < start + duration - eps)) {
    if (!allowMidpoint) return { project, didSplit: false, keepId: el.id };
    at = frameSnap(start + duration / 2, project.fps);
  }
  if (!(at > start + eps && at < start + duration - eps)) {
    return { project, didSplit: false, keepId: el.id };
  }
  const local = at - start;
  const left: CanvasElement = {
    ...el,
    start,
    duration: local,
  };
  const right: CanvasElement = {
    ...el,
    id: createId(),
    start: at,
    duration: duration - local,
  };
  return {
    project: withStudio(project, {
      canvasElements: studio.canvasElements.flatMap((e) =>
        e.id === elementId ? [left, right] : [e],
      ),
      selectedElementId: left.id,
      selectedZoomId: null,
    }),
    didSplit: true,
    keepId: left.id,
  };
}

export const useProjectStore = create<EditorState>((set, get) => ({
  project: null,
  assets: [],
  selectedClipId: null,
  selectedClipIds: [],
  playhead: 0,
  playing: false,
  playbackRate: 1,
  mediaDuration: DEFAULT_TIMELINE_DURATION_SEC,
  playerSource: "timeline",
  mediaPreview: null,
  past: [],
  future: [],
  timelineZoom: 40,
  timelineHeight: 360,
  inspectorWidth: 300,
  catalogWidth: 340,
  activeModule: "medios",
  catalogOpen: true,
  inspectorOpen: true,
  timelineCollapsed: false,
  activeTool: "select",
  colorEq: { brightness: 0, contrast: 1, saturation: 1 },
  saveStatus: "idle",
  presetId: "talking-head-short",
  shortcutsHelpOpen: false,
  projectsModalOpen: false,
  projectsModalDetailId: null,
  exportModalOpen: false,
  editorNotice: null,
  snapEnabled: true,
  dropCaret: null,
  workArea: null,
  saveRequestNonce: 0,
  gestureBaseline: null,
  selectedAnimProperty: null,
  graphEditorOpen: false,
  sourceTemplateId: null,
  variableValues: {},
  templateBindings: [],
  draftTemplateBindings: [],
  setProject: (p) => set({ project: p, saveStatus: "dirty" }),
  load: (p, assets = [], meta) => {
    const migrated = migrateProjectAnimation({
      ...p,
      studio: ensureStudio(p),
    });
    const studio = ensureStudio(migrated);
    const grade = studio.look.colorGrade ?? {
      brightness: 0,
      contrast: 1,
      saturation: 1,
    };
    set({
      project: migrated,
      assets,
      past: [],
      future: [],
      selectedClipId: null,
      selectedClipIds: [],
      playhead: 0,
      playing: false,
      playbackRate: 1,
      playerSource: "timeline",
      mediaPreview: null,
      saveStatus: "idle",
      activeTool: "select",
      shortcutsHelpOpen: false,
      gestureBaseline: null,
      exportModalOpen: false,
      editorNotice: null,
      workArea: null,
      colorEq: grade,
      mediaDuration: compositionDuration(migrated),
      selectedAnimProperty: null,
      graphEditorOpen: false,
      sourceTemplateId: meta?.sourceTemplateId ?? null,
      variableValues: meta?.variableValues ?? {},
      templateBindings: meta?.templateBindings ?? [],
      draftTemplateBindings: [],
    });
  },
  setAssets: (assets) => set({ assets }),
  selectClip: (id, opts) => {
    const mode = opts?.mode ?? "replace";
    const { project, selectedClipIds, selectedClipId } = get();
    if (!id) {
      if (!project) {
        set({ selectedClipId: null, selectedClipIds: [] });
        return;
      }
      set(clipSelectionPatch(project, []));
      return;
    }
    if (!project) {
      set({ selectedClipId: id, selectedClipIds: [id] });
      return;
    }
    if (mode === "toggle") {
      const next = new Set(selectedClipIds);
      if (next.has(id)) {
        next.delete(id);
        const partner = linkedAvPartnerId(project, id);
        if (partner) next.delete(partner);
      } else {
        next.add(id);
      }
      set(clipSelectionPatch(project, [...next]));
      return;
    }
    if (mode === "range") {
      const anchor = selectedClipId ?? selectedClipIds[0];
      if (!anchor) {
        set(clipSelectionPatch(project, [id]));
        return;
      }
      set(
        clipSelectionPatch(project, rangeClipIdsOnTrack(project, anchor, id)),
      );
      return;
    }
    if (mode === "toEnd") {
      const found = findClip(project, id);
      if (!found) {
        set(clipSelectionPatch(project, [id]));
        return;
      }
      set(
        clipSelectionPatch(
          project,
          clipIdsFromTimeToEnd(project, found.clip.start),
        ),
      );
      return;
    }
    set(clipSelectionPatch(project, [id]));
  },
  /** Select every timeline clip from `fromStart` to the end (all tracks). */
  selectClipsFromTimeToEnd: (fromStart: number) => {
    const { project } = get();
    if (!project) return;
    set(
      clipSelectionPatch(project, clipIdsFromTimeToEnd(project, fromStart)),
    );
  },
  setSelectedClipIds: (ids) => {
    const { project } = get();
    if (!project) {
      set({
        selectedClipIds: ids,
        selectedClipId: ids.length ? ids[ids.length - 1]! : null,
      });
      return;
    }
    set(clipSelectionPatch(project, ids));
  },
  isClipSelected: (id) => get().selectedClipIds.includes(id),
  setPlayhead: (t) => set({ playhead: Math.max(0, t) }),
  setPlaying: (playing) => set({ playing }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setPlaybackRate: (rate) =>
    set({ playbackRate: Math.min(2, Math.max(0.25, rate)) }),
  bumpPlaybackRate: (direction) => {
    const steps = [0.5, 1, 1.5, 2];
    const { playbackRate, playing } = get();
    if (direction === 1) {
      const next = steps.find((s) => s > playbackRate + 0.01) ?? 2;
      set({ playbackRate: next, playing: true });
      return;
    }
    const idx = [...steps].reverse().findIndex((s) => s < playbackRate - 0.01);
    if (idx === -1) {
      const { playhead } = get();
      set({ playhead: Math.max(0, playhead - 1), playing: false, playbackRate: 1 });
      return;
    }
    const next = [...steps].reverse()[idx] ?? 1;
    set({ playbackRate: next, playing: playing || next > 0 });
  },
  seekRelative: (deltaSec) => {
    const { playhead, project } = get();
    const dur = compositionDuration(project);
    set({
      playhead: Math.min(dur, Math.max(0, playhead + deltaSec)),
    });
  },
  seekToStart: () => set({ playhead: 0, playing: false }),
  seekToEnd: () => {
    const { project } = get();
    set({ playhead: Math.max(0, compositionDuration(project)), playing: false });
  },
  setMediaDuration: (sec) =>
    set({
      mediaDuration:
        Number.isFinite(sec) && sec > 0 ? sec : DEFAULT_TIMELINE_DURATION_SEC,
    }),
  setTimelineDurationSec: (sec) => {
    const { project, commit, playhead } = get();
    if (!project) return;
    const nextSec = Number.isFinite(sec)
      ? Math.max(MIN_TIMELINE_DURATION_SEC, sec)
      : DEFAULT_TIMELINE_DURATION_SEC;
    const next = withStudio(project, { timelineDurationSec: nextSec });
    commit(next);
    const dur = compositionDuration(next);
    if (playhead > dur) set({ playhead: dur });
  },
  setPlayerSource: (source) => {
    set({ playerSource: source, playing: false });
  },
  openMediaPreview: (source) =>
    set({
      mediaPreview: source,
      playerSource: "media",
      playing: false,
    }),
  clearMediaPreview: () =>
    set({
      mediaPreview: null,
      playerSource: "timeline",
      playing: false,
    }),
  setTimelineZoom: (z) => set({ timelineZoom: Math.min(200, Math.max(8, z)) }),
  nudgeTimelineZoom: (delta) => {
    const { timelineZoom } = get();
    set({ timelineZoom: Math.min(200, Math.max(8, timelineZoom + delta)) });
  },
  setTimelineHeight: (h) =>
    set({ timelineHeight: Math.min(640, Math.max(180, Math.round(h))) }),
  setInspectorWidth: (w) =>
    set({ inspectorWidth: Math.min(480, Math.max(240, Math.round(w))) }),
  setCatalogWidth: (w) =>
    set({ catalogWidth: Math.min(520, Math.max(260, Math.round(w))) }),
  setActiveModule: (m) =>
    set((s) => {
      if (s.activeModule === m && s.catalogOpen) {
        return { catalogOpen: false };
      }
      return { activeModule: m, catalogOpen: true };
    }),
  openModule: (m) => set({ activeModule: m, catalogOpen: true }),
  applyProjectFormat: ({ w, h, aspect }) => {
    const { project, commit, requestSave } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit({
      ...project,
      width: w,
      height: h,
      studio: {
        ...studio,
        look: { ...studio.look, aspectRatio: aspect },
      },
    });
    requestSave();
  },
  setCatalogOpen: (open) => set({ catalogOpen: open }),
  toggleCatalog: () => set((s) => ({ catalogOpen: !s.catalogOpen })),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  setTimelineCollapsed: (collapsed) => set({ timelineCollapsed: collapsed }),
  toggleTimelineCollapsed: () =>
    set((s) => ({ timelineCollapsed: !s.timelineCollapsed })),
  setActiveTool: (tool) => set({ activeTool: tool }),
  setColorEq: (eq) => {
    const { project, gestureBaseline, commit, applyEphemeral, playhead } =
      get();
    const colorEq =
      typeof eq === "function" ? eq(get().colorEq) : eq;
    if (!project) {
      set({ colorEq });
      return;
    }
    const studio = ensureStudio(project);
    const prev = get().colorEq;
    let nextProject = withStudio(project, {
      look: { ...studio.look, colorGrade: colorEq },
    });
    for (const prop of ["brightness", "contrast", "saturation"] as const) {
      if (prev[prop] === colorEq[prop]) continue;
      if (trackHasKeyframes(studio.animation, prop)) {
        nextProject = upsertStudioKeyframe(
          nextProject,
          prop,
          playhead,
          colorEq[prop],
        );
      }
    }
    set({ colorEq });
    if (gestureBaseline) applyEphemeral(nextProject);
    else commit(nextProject);
  },
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  setPresetId: (presetId) => set({ presetId }),
  setShortcutsHelpOpen: (open) => set({ shortcutsHelpOpen: open }),
  toggleShortcutsHelp: () =>
    set((s) => ({ shortcutsHelpOpen: !s.shortcutsHelpOpen })),
  openProjectsModal: (detailId = null) =>
    set({
      projectsModalOpen: true,
      projectsModalDetailId: detailId ?? null,
    }),
  closeProjectsModal: () =>
    set({ projectsModalOpen: false, projectsModalDetailId: null }),
  setProjectsModalDetailId: (id) => set({ projectsModalDetailId: id }),
  openExportModal: () => set({ exportModalOpen: true }),
  closeExportModal: () => set({ exportModalOpen: false }),
  setEditorNotice: (msg) => set({ editorNotice: msg }),
  setVariableValues: (values) => set({ variableValues: values }),
  addDraftTemplateBinding: (binding) =>
    set((s) => {
      const key = `${binding.variableKey}:${JSON.stringify(binding.target)}`;
      if (
        s.draftTemplateBindings.some(
          (b) => `${b.variableKey}:${JSON.stringify(b.target)}` === key,
        )
      ) {
        return s;
      }
      return {
        draftTemplateBindings: [...s.draftTemplateBindings, binding],
      };
    }),
  clearDraftTemplateBindings: () => set({ draftTemplateBindings: [] }),
  applyVariablesRemote: async () => {
    const { project, variableValues, sourceTemplateId } = get();
    if (!project || !sourceTemplateId) {
      return { ok: false, error: "Sin plantilla de origen" };
    }
    try {
      const { apiFetch } = await import("@/lib/api-fetch");
      const res = await apiFetch(
        `/api/projects/${project.id}/apply-variables`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ values: variableValues }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        return { ok: false, error: body?.error ?? `HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        project: Project & {
          sourceTemplateId?: string | null;
          variableValues?: TemplateVariableValues;
        };
      };
      set({
        project: {
          ...data.project,
          studio: ensureStudio(data.project),
        },
        variableValues: data.project.variableValues ?? variableValues,
        saveStatus: "dirty",
      });
      return { ok: true };
    } catch {
      return { ok: false, error: "No se pudieron aplicar las variables" };
    }
  },
  setDropCaret: (caret) => set({ dropCaret: caret }),
  setWorkArea: (area) => {
    if (!area) {
      set({ workArea: null });
      return;
    }
    const start = Math.max(0, Math.min(area.start, area.end));
    const end = Math.max(start + 0.05, Math.max(area.start, area.end));
    set({ workArea: { start, end } });
  },
  clearWorkArea: () => set({ workArea: null }),
  setSnapEnabled: (on) => {
    set({ snapEnabled: on });
    try {
      window.localStorage.setItem(SNAP_STORAGE_KEY, on ? "1" : "0");
    } catch {
      /* ignore */
    }
  },
  toggleSnap: () => {
    const next = !get().snapEnabled;
    get().setSnapEnabled(next);
  },
  previewMoveClip: (clipId, target) => {
    const {
      project,
      snapEnabled,
      timelineZoom,
      playhead,
      selectedClipIds,
      applyEphemeral,
      beginGesture,
    } = get();
    if (!project) return false;
    if (!get().gestureBaseline) beginGesture();
    const groupIds =
      selectedClipIds.includes(clipId) && selectedClipIds.length > 1
        ? selectedClipIds
        : [clipId];
    const threshold = pxThresholdToSec(timelineZoom, 8);
    let start = frameSnap(Math.max(0, target.start), project.fps);
    if (snapEnabled) {
      const targets = collectSnapTargets(project, {
        playhead,
        excludeClipId: clipId,
        excludeClipIds: groupIds,
        trackId: target.trackId,
      });
      const snappedStart = snapTime(start, targets, threshold);
      start = snappedStart.time;
      // Only snap by end-edge when start did not already stick (keeps t=0 reachable).
      if (!snappedStart.snapped) {
        const found = findClip(project, clipId);
        if (found) {
          const end = start + found.clip.duration;
          const snappedEnd = snapTime(end, targets, threshold);
          if (snappedEnd.snapped) {
            start = Math.max(0, snappedEnd.time - found.clip.duration);
          }
        }
      }
    }
    const mode = snapEnabled ? "snap-edge" : "strict";
    const result =
      groupIds.length > 1
        ? moveClipGroup(project, clipId, groupIds, {
            trackId: target.trackId,
            start,
          })
        : moveClipResult(
            project,
            clipId,
            { trackId: target.trackId, start },
            { mode, edgeSnapThresholdSec: threshold },
          );
    if (!result.ok) {
      set({
        dropCaret: {
          trackId: target.trackId,
          timeSec: start,
          valid: false,
        },
      });
      return false;
    }
    applyEphemeral(result.project);
    set({
      dropCaret: { trackId: target.trackId, timeSec: start, valid: true },
      ...clipSelectionPatch(result.project, groupIds),
    });
    return true;
  },
  markDirty: () =>
    set((s) =>
      s.saveStatus === "saving" ? s : { saveStatus: "dirty" as const },
    ),
  requestSave: () =>
    set((s) => ({ saveRequestNonce: s.saveRequestNonce + 1 })),
  clearSelection: () => {
    const { project, gestureBaseline } = get();
    if (gestureBaseline) {
      get().cancelGesture();
      set({ dropCaret: null });
      return;
    }
    if (!project) {
      set({ selectedClipId: null, selectedClipIds: [], dropCaret: null });
      return;
    }
    set({
      selectedClipId: null,
      selectedClipIds: [],
      dropCaret: null,
      project: withStudio(project, {
        selectedElementId: null,
        selectedZoomId: null,
      }),
    });
  },
  deleteContextual: () => {
    const { project, selectedClipIds, selectedClipId } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    if (studio.selectedElementId) {
      get().deleteCanvasElement(studio.selectedElementId);
      return;
    }
    if (selectedClipIds.length > 0 || selectedClipId) {
      get().deleteSelectedRipple();
    }
  },
  commit: (next) => {
    const { project, past, gestureBaseline } = get();
    if (gestureBaseline) {
      // Discrete edit during a gesture: keep the edit and close the gesture.
      // Undo restores the pre-gesture snapshot (not an ephemeral mid-drag frame).
      set({
        project: next,
        gestureBaseline: null,
        dropCaret: null,
        past: [...past, gestureBaseline].slice(-100),
        future: [],
        saveStatus: "dirty",
        mediaDuration: compositionDuration(next),
      });
      return;
    }
    if (!project) {
      set({ project: next, saveStatus: "dirty" });
      return;
    }
    set({
      project: next,
      past: [...past, project].slice(-100),
      future: [],
      saveStatus: "dirty",
      mediaDuration: compositionDuration(next),
    });
  },
  beginGesture: () => {
    const { project, gestureBaseline } = get();
    if (!project || gestureBaseline) return;
    set({ gestureBaseline: project });
  },
  applyEphemeral: (next) => {
    set({ project: next });
  },
  endGesture: () => {
    const { gestureBaseline, project, past } = get();
    if (!gestureBaseline || !project) {
      set({ gestureBaseline: null, dropCaret: null });
      return;
    }
    set({
      gestureBaseline: null,
      dropCaret: null,
      past: [...past, gestureBaseline].slice(-100),
      future: [],
      saveStatus: "dirty",
      mediaDuration: compositionDuration(project),
    });
  },
  cancelGesture: () => {
    const { gestureBaseline } = get();
    if (!gestureBaseline) {
      set({ dropCaret: null });
      return;
    }
    set({
      project: gestureBaseline,
      gestureBaseline: null,
      dropCaret: null,
    });
  },
  undo: () => {
    if (get().gestureBaseline) {
      get().cancelGesture();
      return;
    }
    const { past, project, future } = get();
    if (!past.length || !project) return;
    const prev = past[past.length - 1]!;
    set({
      project: prev,
      past: past.slice(0, -1),
      future: [project, ...future],
      saveStatus: "dirty",
      mediaDuration: compositionDuration(prev),
    });
  },
  redo: () => {
    const { future, project, past } = get();
    if (!future.length || !project) return;
    const next = future[0]!;
    set({
      project: next,
      future: future.slice(1),
      past: [...past, project],
      saveStatus: "dirty",
      mediaDuration: compositionDuration(next),
    });
  },
  splitAtPlayhead: () => {
    const { playhead } = get();
    get().splitAtTime(playhead, { allowMidpoint: true });
  },
  splitAtTime: (time, opts) => {
    clearGestureBaseline(get, set);
    const { project, selectedClipIds, selectedClipId, commit } = get();
    if (!project) return;

    const studio = ensureStudio(project);
    const allowMidpoint = opts?.allowMidpoint === true;
    const explicitIds = opts?.clipIds;

    let clipIds: string[] = explicitIds
      ? expandWithLinkedAv(project, explicitIds)
      : selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? expandWithLinkedAv(project, [selectedClipId])
          : [];

    // No clip selection → cut every clip under this time.
    if (!clipIds.length && !studio.selectedElementId) {
      const under: string[] = [];
      for (const track of project.tracks) {
        if (track.locked) continue;
        for (const clip of track.clips) {
          if (
            time > clip.start + 1e-3 &&
            time < clip.start + clip.duration - 1e-3
          ) {
            under.push(clip.id);
          }
        }
      }
      clipIds = under;
    }

    let next = project;
    let splitCount = 0;
    const keepClips: string[] = [];

    for (const id of clipIds) {
      const found = findClip(next, id);
      if (!found || found.track.locked) continue;
      const cutAt = allowMidpoint
        ? cutTimeForClip(found.clip, time, next.fps)
        : (() => {
            const eps = 1 / Math.max(1, next.fps);
            const at = frameSnap(Math.max(0, time), next.fps);
            return at > found.clip.start + eps &&
              at < found.clip.start + found.clip.duration - eps
              ? at
              : null;
          })();
      if (cutAt == null) {
        keepClips.push(id);
        continue;
      }
      next = splitClip(next, found.track.id, id, cutAt);
      splitCount += 1;
      keepClips.push(id);
    }

    // Canvas text / image / svg on the elements lane.
    const elementId =
      opts?.elementId ??
      (explicitIds?.length ? null : studio.selectedElementId);
    let keepElement: string | null = studio.selectedElementId;
    if (elementId) {
      const result = splitCanvasElementAt(
        next,
        elementId,
        time,
        allowMidpoint || !explicitIds,
      );
      next = result.project;
      if (result.didSplit) splitCount += 1;
      keepElement = result.keepId;
    } else if (
      !clipIds.length &&
      !studio.selectedElementId &&
      splitCount === 0
    ) {
      // Fallback: any canvas element under the cut time.
      const compDur = compositionDuration(next);
      for (const el of ensureStudio(next).canvasElements) {
        const { start, duration } = elementTimelineBounds(el, compDur);
        if (time > start + 1e-3 && time < start + duration - 1e-3) {
          const result = splitCanvasElementAt(next, el.id, time, false);
          next = result.project;
          if (result.didSplit) {
            splitCount += 1;
            keepElement = result.keepId;
          }
        }
      }
    }

    if (splitCount === 0) {
      const msg = clipIds.length || studio.selectedElementId
        ? "No se pudo dividir — el corte cayó en un borde"
        : "Selecciona un clip/texto o coloca el playhead encima para dividir";
      set({ editorNotice: msg });
      window.setTimeout(() => {
        if (useProjectStore.getState().editorNotice === msg) {
          useProjectStore.getState().setEditorNotice(null);
        }
      }, 2800);
      return;
    }

    commit(next);
    if (keepClips.length) {
      set(clipSelectionPatch(next, keepClips));
    } else if (keepElement) {
      set({
        selectedClipId: null,
        selectedClipIds: [],
        project: withStudio(next, {
          selectedElementId: keepElement,
          selectedZoomId: null,
        }),
      });
    }
  },
  deleteSelectedRipple: () => {
    clearGestureBaseline(get, set);
    const { project, selectedClipIds, selectedClipId, commit } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    commit(rippleDeleteMany(project, ids));
    set({ selectedClipId: null, selectedClipIds: [] });
  },
  updateSelectedClipTransform: (partial) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      playhead,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;

    let next = project;
    for (const clipId of ids) {
      const found = findClip(next, clipId);
      if (!found) continue;
      const localT = Math.min(
        Math.max(0, playhead - found.clip.start),
        found.clip.duration,
      );

      next = mapClip(next, clipId, (clip) => {
        const crop = partial.crop
          ? {
              ...(clip.transform.crop ?? { x: 0, y: 0, w: 1, h: 1 }),
              ...partial.crop,
            }
          : clip.transform.crop;
        return {
          ...clip,
          transform: { ...clip.transform, ...partial, crop },
        };
      });

      const animProps: Array<{ prop: AnimProperty; value: number }> = [];
      if (partial.x != null) animProps.push({ prop: "x", value: partial.x });
      if (partial.y != null) animProps.push({ prop: "y", value: partial.y });
      if (partial.scaleX != null)
        animProps.push({ prop: "scaleX", value: partial.scaleX });
      if (partial.scaleY != null)
        animProps.push({ prop: "scaleY", value: partial.scaleY });
      if (partial.rotation != null)
        animProps.push({ prop: "rotation", value: partial.rotation });
      if (partial.crop) {
        const baseCrop = found.clip.transform.crop ?? {
          x: 0,
          y: 0,
          w: 1,
          h: 1,
        };
        animProps.push({
          prop: "cropX",
          value: partial.crop.x ?? baseCrop.x,
        });
        animProps.push({
          prop: "cropY",
          value: partial.crop.y ?? baseCrop.y,
        });
        animProps.push({
          prop: "cropW",
          value: partial.crop.w ?? baseCrop.w,
        });
        animProps.push({
          prop: "cropH",
          value: partial.crop.h ?? baseCrop.h,
        });
      }

      for (const { prop, value } of animProps) {
        if (trackHasKeyframes(found.clip.animation, prop)) {
          next = upsertClipKeyframe(next, clipId, prop, localT, value);
        }
      }
    }

    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipOpacity: (value) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      playhead,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    const clamped = Math.min(1, Math.max(0, value));

    let next = project;
    for (const clipId of ids) {
      const found = findClip(next, clipId);
      if (!found) continue;
      const localT = Math.min(
        Math.max(0, playhead - found.clip.start),
        found.clip.duration,
      );
      if (trackHasKeyframes(found.clip.animation, "opacity")) {
        next = upsertClipKeyframe(next, clipId, "opacity", localT, clamped);
      } else {
        next = mapClip(next, clipId, (clip) => {
          const without = clip.effects.filter((e) => e.type !== "opacity");
          return {
            ...clip,
            effects: [
              ...without,
              { type: "opacity" as const, value: clamped },
            ],
          };
        });
      }
    }
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipGain: (db) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      playhead,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    const clampedDb = Math.min(12, Math.max(-24, db));
    const linear = Math.pow(10, clampedDb / 20);

    let next = project;
    for (const clipId of ids) {
      const found = findClip(next, clipId);
      if (!found) continue;
      const localT = Math.min(
        Math.max(0, playhead - found.clip.start),
        found.clip.duration,
      );
      if (trackHasKeyframes(found.clip.animation, "gain")) {
        next = upsertClipKeyframe(next, clipId, "gain", localT, linear);
      } else {
        next = mapClip(next, clipId, (clip) => {
          const without = clip.effects.filter((e) => e.type !== "gain");
          return {
            ...clip,
            effects: [
              ...without,
              { type: "gain" as const, db: clampedDb },
            ],
          };
        });
      }
    }
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipSpeed: (rate) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    const clamped = Math.min(4, Math.max(0.25, rate));
    let next = project;
    for (const clipId of ids) {
      next = mapClip(next, clipId, (clip) => ({
        ...clip,
        effects: setClipEffect(clip.effects, "speed", {
          type: "speed",
          rate: clamped,
        }),
      }));
    }
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipFilter: (id) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    let next = project;
    for (const clipId of ids) {
      next = mapClip(next, clipId, (clip) => ({
        ...clip,
        effects:
          id === "none"
            ? setClipEffect(clip.effects, "filter", null)
            : setClipEffect(clip.effects, "filter", { type: "filter", id }),
      }));
    }
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipTransitionOut: (transition) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    let next = project;
    for (const clipId of ids) {
      next = mapClip(next, clipId, (clip) => {
        if (!transition) {
          const { transitionOut: _, ...rest } = clip;
          void _;
          return rest as Clip;
        }
        const durationSec = Math.min(
          Math.max(0.05, transition.durationSec),
          Math.max(0.05, clip.duration / 2),
        );
        return {
          ...clip,
          transitionOut: {
            type: transition.type,
            durationSec,
            direction: transition.direction,
          },
        };
      });
    }
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipMask: (next) => {
    const {
      project,
      selectedClipIds,
      selectedClipId,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    let updated = project;
    for (const clipId of ids) {
      updated = mapClip(updated, clipId, (clip) => {
        if (!next) {
          const { mask: _drop, ...rest } = clip;
          void _drop;
          return rest as Clip;
        }
        const base = clip.mask ?? { ...DEFAULT_CLIP_MASK };
        return {
          ...clip,
          mask: {
            ...base,
            ...next,
            x: Math.min(1, Math.max(0, next.x ?? base.x)),
            y: Math.min(1, Math.max(0, next.y ?? base.y)),
            w: Math.min(1, Math.max(0.02, next.w ?? base.w)),
            h: Math.min(1, Math.max(0.02, next.h ?? base.h)),
            feather: Math.min(1, Math.max(0, next.feather ?? base.feather)),
          },
        };
      });
    }
    if (gestureBaseline) applyEphemeral(updated);
    else commit(updated);
  },
  addEffectFromCatalog: (catalogId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: addCatalogEffect(clip.effects, catalogId),
      })),
    );
  },
  toggleSelectedEffect: (stackId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: toggleEffectEnabled(clip.effects, stackId),
      })),
    );
  },
  removeSelectedEffect: (stackId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: removeEffectFromStack(clip.effects, stackId),
      })),
    );
  },
  updateSelectedEffectParams: (stackId, params) => {
    const { project, selectedClipId, commit, applyEphemeral, gestureBaseline } =
      get();
    if (!project || !selectedClipId) return;
    const next = mapClip(project, selectedClipId, (clip) => ({
      ...clip,
      effects: updateEffectParams(clip.effects, stackId, params),
    }));
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  reorderSelectedEffects: (fromIndex, toIndex) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: reorderEffectStack(clip.effects, fromIndex, toIndex),
      })),
    );
  },
  slipSelectedClip: (deltaSec) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(slipClip(project, selectedClipId, deltaSec));
  },
  slideSelectedClip: (deltaSec) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(slideClip(project, selectedClipId, deltaSec));
  },
  rollSelectedCut: (deltaSec) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    const sorted = [...found.track.clips].sort((a, b) => a.start - b.start);
    const idx = sorted.findIndex((c) => c.id === selectedClipId);
    if (idx < 0) return;
    const left = sorted[idx];
    const right = sorted[idx + 1];
    if (!right) return;
    const leftEnd = left.start + left.duration;
    if (Math.abs(leftEnd - right.start) > 0.12) return;
    commit(rollEdit(project, left.id, right.id, deltaSec));
  },
  insertSpacerAtPlayhead: (durationSec = 1) => {
    const { project, selectedClipId, playhead, commit } = get();
    if (!project) return;
    const found = selectedClipId ? findClip(project, selectedClipId) : null;
    const trackId = found?.track.id ?? project.tracks.find((t) => !t.locked)?.id;
    if (!trackId) return;
    commit(insertSpacer(project, trackId, playhead, durationSec));
  },
  closeGapsOnSelectedTrack: () => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    commit(closeGapsOnTrack(project, found.track.id));
  },
  updateSelectedClipLabel: (label) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        label: label.trim() || undefined,
      })),
    );
  },
  trimClipById: (clipId, next) => {
    const { project, commit, applyEphemeral, gestureBaseline } = get();
    if (!project) return;
    const found = findClip(project, clipId);
    if (!found) return;
    const updated = trimClip(project, found.track.id, clipId, next);
    if (gestureBaseline) applyEphemeral(updated);
    else commit(updated);
  },
  setTrackFlags: (trackId, flags) => {
    const { project, commit } = get();
    if (!project) return;
    commit({
      ...project,
      tracks: project.tracks.map((t) =>
        t.id === trackId ? { ...t, ...flags } : t,
      ),
      updatedAt: new Date().toISOString(),
    });
  },
  addTrack: (type) => {
    const { project, commit } = get();
    if (!project) return;
    // Insert video/overlay above audio, audio at end.
    let insertIndex = project.tracks.length;
    if (type === "video" || type === "overlay") {
      const firstAudio = project.tracks.findIndex((t) => t.type === "audio");
      insertIndex = firstAudio === -1 ? project.tracks.length : firstAudio;
    }
    commit(addTrackMutator(project, type, { insertIndex }));
  },
  addMarkerAtPlayhead: () => {
    const { project, playhead, commit } = get();
    if (!project) return;
    const existing = findMarkerNearTime(project, playhead, project.fps);
    if (existing) return;
    commit({
      ...project,
      markers: [
        ...project.markers,
        {
          id: createId(),
          time: frameSnap(playhead, project.fps),
          label: `Marcador ${project.markers.filter((m) => m.label !== "__color").length + 1}`,
          color: "#a855f7",
          kind: "manual" as const,
        },
      ],
      updatedAt: new Date().toISOString(),
    });
  },
  removeMarkerAtPlayhead: () => {
    const { project, playhead, commit } = get();
    if (!project) return false;
    const existing = findMarkerNearTime(project, playhead, project.fps);
    if (!existing) return false;
    commit({
      ...project,
      markers: project.markers.filter((m) => m.id !== existing.id),
      updatedAt: new Date().toISOString(),
    });
    return true;
  },
  toggleMarkerAtPlayhead: () => {
    if (get().removeMarkerAtPlayhead()) return;
    get().addMarkerAtPlayhead();
  },
  placeAssetOnTimeline: (asset, opts) => {
    const { project, playhead, commit, snapEnabled, timelineZoom } = get();
    if (!project) return;
    const duration = Math.max(1, asset.probe?.durationSec ?? 5);
    const preferred = trackTypeForAssetKind(asset.kind);
    const track =
      (opts?.trackId
        ? project.tracks.find((t) => t.id === opts.trackId)
        : null) ??
      project.tracks.find((t) => t.type === preferred) ??
      null;
    if (!track || track.locked) {
      set({ editorNotice: "No hay una pista válida para este medio" });
      return;
    }
    if (!assetFitsTrack(asset.kind, track.type)) {
      set({
        editorNotice: `Este medio no encaja en pistas «${track.type}»`,
      });
      window.setTimeout(() => {
        if (useProjectStore.getState().editorNotice?.includes("no encaja")) {
          useProjectStore.getState().setEditorNotice(null);
        }
      }, 3200);
      return;
    }

    const threshold = pxThresholdToSec(timelineZoom, 8);
    let desired = frameSnap(Math.max(0, opts?.start ?? playhead), project.fps);
    if (snapEnabled) {
      const targets = collectSnapTargets(project, {
        playhead,
        trackId: track.id,
      });
      desired = snapTime(desired, targets, threshold).time;
      const end = desired + duration;
      const snappedEnd = snapTime(end, targets, threshold);
      if (snappedEnd.snapped) {
        desired = Math.max(0, snappedEnd.time - duration);
      }
    }

    const clipId = createId();
    const mode = snapEnabled ? "snap-edge" : "strict";
    const start = findNonOverlappingPlacement(
      track.clips,
      clipId,
      duration,
      desired,
      mode,
      threshold,
    );
    if (start == null) {
      set({
        editorNotice: snapEnabled
          ? "No hay hueco para colocar el clip"
          : "Solape: activa el imán o suelta en un hueco libre",
      });
      return;
    }

    const clip: Clip = {
      id: clipId,
      assetId: asset.id,
      start,
      duration,
      in: 0,
      out: duration,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
      effects: [],
      label: asset.originalName,
    };
    commit({
      ...project,
      assetIds: Array.from(new Set([...project.assetIds, asset.id])),
      tracks: project.tracks.map((t) =>
        t.id === track.id ? { ...t, clips: [...t.clips, clip] } : t,
      ),
      updatedAt: new Date().toISOString(),
    });
    const after = useProjectStore.getState().project ?? project;
    set({ ...clipSelectionPatch(after, [clip.id]), dropCaret: null });
  },
  moveClipTo: (clipId, target) => {
    const {
      project,
      snapEnabled,
      timelineZoom,
      playhead,
      selectedClipIds,
      commit,
      applyEphemeral,
      gestureBaseline,
      endGesture,
      cancelGesture,
    } = get();
    if (!project) return;

    // Commit from baseline so live preview does not skew final placement.
    const base = gestureBaseline ?? project;
    const groupIds =
      selectedClipIds.includes(clipId) && selectedClipIds.length > 1
        ? selectedClipIds
        : [clipId];
    const threshold = pxThresholdToSec(timelineZoom, 8);
    let start = frameSnap(Math.max(0, target.start), base.fps);
    if (snapEnabled) {
      const targets = collectSnapTargets(base, {
        playhead,
        excludeClipId: clipId,
        excludeClipIds: groupIds,
        trackId: target.trackId,
      });
      const snappedStart = snapTime(start, targets, threshold);
      start = snappedStart.time;
      if (!snappedStart.snapped) {
        const found = findClip(base, clipId);
        if (found) {
          const end = start + found.clip.duration;
          const snappedEnd = snapTime(end, targets, threshold);
          if (snappedEnd.snapped) {
            start = Math.max(0, snappedEnd.time - found.clip.duration);
          }
        }
      }
    }

    const mode = snapEnabled ? "snap-edge" : "strict";
    const result =
      groupIds.length > 1
        ? moveClipGroup(base, clipId, groupIds, {
            trackId: target.trackId,
            start,
          })
        : moveClipResult(
            base,
            clipId,
            { trackId: target.trackId, start },
            { mode, edgeSnapThresholdSec: threshold },
          );
    if (!result.ok) {
      if (gestureBaseline) cancelGesture();
      const msg =
        result.reason === "type_mismatch"
          ? "No se puede mover a una pista de otro tipo"
          : result.reason === "locked"
            ? "La pista destino está bloqueada"
            : result.reason === "overlap"
              ? snapEnabled
                ? "No hay hueco válido cerca"
                : "Solape: activa el imán o suelta en un hueco libre"
              : "No se pudo mover el clip";
      set({ editorNotice: msg, dropCaret: null });
      window.setTimeout(() => {
        if (useProjectStore.getState().editorNotice === msg) {
          useProjectStore.getState().setEditorNotice(null);
        }
      }, 3200);
      return;
    }

    if (gestureBaseline) {
      applyEphemeral(result.project);
      endGesture();
    } else {
      commit(result.project);
    }
    set({
      ...clipSelectionPatch(result.project, groupIds),
      dropCaret: null,
    });
  },
  addCanvasElement: (el) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        canvasElements: [...studio.canvasElements, el],
        selectedElementId: el.id,
        selectedZoomId: null,
      }),
    );
    set({ selectedClipId: null, selectedClipIds: [] });
  },
  updateCanvasElement: (id, patch) => {
    const { project, applyEphemeral, gestureBaseline, commit, playhead } =
      get();
    if (!project) return;
    const studio = ensureStudio(project);
    const el = studio.canvasElements.find((e) => e.id === id);
    if (!el) return;
    const bounds = elementTimelineBounds(el, compositionDuration(project));
    const localT = Math.min(
      Math.max(0, playhead - bounds.start),
      bounds.duration,
    );

    let nextEl: CanvasElement = { ...el, ...patch } as CanvasElement;
    const animProps: Array<{ prop: AnimProperty; value: number }> = [];
    if (patch.x != null) animProps.push({ prop: "x", value: patch.x });
    if (patch.y != null) animProps.push({ prop: "y", value: patch.y });
    if (patch.width != null) animProps.push({ prop: "width", value: patch.width });
    if (patch.height != null)
      animProps.push({ prop: "height", value: patch.height });
    if (patch.rotation != null)
      animProps.push({ prop: "rotation", value: patch.rotation });
    if (patch.opacity != null)
      animProps.push({ prop: "opacity", value: patch.opacity });

    let animation = nextEl.animation ? [...nextEl.animation] : undefined;
    for (const { prop, value } of animProps) {
      if (!trackHasKeyframes(el.animation, prop)) continue;
      let tracks = ensureTrack(animation, prop);
      const tr = findTrack(tracks, prop)!;
      tracks = setTracksProperty(
        tracks,
        prop,
        upsertKeyframeOnTrack(tr, localT, value),
      );
      animation = tracks;
    }
    if (animation) nextEl = { ...nextEl, animation };

    const next = withStudio(project, {
      canvasElements: studio.canvasElements.map((e) =>
        e.id === id ? nextEl : e,
      ),
    });
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  deleteCanvasElement: (id) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        canvasElements: studio.canvasElements.filter((e) => e.id !== id),
        selectedElementId:
          studio.selectedElementId === id ? null : studio.selectedElementId,
      }),
    );
  },
  selectCanvasElement: (id) => {
    const { project } = get();
    if (!project) return;
    set({
      selectedClipId: null,
      selectedClipIds: [],
      project: withStudio(project, { selectedElementId: id, selectedZoomId: null }),
    });
  },
  setLook: (patch) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(withStudio(project, { look: { ...studio.look, ...patch } }));
  },
  setMockup: (patch) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        mockup: {
          ...studio.mockup,
          ...patch,
          pose: { ...studio.mockup.pose, ...patch.pose },
        },
      }),
    );
  },
  setAudioMix: (patch) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(withStudio(project, { look: { ...studio.look, ...patch } }));
  },

  createMediaFolder: (name) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    const lib = studio.mediaLibrary ?? { folders: [], assetFolderIds: {} };
    const trimmed = name.trim() || "Nueva carpeta";
    commit(
      withStudio(project, {
        mediaLibrary: {
          ...lib,
          folders: [...lib.folders, { id: createId(), name: trimmed }],
        },
      }),
    );
  },

  deleteMediaFolder: (folderId) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    const lib = studio.mediaLibrary ?? { folders: [], assetFolderIds: {} };
    const assetFolderIds = { ...lib.assetFolderIds };
    for (const [assetId, fid] of Object.entries(assetFolderIds)) {
      if (fid === folderId) assetFolderIds[assetId] = null;
    }
    commit(
      withStudio(project, {
        mediaLibrary: {
          folders: lib.folders.filter((f) => f.id !== folderId),
          assetFolderIds,
        },
      }),
    );
  },

  moveAssetToFolder: (assetId, folderId) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    const lib = studio.mediaLibrary ?? { folders: [], assetFolderIds: {} };
    commit(
      withStudio(project, {
        mediaLibrary: {
          ...lib,
          assetFolderIds: { ...lib.assetFolderIds, [assetId]: folderId },
        },
      }),
    );
  },

  trimSelectedClip: (next) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => {
        const inn = next.in ?? clip.in;
        const out = next.out ?? clip.out;
        const safeOut = Math.max(inn + 0.05, out);
        return {
          ...clip,
          in: Math.max(0, inn),
          out: safeOut,
          duration: safeOut - Math.max(0, inn),
        };
      }),
    );
  },

  setSelectedAnimProperty: (p) => set({ selectedAnimProperty: p }),
  setGraphEditorOpen: (open) => set({ graphEditorOpen: open }),

  toggleLookKeyframeAtPlayhead: (property) => {
    const { project, playhead, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    const tr = findTrack(studio.animation, property);
    const existing = tr?.keyframes.find((kf) => Math.abs(kf.t - playhead) < 0.05);
    if (existing) {
      commit(deleteStudioKeyframe(project, property, existing.id));
      return;
    }
    const look = resolveLookAt(studio, playhead);
    const value =
      property === "brightness"
        ? look.colorGrade.brightness
        : property === "contrast"
          ? look.colorGrade.contrast
          : property === "saturation"
            ? look.colorGrade.saturation
            : property === "masterVolume"
              ? look.masterVolume
              : 0;
    let next = project;
    if (!trackHasKeyframes(studio.animation, property) && playhead > 0.05) {
      const base =
        property === "brightness"
          ? studio.look.colorGrade.brightness
          : property === "contrast"
            ? studio.look.colorGrade.contrast
            : property === "saturation"
              ? studio.look.colorGrade.saturation
              : property === "masterVolume"
                ? studio.look.masterVolume
                : 0;
      next = upsertStudioKeyframe(next, property, 0, base);
    }
    commit(upsertStudioKeyframe(next, property, playhead, value));
  },

  toggleCanvasKeyframeAtPlayhead: (property) => {
    const { project, playhead, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    const id = studio.selectedElementId;
    if (!id) return;
    const el = studio.canvasElements.find((e) => e.id === id);
    if (!el) return;
    const bounds = elementTimelineBounds(el, compositionDuration(project));
    const localT = Math.min(
      Math.max(0, playhead - bounds.start),
      bounds.duration,
    );
    const tr = findTrack(el.animation, property);
    const existing = tr?.keyframes.find((kf) => Math.abs(kf.t - localT) < 0.05);
    if (existing) {
      const keyframes = tr!.keyframes.filter((kf) => kf.id !== existing.id);
      const cleaned = setTracksProperty(el.animation, property, {
        ...tr!,
        keyframes,
      }).filter((t) => t.keyframes.length > 0);
      commit(
        withStudio(project, {
          canvasElements: studio.canvasElements.map((e) =>
            e.id === id
              ? {
                  ...e,
                  animation: cleaned.length ? cleaned : undefined,
                }
              : e,
          ),
        }),
      );
      return;
    }
    const resolved = resolveCanvasElementAt(
      el,
      playhead,
      compositionDuration(project),
    );
    const value =
      property === "x"
        ? resolved.x
        : property === "y"
          ? resolved.y
          : property === "width"
            ? resolved.width
            : property === "height"
              ? resolved.height
              : property === "rotation"
                ? resolved.rotation
                : property === "opacity"
                  ? resolved.opacity
                  : 0;
    let animation = el.animation ? [...el.animation] : undefined;
    if (!trackHasKeyframes(animation, property) && localT > 0.05) {
      const base =
        property === "x"
          ? el.x
          : property === "y"
            ? el.y
            : property === "width"
              ? el.width
              : property === "height"
                ? el.height
                : property === "rotation"
                  ? el.rotation
                  : property === "opacity"
                    ? el.opacity
                    : 0;
      let tracks = ensureTrack(animation, property);
      const baseTr = findTrack(tracks, property)!;
      tracks = setTracksProperty(
        tracks,
        property,
        upsertKeyframeOnTrack(baseTr, 0, base),
      );
      animation = tracks;
    }
    let tracks = ensureTrack(animation, property);
    const track = findTrack(tracks, property)!;
    tracks = setTracksProperty(
      tracks,
      property,
      upsertKeyframeOnTrack(track, localT, value),
    );
    commit(
      withStudio(project, {
        canvasElements: studio.canvasElements.map((e) =>
          e.id === id ? { ...e, animation: tracks } : e,
        ),
      }),
    );
  },

  toggleClipKeyframeAtPlayhead: (property) => {
    const { project, selectedClipId, playhead, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    const localT = Math.min(
      Math.max(0, playhead - found.clip.start),
      found.clip.duration,
    );
    const tr = findTrack(found.clip.animation, property);
    const existing = tr?.keyframes.find((kf) => Math.abs(kf.t - localT) < 0.05);
    if (existing) {
      commit(
        deleteClipKeyframe(project, selectedClipId, property, existing.id),
      );
      return;
    }
    const visual = resolveClipVisualAt(found.clip, playhead);
    const value =
      property === "opacity"
        ? visual.opacity
        : property === "gain"
          ? visual.gain
          : property === "x"
            ? visual.transform.x
            : property === "y"
              ? visual.transform.y
              : property === "scaleX"
                ? visual.transform.scaleX
                : property === "scaleY"
                  ? visual.transform.scaleY
                  : property === "rotation"
                    ? visual.transform.rotation
                    : property === "cropX"
                      ? (visual.transform.crop?.x ?? 0)
                      : property === "cropY"
                        ? (visual.transform.crop?.y ?? 0)
                        : property === "cropW"
                          ? (visual.transform.crop?.w ?? 1)
                          : property === "cropH"
                            ? (visual.transform.crop?.h ?? 1)
                            : getPropertyBaseValue(found.clip, property);
    let next = project;
    if (!trackHasKeyframes(found.clip.animation, property) && localT > 0.05) {
      next = upsertClipKeyframe(
        next,
        selectedClipId,
        property,
        0,
        getPropertyBaseValue(found.clip, property),
      );
    }
    commit(upsertClipKeyframe(next, selectedClipId, property, localT, value));
  },

  upsertClipKeyframeAtPlayhead: (property, value) => {
    const {
      project,
      selectedClipId,
      playhead,
      commit,
      applyEphemeral,
      gestureBaseline,
    } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    const localT = Math.min(
      Math.max(0, playhead - found.clip.start),
      found.clip.duration,
    );
    const next = upsertClipKeyframe(
      project,
      selectedClipId,
      property,
      localT,
      value,
    );
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },

  moveSelectedClipKeyframe: (property, keyframeId, nextLocalT) => {
    const { project, selectedClipId, commit, applyEphemeral, gestureBaseline } =
      get();
    if (!project || !selectedClipId) return;
    const next = moveClipKeyframe(
      project,
      selectedClipId,
      property,
      keyframeId,
      nextLocalT,
    );
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },

  deleteSelectedClipKeyframe: (property, keyframeId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(deleteClipKeyframe(project, selectedClipId, property, keyframeId));
  },

  setSelectedClipKeyframeEasing: (property, keyframeId, easing) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      setClipKeyframeEasing(
        project,
        selectedClipId,
        property,
        keyframeId,
        easing,
      ),
    );
  },

  applyAnimationPreset: (preset) => {
    const { project, selectedClipIds, selectedClipId, commit } = get();
    const ids =
      selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
          ? [selectedClipId]
          : [];
    if (!project || !ids.length) return;
    let next = project;
    for (const id of ids) {
      next = applyClipAnimationPreset(next, id, preset);
    }
    commit(next);
  },
}));

export function emptyEditorProject(id: string): Project {
  const now = new Date().toISOString();
  return {
    id,
    name: "Proyecto sin título",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [
      {
        id: createId(),
        type: "video",
        name: "Pista de video 1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "video",
        name: "Pista de video 2",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "overlay",
        name: "Pista de video 3",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "audio",
        name: "Pista de audio 1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "audio",
        name: "Pista de audio 2",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
    ],
    assetIds: [],
    markers: [],
    studio: { ...DEFAULT_STUDIO_EXTRAS },
    createdAt: now,
    updatedAt: now,
  };
}

export function getSelectedClip(project: Project | null, clipId: string | null) {
  if (!project || !clipId) return null;
  return findClip(project, clipId);
}

export function getMarkerAtPlayhead(
  project: Project | null,
  playhead: number,
): Marker | null {
  if (!project) return null;
  return findMarkerNearTime(project, playhead, project.fps);
}

/**
 * True when `clipId` is the selected clip, or its linked A/V partner
 * (same asset, overlapping time, video↔audio tracks).
 */
export function isLinkedAvSelected(
  project: Project | null,
  selectedClipId: string | null,
  clipId: string,
): boolean {
  if (!project || !selectedClipId) return false;
  if (selectedClipId === clipId) return true;
  const selected = findClip(project, selectedClipId);
  const candidate = findClip(project, clipId);
  if (!selected || !candidate) return false;
  const aType = selected.track.type;
  const bType = candidate.track.type;
  const isAvPair =
    (aType === "video" && bType === "audio") ||
    (aType === "audio" && bType === "video");
  if (!isAvPair) return false;
  if (selected.clip.assetId !== candidate.clip.assetId) return false;
  const a0 = selected.clip.start;
  const a1 = a0 + selected.clip.duration;
  const b0 = candidate.clip.start;
  const b1 = b0 + candidate.clip.duration;
  return a0 < b1 - 0.01 && b0 < a1 - 0.01;
}

export function getClipOpacity(clip: Clip, timelineT?: number): number {
  if (timelineT != null) return resolveClipVisualAt(clip, timelineT).opacity;
  const op = clip.effects.find((e) => e.type === "opacity");
  return op && op.type === "opacity" ? op.value : 1;
}

export function getStudio(project: Project | null): StudioExtras {
  if (!project) return DEFAULT_STUDIO_EXTRAS;
  return ensureStudio(project);
}
