"use client";

import {
  compositionDuration,
  elementTimelineBounds,
  frameSnap,
  type CanvasElement,
} from "@video-studio/core";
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
      style={{ width: widthPx, height: 36 }}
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
              // Element lanes are single-select; modifiers only select this element.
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
        className={`absolute top-1 flex h-7 items-center overflow-hidden rounded px-1.5 text-base text-white ${
          activeTool === "razor"
            ? "cursor-col-resize"
            : "cursor-grab active:cursor-grabbing"
        } ${
          selected
            ? "bg-violet-500 ring-2 ring-white/80"
            : "bg-violet-500/80 hover:bg-violet-500"
        }`}
        style={{ left: start * timelineZoom, width: w }}
      >
        {selected && activeTool !== "razor" ? (
          <span
            className="absolute inset-y-0 left-0 z-[1] w-1.5 cursor-ew-resize hover:bg-white/40"
            onPointerDown={(e) => startTrim("in", e)}
            aria-hidden
          />
        ) : null}
        <span className="pointer-events-none truncate pl-1 pr-1">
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
