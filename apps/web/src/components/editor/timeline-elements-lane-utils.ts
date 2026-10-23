import type { CanvasElement } from "@video-studio/core";

export function elementLabel(el: CanvasElement): string {
  if (el.type === "text") {
    const t = el.content.trim().replace(/\s+/g, " ");
    return t.length > 28 ? `${t.slice(0, 28)}…` : t || "Texto";
  }
  if (el.type === "svg") return el.svgId || "Forma";
  const parts = el.imagePath.split("/");
  return parts[parts.length - 1] || "Imagen";
}

/** One timeline row per canvas element (top = higher zIndex). */
export function sortedElementLanes(
  elements: CanvasElement[],
): CanvasElement[] {
  return [...elements].sort(
    (a, b) => b.zIndex - a.zIndex || a.id.localeCompare(b.id),
  );
}
