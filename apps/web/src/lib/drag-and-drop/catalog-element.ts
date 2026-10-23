import { createId, FONT_FAMILIES, type CanvasElement } from "@video-studio/core";
import type { StudioCatalogElementDragData } from "@/lib/drag-and-drop/types";

export function catalogElementToCanvas(
  data: StudioCatalogElementDragData,
  opts: {
    start: number;
    duration?: number;
    x: number;
    y: number;
    zIndex: number;
  },
): CanvasElement {
  const start = Math.max(0, opts.start);
  const duration = opts.duration ?? 10;
  const base = {
    id: createId(),
    x: opts.x,
    y: opts.y,
    rotation: 0,
    opacity: 1,
    zIndex: opts.zIndex,
    visible: true as const,
    locked: false,
    start,
    duration,
  };

  if (data.kind === "image") {
    return {
      ...base,
      type: "image",
      category: data.category,
      imagePath: data.imagePath,
      width: 18,
      height: 18,
    };
  }
  if (data.kind === "svg") {
    return {
      ...base,
      type: "svg",
      category: data.category,
      svgId: data.svgId,
      color: "#ffffff",
      width: 12,
      height: 12,
    };
  }
  return {
    ...base,
    type: "text",
    content: data.content,
    fontSize: data.fontSize,
    fontFamily: FONT_FAMILIES[0],
    fontWeight: data.fontWeight,
    color: "#ffffff",
    width: 50,
    height: 12,
  };
}
