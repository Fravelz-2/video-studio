"use client";

import { create } from "zustand";
import {
  createId,
  type PhotoPresetId,
} from "@video-studio/core";
import {
  renderPhotoBlob,
  type PhotoGrade,
  type PhotoTextOverlay,
} from "@/lib/photo-render";
import type { PhotoHandoffMeta } from "@/lib/photo-handoff";

export type PhotoDocState = {
  baseBlobUrl: string | null;
  naturalW: number;
  naturalH: number;
  projectId: string | null;
  projectName: string | null;
  projectWidth: number | null;
  projectHeight: number | null;
  source: PhotoHandoffMeta["source"] | null;
  timeSec: number | null;
  presetId: PhotoPresetId;
  customWidth: number;
  customHeight: number;
  zoom: number;
  panX: number;
  panY: number;
  grade: PhotoGrade;
  texts: PhotoTextOverlay[];
  selectedTextId: string | null;
  busy: boolean;
  error: string | null;
  statusMessage: string | null;

  loadFromBlob: (
    blob: Blob,
    meta?: Partial<PhotoHandoffMeta> & { naturalW?: number; naturalH?: number },
  ) => Promise<void>;
  loadFromFile: (file: File) => Promise<void>;
  reset: () => void;
  setPresetId: (id: PhotoPresetId) => void;
  setCustomSize: (w: number, h: number) => void;
  setZoom: (z: number) => void;
  setPan: (x: number, y: number) => void;
  setGrade: (partial: Partial<PhotoGrade>) => void;
  addText: (text?: string) => void;
  updateText: (id: string, partial: Partial<PhotoTextOverlay>) => void;
  removeText: (id: string) => void;
  selectText: (id: string | null) => void;
  exportBlob: (mimeType: "image/jpeg" | "image/png") => Promise<Blob>;
  setError: (msg: string | null) => void;
  setStatus: (msg: string | null) => void;
};

const defaultGrade: PhotoGrade = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
};

function revokeUrl(url: string | null) {
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
}

async function probeImageSize(
  url: string,
): Promise<{ w: number; h: number; img: HTMLImageElement }> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  return {
    w: img.naturalWidth || img.width,
    h: img.naturalHeight || img.height,
    img,
  };
}

export const usePhotoStore = create<PhotoDocState>((set, get) => ({
  baseBlobUrl: null,
  naturalW: 0,
  naturalH: 0,
  projectId: null,
  projectName: null,
  projectWidth: null,
  projectHeight: null,
  source: null,
  timeSec: null,
  presetId: "youtube_thumb",
  customWidth: 1280,
  customHeight: 720,
  zoom: 1,
  panX: 0,
  panY: 0,
  grade: { ...defaultGrade },
  texts: [],
  selectedTextId: null,
  busy: false,
  error: null,
  statusMessage: null,

  async loadFromBlob(blob, meta = {}) {
    const prev = get().baseBlobUrl;
    const url = URL.createObjectURL(blob);
    try {
      const { w, h } = await probeImageSize(url);
      revokeUrl(prev);
      const naturalW = meta.naturalW ?? w;
      const naturalH = meta.naturalH ?? h;
      const projectWidth = meta.projectWidth ?? get().projectWidth;
      const projectHeight = meta.projectHeight ?? get().projectHeight;
      const source = meta.source ?? "upload";

      // Frames / project assets → match project format & resolution.
      // Standalone uploads → match the image's own size.
      const fromProject =
        (source === "editor_frame" || source === "asset") &&
        projectWidth != null &&
        projectHeight != null &&
        projectWidth > 0 &&
        projectHeight > 0;

      set({
        baseBlobUrl: url,
        naturalW,
        naturalH,
        projectId: meta.projectId ?? get().projectId,
        projectName: meta.projectName ?? get().projectName,
        projectWidth,
        projectHeight,
        source,
        timeSec: meta.timeSec ?? null,
        ...(fromProject
          ? {
              presetId: "project" as const,
              customWidth: Math.round(projectWidth),
              customHeight: Math.round(projectHeight),
            }
          : {
              presetId: "custom" as const,
              customWidth: Math.round(naturalW) || 1280,
              customHeight: Math.round(naturalH) || 720,
            }),
        zoom: 1,
        panX: 0,
        panY: 0,
        error: null,
        statusMessage: null,
      });
    } catch (err) {
      revokeUrl(url);
      set({
        error: err instanceof Error ? err.message : "No se pudo cargar la imagen",
      });
      throw err;
    }
  },

  async loadFromFile(file) {
    await get().loadFromBlob(file, { source: "upload" });
  },

  reset() {
    revokeUrl(get().baseBlobUrl);
    set({
      baseBlobUrl: null,
      naturalW: 0,
      naturalH: 0,
      projectId: null,
      projectName: null,
      projectWidth: null,
      projectHeight: null,
      source: null,
      timeSec: null,
      presetId: "youtube_thumb",
      customWidth: 1280,
      customHeight: 720,
      zoom: 1,
      panX: 0,
      panY: 0,
      grade: { ...defaultGrade },
      texts: [],
      selectedTextId: null,
      busy: false,
      error: null,
      statusMessage: null,
    });
  },

  setPresetId(id) {
    set({ presetId: id });
  },

  setCustomSize(w, h) {
    set({
      customWidth: Math.max(1, Math.round(w)),
      customHeight: Math.max(1, Math.round(h)),
      presetId: "custom",
    });
  },

  setZoom(z) {
    set({ zoom: Math.max(1, Math.min(4, z)) });
  },

  setPan(x, y) {
    set({
      panX: Math.max(-1, Math.min(1, x)),
      panY: Math.max(-1, Math.min(1, y)),
    });
  },

  setGrade(partial) {
    set({ grade: { ...get().grade, ...partial } });
  },

  addText(text = "Tu título") {
    const id = createId();
    const next: PhotoTextOverlay = {
      id,
      text,
      x: 0.5,
      y: 0.82,
      fontSize: 64,
      color: "#ffffff",
      fontWeight: 800,
    };
    set({
      texts: [...get().texts, next],
      selectedTextId: id,
    });
  },

  updateText(id, partial) {
    set({
      texts: get().texts.map((t) => (t.id === id ? { ...t, ...partial } : t)),
    });
  },

  removeText(id) {
    set({
      texts: get().texts.filter((t) => t.id !== id),
      selectedTextId:
        get().selectedTextId === id ? null : get().selectedTextId,
    });
  },

  selectText(id) {
    set({ selectedTextId: id });
  },

  async exportBlob(mimeType) {
    const state = get();
    if (!state.baseBlobUrl) throw new Error("No hay imagen cargada");
    const img = new Image();
    img.decoding = "async";
    img.src = state.baseBlobUrl;
    await img.decode();
    return renderPhotoBlob({
      image: img,
      naturalW: state.naturalW || img.naturalWidth,
      naturalH: state.naturalH || img.naturalHeight,
      presetId: state.presetId,
      projectSize:
        state.projectWidth && state.projectHeight
          ? { width: state.projectWidth, height: state.projectHeight }
          : null,
      customSize: {
        width: state.customWidth,
        height: state.customHeight,
      },
      zoom: state.zoom,
      panX: state.panX,
      panY: state.panY,
      grade: state.grade,
      texts: state.texts,
      mimeType,
    });
  },

  setError(msg) {
    set({ error: msg });
  },

  setStatus(msg) {
    set({ statusMessage: msg });
  },
}));
