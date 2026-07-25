"use client";

import { useRef } from "react";
import {
  compositionDuration,
  elementTimelineBounds,
  frameSnap,
  type CanvasElement,
} from "@video-studio/core";
import { getStudio, useProjectStore } from "@/stores/project-store";

function elementLabel(el: CanvasElement): string {
  if (el.type === "text") return el.content.trim() || "Texto";
  if (el.type === "svg") return el.svgId || "Forma";
  const parts = el.imagePath.split("/");
  return parts[parts.length - 1] || "Imagen";
}

type Props = {
  widthPx: number;
  timelineZoom: number;
};

export function TimelineElementsLane({ widthPx, timelineZoom }: Props) {
  const project = useProjectStore((s) => s.project);
  const studio = getStudio(project);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const selectedElementId = studio.selectedElementId;
  const compDur = compositionDuration(project);

  if (!project || studio.canvasElements.length === 0) return null;

  function startMove(el: CanvasElement, e: React.PointerEvent) {
    if (e.button !== 0) return;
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

  function startTrim(
    el: CanvasElement,
    edge: "in" | "out",
    e: React.PointerEvent,
  ) {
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
      aria-label="Pista de elementos"
    >
      {studio.canvasElements.map((el) => {
        const { start, duration } = elementTimelineBounds(el, compDur);
        const selected = selectedElementId === el.id;
        const w = Math.max(16, duration * timelineZoom);
        return (
          <div
            key={el.id}
            role="button"
            tabIndex={0}
            title={elementLabel(el)}
            onClick={(e) => {
              e.stopPropagation();
              selectCanvasElement(el.id);
            }}
            onPointerDown={(e) => startMove(el, e)}
            className={`absolute top-1 flex h-7 cursor-grab items-center overflow-hidden rounded px-1.5 text-base text-white active:cursor-grabbing ${
              selected
                ? "bg-violet-500 ring-2 ring-white/80"
                : "bg-violet-500/80 hover:bg-violet-500"
            }`}
            style={{ left: start * timelineZoom, width: w }}
          >
            <span
              className="absolute inset-y-0 left-0 z-[1] w-1.5 cursor-ew-resize hover:bg-white/40"
              onPointerDown={(e) => startTrim(el, "in", e)}
              aria-hidden
            />
            <span className="pointer-events-none truncate pl-1 pr-1">
              {elementLabel(el)}
            </span>
            <span
              className="absolute inset-y-0 right-0 z-[1] w-1.5 cursor-ew-resize hover:bg-white/40"
              onPointerDown={(e) => startTrim(el, "out", e)}
              aria-hidden
            />
          </div>
        );
      })}
    </div>
  );
}
