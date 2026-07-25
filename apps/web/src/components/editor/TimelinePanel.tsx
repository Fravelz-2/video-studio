"use client";

import { useMemo, useRef, useState } from "react";
import {
  IconBookmark,
  IconEye,
  IconEyeOff,
  IconLayers2,
  IconLock,
  IconLockOpen,
  IconRedo2,
  IconScissors,
  IconSplit,
  IconTrash2,
  IconUndo2,
} from "@/components/icons";
import { TimelineTrackLane } from "@/components/editor/TimelineTrackLane";
import { useProjectStore } from "@/stores/project-store";
import { compositionDuration } from "@video-studio/core";

function formatRuler(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TimelinePanel() {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const timelineZoom = useProjectStore((s) => s.timelineZoom);
  const setTimelineZoom = useProjectStore((s) => s.setTimelineZoom);
  const timelineHeight = useProjectStore((s) => s.timelineHeight);
  const setTimelineHeight = useProjectStore((s) => s.setTimelineHeight);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const past = useProjectStore((s) => s.past);
  const future = useProjectStore((s) => s.future);
  const splitAtPlayhead = useProjectStore((s) => s.splitAtPlayhead);
  const addMarkerAtPlayhead = useProjectStore((s) => s.addMarkerAtPlayhead);
  const setTrackFlags = useProjectStore((s) => s.setTrackFlags);
  const activeTool = useProjectStore((s) => s.activeTool);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const deleteContextual = useProjectStore((s) => s.deleteContextual);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);

  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const startY = e.clientY;
    const startH = timelineHeight;

    function onMove(ev: PointerEvent) {
      const dy = startY - ev.clientY;
      setTimelineHeight(startH + dy);
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    }
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const duration = useMemo(() => {
    const base = compositionDuration(project);
    return Math.max(base, Math.ceil(base / 10) * 10);
  }, [project]);

  const widthPx = duration * timelineZoom;
  const ticks = useMemo(() => {
    const step = timelineZoom >= 60 ? 1 : timelineZoom >= 30 ? 2 : 5;
    const out: number[] = [];
    for (let t = 0; t <= duration; t += step) out.push(t);
    return out;
  }, [duration, timelineZoom]);

  if (!project) return null;

  return (
    <div
      className="relative flex shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel"
      style={{ height: timelineHeight }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Redimensionar altura del timeline"
        title="Redimensionar timeline"
        onPointerDown={startResize}
        className="absolute inset-x-0 top-0 z-20 flex h-2 cursor-ns-resize items-center justify-center hover:bg-accent/20"
      >
        <span className="pointer-events-none h-0.5 w-10 rounded-full bg-border" aria-hidden />
      </div>
      <div className="mb-[var(--layout-gap)] mt-1 flex h-9 shrink-0 items-center gap-1.5 rounded-t-[var(--panel-radius)] bg-panel-elevated px-2">
        <button
          type="button"
          title="Deshacer"
          disabled={past.length === 0}
          aria-disabled={past.length === 0}
          onClick={() => undo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-30"
        >
          <IconUndo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Rehacer"
          disabled={future.length === 0}
          aria-disabled={future.length === 0}
          onClick={() => redo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-30"
        >
          <IconRedo2 className="h-4 w-4" />
        </button>
        <span className="mx-1 h-4 w-px bg-border" />
        <button
          type="button"
          title="Seleccionar (V)"
          onClick={() => setActiveTool("select")}
          className={`rounded p-1.5 hover:bg-panel-elevated ${
            activeTool === "select"
              ? "bg-accent-soft text-accent"
              : "text-muted hover:text-foreground"
          }`}
        >
          <IconLayers2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Razor (B)"
          onClick={() => setActiveTool("razor")}
          className={`rounded p-1.5 hover:bg-panel-elevated ${
            activeTool === "razor"
              ? "bg-accent-soft text-accent"
              : "text-muted hover:text-foreground"
          }`}
        >
          <IconScissors className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Cortar en playhead (S)"
          onClick={() => splitAtPlayhead()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconSplit className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Eliminar (Delete)"
          onClick={() => deleteContextual()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconTrash2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Marcador (M)"
          onClick={() => addMarkerAtPlayhead()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconBookmark className="h-4 w-4" />
        </button>
        <div className="ml-auto flex items-center gap-2 pr-1">
          <span className="text-base text-muted">Zoom</span>
          <input
            type="range"
            min={8}
            max={120}
            value={timelineZoom}
            onChange={(e) => setTimelineZoom(Number(e.target.value))}
            className="studio-slider w-28"
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)]">
        <div className="w-36 shrink-0">
          <div className="mb-[var(--layout-gap)] h-6 bg-panel-elevated" />
          {project.tracks.map((track) => (
            <div
              key={track.id}
              className="mb-px flex h-10 items-center gap-1 bg-panel px-2"
            >
              <button
                type="button"
                title={track.hidden ? "Mostrar" : "Ocultar"}
                onClick={() =>
                  setTrackFlags(track.id, { hidden: !track.hidden })
                }
                className="rounded p-0.5 text-muted hover:text-foreground"
              >
                {track.hidden ? (
                  <IconEyeOff className="h-3.5 w-3.5" />
                ) : (
                  <IconEye className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                title={track.locked ? "Desbloquear" : "Bloquear"}
                onClick={() =>
                  setTrackFlags(track.id, { locked: !track.locked })
                }
                className="rounded p-0.5 text-muted hover:text-foreground"
              >
                {track.locked ? (
                  <IconLock className="h-3.5 w-3.5" />
                ) : (
                  <IconLockOpen className="h-3.5 w-3.5" />
                )}
              </button>
              <span className="truncate text-base text-muted">{track.name}</span>
            </div>
          ))}
        </div>

        <div
          ref={scrollRef}
          className="min-w-0 flex-1 overflow-auto"
          onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        >
          <div style={{ width: widthPx, minWidth: "100%" }}>
            <div
              className="relative mb-[var(--layout-gap)] h-6 cursor-pointer bg-panel-elevated"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x =
                  e.clientX - rect.left + (scrollRef.current?.scrollLeft ?? 0);
                setPlayhead(Math.max(0, x / timelineZoom));
              }}
            >
              {ticks.map((t) => (
                <span
                  key={t}
                  className="absolute top-0 h-full border-l border-black/40 pl-0.5 font-mono text-base text-muted"
                  style={{ left: t * timelineZoom }}
                >
                  {formatRuler(t)}
                </span>
              ))}
              {project.markers
                .filter((m) => m.label !== "__color")
                .map((m) => (
                  <span
                    key={m.id}
                    title={m.label}
                    className="absolute top-0 z-[1] h-full w-0.5 bg-accent"
                    style={{ left: m.time * timelineZoom }}
                  />
                ))}
            </div>

            <div className="relative">
              {project.tracks.map((track, ti) => (
                <TimelineTrackLane
                  key={track.id}
                  track={track}
                  trackIndex={ti}
                  widthPx={widthPx}
                  timelineZoom={timelineZoom}
                  scrollLeft={scrollLeft}
                />
              ))}

              <div
                className="pointer-events-none absolute top-0 z-10 w-px bg-accent"
                style={{
                  left: playhead * timelineZoom,
                  height: project.tracks.length * 40,
                }}
              >
                <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-accent" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
