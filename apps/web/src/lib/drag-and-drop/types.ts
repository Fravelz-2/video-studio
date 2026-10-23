import type { ElementDragPayload } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";

export const STUDIO_ASSET_DRAG = "studio-asset" as const;
export const STUDIO_CLIP_DRAG = "studio-clip" as const;
export const STUDIO_CANVAS_DRAG = "studio-canvas-element" as const;
export const STUDIO_CATALOG_ELEMENT_DRAG = "studio-catalog-element" as const;
export const STUDIO_TRACK_DROP = "studio-track-drop" as const;
export const STUDIO_CANVAS_DROP = "studio-canvas-drop" as const;
export const STUDIO_LIBRARY_FOLDER_DROP = "studio-library-folder-drop" as const;

export type StudioAssetDragData = {
  type: typeof STUDIO_ASSET_DRAG;
  assetId: string;
};

export type StudioClipDragData = {
  type: typeof STUDIO_CLIP_DRAG;
  clipId: string;
  trackId: string;
  /** Cursor X offset from the clip's left edge at drag start (px). */
  grabOffsetPx: number;
};

export type StudioCanvasDragData = {
  type: typeof STUDIO_CANVAS_DRAG;
  elementId: string;
};

export type StudioCatalogElementDragData =
  | {
      type: typeof STUDIO_CATALOG_ELEMENT_DRAG;
      kind: "image";
      category: string;
      imagePath: string;
      label?: string;
    }
  | {
      type: typeof STUDIO_CATALOG_ELEMENT_DRAG;
      kind: "svg";
      category: string;
      svgId: string;
      label?: string;
    }
  | {
      type: typeof STUDIO_CATALOG_ELEMENT_DRAG;
      kind: "text";
      content: string;
      fontSize: number;
      fontWeight: "normal" | "medium" | "bold";
      label?: string;
    };

export type StudioTrackDropData = {
  type: typeof STUDIO_TRACK_DROP;
  trackId: string;
};

export type StudioCanvasDropData = {
  type: typeof STUDIO_CANVAS_DROP;
};

export type StudioLibraryFolderDropData = {
  type: typeof STUDIO_LIBRARY_FOLDER_DROP;
  folderId: string | null;
};

export function isStudioAssetDrag(
  source: Pick<ElementDragPayload, "data">,
): source is ElementDragPayload & { data: StudioAssetDragData } {
  return source.data.type === STUDIO_ASSET_DRAG;
}

export function isStudioClipDrag(
  source: Pick<ElementDragPayload, "data">,
): source is ElementDragPayload & { data: StudioClipDragData } {
  return source.data.type === STUDIO_CLIP_DRAG;
}

export function isStudioCanvasDrag(
  source: Pick<ElementDragPayload, "data">,
): source is ElementDragPayload & { data: StudioCanvasDragData } {
  return source.data.type === STUDIO_CANVAS_DRAG;
}

export function isStudioCatalogElementDrag(
  source: Pick<ElementDragPayload, "data">,
): source is ElementDragPayload & { data: StudioCatalogElementDragData } {
  return source.data.type === STUDIO_CATALOG_ELEMENT_DRAG;
}

export function isStudioTrackDrop(
  data: Record<string, unknown>,
): data is StudioTrackDropData {
  return data.type === STUDIO_TRACK_DROP && typeof data.trackId === "string";
}
