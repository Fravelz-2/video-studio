"use client";

import type {
  Asset,
  CanvasElement,
  Clip,
  EditorLook,
  MockupState,
  Project,
  StudioExtras,
  Track,
  Transform,
  ZoomFragment,
} from "@video-studio/core";
import {
  compositionDuration,
  createId,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TIMELINE_DURATION_SEC,
  moveClipResult,
  resolveNonOverlappingStart,
  rippleDelete,
  splitClip,
  trimClip,
} from "@video-studio/core";
import { create } from "zustand";

export type EditorAsset = Pick<
  Asset,
  "id" | "kind" | "originalName" | "mimeType" | "bytes" | "probe"
> & { createdAt?: string };

export type EditorModuleId =
  | "medios"
  | "ia"
  | "texto"
  | "transiciones"
  | "efectos"
  | "filtros"
  | "elementos"
  | "audio"
  | "titulos"
  | "ajustes";

export type EditorToolId = "select" | "razor" | "hand";

export type ColorEq = {
  brightness: number;
  contrast: number;
  saturation: number;
};

type TrackFlags = Partial<Pick<Track, "hidden" | "locked" | "muted">>;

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
  playhead: number;
  playing: boolean;
  playbackRate: number;
  mediaDuration: number;
  past: Project[];
  future: Project[];
  timelineZoom: number;
  timelineHeight: number;
  activeModule: EditorModuleId;
  catalogOpen: boolean;
  inspectorOpen: boolean;
  activeTool: EditorToolId;
  colorEq: ColorEq;
  saveStatus: "idle" | "dirty" | "saving" | "saved" | "error";
  presetId: string;
  shortcutsHelpOpen: boolean;
  projectsModalOpen: boolean;
  projectsModalDetailId: string | null;
  exportModalOpen: boolean;
  editorNotice: string | null;
  saveRequestNonce: number;
  setProject: (p: Project) => void;
  load: (p: Project, assets?: EditorAsset[]) => void;
  setAssets: (assets: EditorAsset[]) => void;
  selectClip: (id: string | null) => void;
  setPlayhead: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setPlaybackRate: (rate: number) => void;
  bumpPlaybackRate: (direction: 1 | -1) => void;
  seekRelative: (deltaSec: number) => void;
  seekToStart: () => void;
  seekToEnd: () => void;
  setMediaDuration: (sec: number) => void;
  setTimelineZoom: (z: number) => void;
  nudgeTimelineZoom: (delta: number) => void;
  setTimelineHeight: (h: number) => void;
  setActiveModule: (m: EditorModuleId) => void;
  openModule: (m: EditorModuleId) => void;
  setCatalogOpen: (open: boolean) => void;
  toggleCatalog: () => void;
  setInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;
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
  requestSave: () => void;
  markDirty: () => void;
  splitAtTime: (time: number) => void;
  clearSelection: () => void;
  deleteContextual: () => void;
  commit: (next: Project) => void;
  undo: () => void;
  redo: () => void;
  splitAtPlayhead: () => void;
  deleteSelectedRipple: () => void;
  updateSelectedClipTransform: (partial: Partial<Transform>) => void;
  updateSelectedClipOpacity: (value: number) => void;
  setTrackFlags: (trackId: string, flags: TrackFlags) => void;
  addMarkerAtPlayhead: () => void;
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
  addZoomFragment: (frag: ZoomFragment) => void;
  updateZoomFragment: (id: string, patch: Partial<ZoomFragment>) => void;
  deleteZoomFragment: (id: string) => void;
  selectZoom: (id: string | null) => void;
  setMockup: (patch: Partial<MockupState>) => void;
  setAudioMix: (
    patch: Partial<Pick<EditorLook, "muteOriginalAudio" | "masterVolume">>,
  ) => void;
  trimSelectedClip: (next: { in?: number; out?: number }) => void;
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

export const useProjectStore = create<EditorState>((set, get) => ({
  project: null,
  assets: [],
  selectedClipId: null,
  playhead: 0,
  playing: false,
  playbackRate: 1,
  mediaDuration: DEFAULT_TIMELINE_DURATION_SEC,
  past: [],
  future: [],
  timelineZoom: 40,
  timelineHeight: 220,
  activeModule: "medios",
  catalogOpen: true,
  inspectorOpen: true,
  activeTool: "select",
  colorEq: { brightness: 0, contrast: 1, saturation: 1 },
  saveStatus: "idle",
  presetId: "talking-head-short-mvp",
  shortcutsHelpOpen: false,
  projectsModalOpen: false,
  projectsModalDetailId: null,
  exportModalOpen: false,
  editorNotice: null,
  saveRequestNonce: 0,
  gestureBaseline: null,
  setProject: (p) => set({ project: p, saveStatus: "dirty" }),
  load: (p, assets = []) => {
    const studio = ensureStudio(p);
    const grade = studio.look.colorGrade ?? {
      brightness: 0,
      contrast: 1,
      saturation: 1,
    };
    set({
      project: { ...p, studio },
      assets,
      past: [],
      future: [],
      selectedClipId: null,
      playhead: 0,
      playing: false,
      playbackRate: 1,
      saveStatus: "idle",
      activeTool: "select",
      shortcutsHelpOpen: false,
      gestureBaseline: null,
      exportModalOpen: false,
      editorNotice: null,
      colorEq: grade,
      mediaDuration: compositionDuration(p),
    });
  },
  setAssets: (assets) => set({ assets }),
  selectClip: (id) => set({ selectedClipId: id }),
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
  setTimelineZoom: (z) => set({ timelineZoom: Math.min(200, Math.max(8, z)) }),
  nudgeTimelineZoom: (delta) => {
    const { timelineZoom } = get();
    set({ timelineZoom: Math.min(200, Math.max(8, timelineZoom + delta)) });
  },
  setTimelineHeight: (h) =>
    set({ timelineHeight: Math.min(480, Math.max(140, Math.round(h))) }),
  setActiveModule: (m) =>
    set((s) => {
      if (s.activeModule === m && s.catalogOpen) {
        return { catalogOpen: false };
      }
      return { activeModule: m, catalogOpen: true };
    }),
  openModule: (m) => set({ activeModule: m, catalogOpen: true }),
  setCatalogOpen: (open) => set({ catalogOpen: open }),
  toggleCatalog: () => set((s) => ({ catalogOpen: !s.catalogOpen })),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  setActiveTool: (tool) => set({ activeTool: tool }),
  setColorEq: (eq) => {
    const { project, gestureBaseline, commit, applyEphemeral } = get();
    const colorEq =
      typeof eq === "function" ? eq(get().colorEq) : eq;
    if (!project) {
      set({ colorEq });
      return;
    }
    const studio = ensureStudio(project);
    const next = withStudio(project, {
      look: { ...studio.look, colorGrade: colorEq },
    });
    set({ colorEq });
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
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
      return;
    }
    if (!project) {
      set({ selectedClipId: null });
      return;
    }
    set({
      selectedClipId: null,
      project: withStudio(project, {
        selectedElementId: null,
        selectedZoomId: null,
      }),
    });
  },
  deleteContextual: () => {
    const { project, selectedClipId } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    if (studio.selectedElementId) {
      get().deleteCanvasElement(studio.selectedElementId);
      return;
    }
    if (studio.selectedZoomId) {
      get().deleteZoomFragment(studio.selectedZoomId);
      return;
    }
    if (selectedClipId) {
      get().deleteSelectedRipple();
    }
  },
  commit: (next) => {
    const { project, past, gestureBaseline } = get();
    if (gestureBaseline) {
      set({ project: next });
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
      set({ gestureBaseline: null });
      return;
    }
    set({
      gestureBaseline: null,
      past: [...past, gestureBaseline].slice(-100),
      future: [],
      saveStatus: "dirty",
      mediaDuration: compositionDuration(project),
    });
  },
  cancelGesture: () => {
    const { gestureBaseline } = get();
    if (!gestureBaseline) return;
    set({ project: gestureBaseline, gestureBaseline: null });
  },
  undo: () => {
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
    get().splitAtTime(playhead);
  },
  splitAtTime: (time) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    commit(splitClip(project, found.track.id, selectedClipId, time));
    set({ selectedClipId });
  },
  deleteSelectedRipple: () => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    commit(rippleDelete(project, found.track.id, selectedClipId));
    set({ selectedClipId: null });
  },
  updateSelectedClipTransform: (partial) => {
    const { project, selectedClipId, commit, applyEphemeral, gestureBaseline } =
      get();
    if (!project || !selectedClipId) return;
    const next = mapClip(project, selectedClipId, (clip) => {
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
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  updateSelectedClipOpacity: (value) => {
    const { project, selectedClipId, commit, applyEphemeral, gestureBaseline } =
      get();
    if (!project || !selectedClipId) return;
    const clamped = Math.min(1, Math.max(0, value));
    const next = mapClip(project, selectedClipId, (clip) => {
      const without = clip.effects.filter((e) => e.type !== "opacity");
      return {
        ...clip,
        effects: [...without, { type: "opacity" as const, value: clamped }],
      };
    });
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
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
  addMarkerAtPlayhead: () => {
    const { project, playhead, commit } = get();
    if (!project) return;
    commit({
      ...project,
      markers: [
        ...project.markers,
        {
          id: createId(),
          time: playhead,
          label: `Marcador ${project.markers.length + 1}`,
          color: "#a855f7",
          kind: "manual" as const,
        },
      ],
      updatedAt: new Date().toISOString(),
    });
  },
  placeAssetOnTimeline: (asset, opts) => {
    const { project, playhead, commit } = get();
    if (!project) return;
    const duration = Math.max(1, asset.probe?.durationSec ?? 5);
    const trackType =
      asset.kind === "audio"
        ? "audio"
        : asset.kind === "image"
          ? "overlay"
          : "video";
    const track =
      (opts?.trackId
        ? project.tracks.find((t) => t.id === opts.trackId)
        : null) ??
      project.tracks.find((t) => t.type === trackType) ??
      project.tracks[0];
    if (!track || track.locked) return;
    const desired = Math.max(0, opts?.start ?? playhead);
    const clipId = createId();
    const start = resolveNonOverlappingStart(
      track.clips,
      clipId,
      duration,
      desired,
    );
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
    set({ selectedClipId: clip.id });
  },
  moveClipTo: (clipId, target) => {
    const { project, commit } = get();
    if (!project) return;
    const result = moveClipResult(project, clipId, target);
    if (!result.ok) {
      const msg =
        result.reason === "type_mismatch"
          ? "No se puede mover a una pista de otro tipo"
          : result.reason === "locked"
            ? "La pista destino está bloqueada"
            : "No se pudo mover el clip";
      set({ editorNotice: msg });
      window.setTimeout(() => {
        if (useProjectStore.getState().editorNotice === msg) {
          useProjectStore.getState().setEditorNotice(null);
        }
      }, 3200);
      return;
    }
    commit(result.project);
    set({ selectedClipId: clipId });
  },
  addCanvasElement: (el) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        canvasElements: [...studio.canvasElements, el],
        selectedElementId: el.id,
      }),
    );
  },
  updateCanvasElement: (id, patch) => {
    const { project, applyEphemeral, gestureBaseline, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    const next = withStudio(project, {
      canvasElements: studio.canvasElements.map((e) =>
        e.id === id ? ({ ...e, ...patch } as CanvasElement) : e,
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
      project: withStudio(project, { selectedElementId: id, selectedZoomId: null }),
    });
  },
  setLook: (patch) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(withStudio(project, { look: { ...studio.look, ...patch } }));
  },
  addZoomFragment: (frag) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        zoomFragments: [...studio.zoomFragments, frag],
        selectedZoomId: frag.id,
      }),
    );
  },
  updateZoomFragment: (id, patch) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        zoomFragments: studio.zoomFragments.map((z) =>
          z.id === id ? { ...z, ...patch } : z,
        ),
      }),
    );
  },
  deleteZoomFragment: (id) => {
    const { project, commit } = get();
    if (!project) return;
    const studio = ensureStudio(project);
    commit(
      withStudio(project, {
        zoomFragments: studio.zoomFragments.filter((z) => z.id !== id),
        selectedZoomId:
          studio.selectedZoomId === id ? null : studio.selectedZoomId,
      }),
    );
  },
  selectZoom: (id) => {
    const { project } = get();
    if (!project) return;
    set({
      selectedClipId: null,
      project: withStudio(project, { selectedZoomId: id, selectedElementId: null }),
    });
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

export function getClipOpacity(clip: Clip): number {
  const op = clip.effects.find((e) => e.type === "opacity");
  return op && op.type === "opacity" ? op.value : 1;
}

export function getStudio(project: Project | null): StudioExtras {
  if (!project) return DEFAULT_STUDIO_EXTRAS;
  return ensureStudio(project);
}
