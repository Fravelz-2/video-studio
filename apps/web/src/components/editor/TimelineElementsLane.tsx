"use client";

import type { CSSProperties } from "react";
import {
  compositionDuration,
  elementTimelineBounds,
  frameSnap,
  type CanvasElement,
} from "@video-studio/core";
import { withStudioMediaToken } from "@/lib/media-url";
import {
  TIMELINE_ELEMENT_CLIP_H,
  TIMELINE_ELEMENT_ROW_H,
  TIMELINE_CLIP_TOP,
} from "@/lib/timeline-layout";
import { getStudio, useProjectStore } from "@/stores/project-store";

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
  return [...elements].sort((a, b) => b.zIndex - a.zIndex || a.id.localeCompare(b.id));
}

function elementPreviewStyle(el: CanvasElement): CSSProperties {
  if (el.type === "image") {
    const src = withStudioMediaToken(el.imagePath);
    return {
      backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.55), rgba(0,0,0,0.15)), url(${src})`,
      backgroundSize: "auto 100%",
      backgroundRepeat: "repeat-x",
      backgroundPosition: "left center",
    };
  }
  if (el.type === "text") {
    // Flat violet so text lanes read clearly (not the caption fill color).
    return { backgroundColor: "#7c3aed" };
  }
  // svg / shapes
  return {
    background:
      "linear-gradient(135deg, rgba(139,92,246,0.95), rgba(91,33,182,0.75))",
  };
}

type LaneProps = {
  el: CanvasElement;
  widthPx: number;
  timelineZoom: number;
  compDur: number;
};

function ElementLaneRow({ el, widthPx, timelineZoom, compDur }: LaneProps) {
  const project = useProjectStore((s) => s.project);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const activeTool = useProjectStore((s) => s.activeTool);
  const splitAtTime = useProjectStore((s) => s.splitAtTime);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const selectedElementId = getStudio(project).selectedElementId;
  const selected = selectedElementId === el.id;
  const { start, duration } = elementTimelineBounds(el, compDur);
  const w = Math.max(16, duration * timelineZoom);

  function startMove(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (activeTool === "razor") return;
    if (
      activeTool === "multi" &&
      (e.shiftKey || e.metaKey || e.ctrlKey)
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    selectCanvasElement(el.id);
    beginGesture();
    const startX = e.clientX;
    const origStart = elementTimelineBounds(el, compDur).start;
    const fps = project!.fps || 30;

    function onMove(ev: PointerEvent) {
      const dt = (ev.clientX - startX) / timelineZoom;
      const next = Math.max(0, frameSnap(origStart + dt, fps));
      updateCanvasElement(el.id, { start: next });
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      endGesture();
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startTrim(edge: "in" | "out", e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    selectCanvasElement(el.id);
    beginGesture();
    const startX = e.clientX;
    const bounds = elementTimelineBounds(el, compDur);
    const fps = project!.fps || 30;

    function onMove(ev: PointerEvent) {
      const dt = (ev.clientX - startX) / timelineZoom;
      if (edge === "in") {
        const nextStart = Math.max(
          0,
          Math.min(
            bounds.start + bounds.duration - 0.1,
            frameSnap(bounds.start + dt, fps),
          ),
        );
        const nextDur = bounds.start + bounds.duration - nextStart;
        updateCanvasElement(el.id, { start: nextStart, duration: nextDur });
      } else {
        const nextDur = Math.max(0.1, frameSnap(bounds.duration + dt, fps));
        updateCanvasElement(el.id, { duration: nextDur });
      }
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      endGesture();
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  return (
    <div
      className="relative mb-px bg-panel"
      style={{ width: widthPx, height: TIMELINE_ELEMENT_ROW_H }}
      aria-label={`Pista elemento: ${elementLabel(el)}`}
    >
      <div
        role="button"
        tabIndex={0}
        title={elementLabel(el)}
        onClick={(e) => {
          e.stopPropagation();
          if (activeTool === "razor") return;
          if (activeTool === "multi") {
            if (e.shiftKey || e.metaKey || e.ctrlKey) {
              selectCanvasElement(el.id);
              return;
            }
          }
          selectCanvasElement(el.id);
        }}
        onPointerDown={(e) => {
          if (activeTool === "razor" && e.button === 0) {
            e.preventDefault();
            e.stopPropagation();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const x = Math.max(0, e.clientX - rect.left);
            const t = start + x / timelineZoom;
            setPlayhead(t);
            splitAtTime(t, { elementId: el.id, allowMidpoint: false });
            return;
          }
          startMove(e);
        }}
        className={`absolute flex items-end overflow-hidden rounded text-base text-white ${
          activeTool === "razor"
            ? "cursor-col-resize"
            : "cursor-grab active:cursor-grabbing"
        } ${
          selected
            ? "ring-2 ring-white/80 ring-offset-1 ring-offset-panel"
            : "hover:brightness-110"
        }`}
        style={{
          left: start * timelineZoom,
          width: w,
          top: TIMELINE_CLIP_TOP,
          height: TIMELINE_ELEMENT_CLIP_H,
          ...elementPreviewStyle(el),
        }}
      >
        {selected && activeTool !== "razor" ? (
          <span
            className="absolute inset-y-0 left-0 z-[1] w-1.5 cursor-ew-resize hover:bg-white/40"
            onPointerDown={(e) => startTrim("in", e)}
            aria-hidden
          />
        ) : null}
        <span className="pointer-events-none relative z-[1] w-full truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-[11px] font-medium drop-shadow">
          {elementLabel(el)}
        </span>
        {selected && activeTool !== "razor" ? (
          <span
            className="absolute inset-y-0 right-0 z-[1] w-1.5 cursor-ew-resize hover:bg-white/40"
            onPointerDown={(e) => startTrim("out", e)}
            aria-hidden
          />
        ) : null}
      </div>
    </div>
  );
}

type Props = {
  widthPx: number;
  timelineZoom: number;
};

export function TimelineElementsLane({ widthPx, timelineZoom }: Props) {
  const project = useProjectStore((s) => s.project);
  const studio = getStudio(project);
  const compDur = compositionDuration(project);

  if (!project || studio.canvasElements.length === 0) return null;

  const lanes = sortedElementLanes(studio.canvasElements);

  return (
    <div className="flex flex-col">
      {lanes.map((el) => (
        <ElementLaneRow
          key={el.id}
          el={el}
          widthPx={widthPx}
          timelineZoom={timelineZoom}
          compDur={compDur}
        />
      ))}
    </div>
  );
}
