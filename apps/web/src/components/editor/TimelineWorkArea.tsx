"use client";

import { frameSnap } from "@video-studio/core";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  duration: number;
  timelineZoom: number;
  fps: number;
};

/**
 * Resizable in/out bar above the timeline ruler.
 * Drag body to move; drag edges to trim; used for range export.
 */
export function TimelineWorkArea({ duration, timelineZoom, fps }: Props) {
  const workArea = useProjectStore((s) => s.workArea);
  const setWorkArea = useProjectStore((s) => s.setWorkArea);
  const clearWorkArea = useProjectStore((s) => s.clearWorkArea);
  const openExportModal = useProjectStore((s) => s.openExportModal);

  function createAt(clientX: number, target: HTMLElement) {
    const x = clientX - target.getBoundingClientRect().left;
    const t = Math.max(0, Math.min(duration, x / timelineZoom));
    const len = Math.min(duration, Math.max(2, duration * 0.2));
    let start = frameSnap(Math.max(0, t - len / 2), fps);
    let end = frameSnap(Math.min(duration, start + len), fps);
    if (end - start < 0.1) {
      start = Math.max(0, duration - 0.1);
      end = duration;
    }
    setWorkArea({ start, end });
  }

  function startDrag(
    mode: "move" | "in" | "out",
    e: React.PointerEvent,
  ) {
    if (e.button !== 0 || !workArea) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const orig = { ...workArea };

    function onMove(ev: PointerEvent) {
      const dt = (ev.clientX - startX) / timelineZoom;
      if (mode === "move") {
        const len = orig.end - orig.start;
        let start = frameSnap(orig.start + dt, fps);
        start = Math.max(0, Math.min(Math.max(0, duration - len), start));
        setWorkArea({ start, end: start + len });
      } else if (mode === "in") {
        const start = frameSnap(
          Math.max(0, Math.min(orig.end - 0.1, orig.start + dt)),
          fps,
        );
        setWorkArea({ start, end: orig.end });
      } else {
        const end = frameSnap(
          Math.max(orig.start + 0.1, Math.min(duration, orig.end + dt)),
          fps,
        );
        setWorkArea({ start: orig.start, end });
      }
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const area = workArea;
  const left = area ? area.start * timelineZoom : 0;
  const width = area ? Math.max(8, (area.end - area.start) * timelineZoom) : 0;

  function activateCreate(e: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>) {
    if (workArea) return;
    if (
      "target" in e &&
      (e.target as HTMLElement).closest("button")
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX =
      "clientX" in e ? e.clientX : rect.left + rect.width / 2;
    createAt(clientX, e.currentTarget);
  }

  return (
    <div
      className="relative mb-0.5 h-4 bg-panel-elevated/80"
      role={area ? undefined : "button"}
      tabIndex={area ? -1 : 0}
      aria-label={area ? undefined : "Marcar rango de exportación"}
      onDoubleClick={(e) => {
        if (workArea) return;
        createAt(e.clientX, e.currentTarget);
      }}
      title={
        area
          ? undefined
          : "Clic para marcar un rango de exportación"
      }
      onClick={area ? undefined : activateCreate}
      onKeyDown={
        area
          ? undefined
          : (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                activateCreate(e);
              }
            }
      }
    >
      {!area ? (
        <span className="pointer-events-none sticky left-2 top-0 inline-flex h-full items-center text-[10px] text-muted">
          + Rango de exportación
        </span>
      ) : (
        <>
          <div
            className="absolute top-0.5 h-3 cursor-grab rounded-sm bg-accent/35 ring-1 ring-accent/70 active:cursor-grabbing"
            style={{ left, width }}
            onPointerDown={(e) => startDrag("move", e)}
            title={`${area.start.toFixed(2)}s → ${area.end.toFixed(2)}s`}
          >
            <span
              className="absolute inset-y-0 left-0 z-[1] w-1.5 cursor-ew-resize rounded-l-sm bg-accent hover:bg-accent-hover"
              onPointerDown={(e) => startDrag("in", e)}
              aria-label="Inicio del rango"
            />
            <span
              className="absolute inset-y-0 right-0 z-[1] w-1.5 cursor-ew-resize rounded-r-sm bg-accent hover:bg-accent-hover"
              onPointerDown={(e) => startDrag("out", e)}
              aria-label="Fin del rango"
            />
          </div>
          <div
            className="absolute top-0 flex h-full items-center gap-0.5"
            style={{ left: left + width + 4 }}
          >
            <button
              type="button"
              className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-white hover:bg-accent-hover"
              title="Exportar solo este rango"
              onClick={(e) => {
                e.stopPropagation();
                openExportModal();
              }}
            >
              Exportar clip
            </button>
            <button
              type="button"
              className="rounded px-1 text-[10px] text-muted hover:bg-panel hover:text-foreground"
              title="Quitar rango"
              onClick={(e) => {
                e.stopPropagation();
                clearWorkArea();
              }}
            >
              ✕
            </button>
          </div>
        </>
      )}
    </div>
  );
}
