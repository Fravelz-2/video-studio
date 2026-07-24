"use client";

import { useMemo } from "react";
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
import { useProjectStore } from "@/stores/project-store";

function formatRuler(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function clipColor(trackType: string, index: number): string {
  if (trackType === "audio") return index % 2 === 0 ? "bg-audio/80" : "bg-accent/70";
  if (trackType === "overlay") return "bg-accent/80";
  return "bg-accent-soft";
}

export function TimelinePanel() {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectClip = useProjectStore((s) => s.selectClip);
  const timelineZoom = useProjectStore((s) => s.timelineZoom);
  const setTimelineZoom = useProjectStore((s) => s.setTimelineZoom);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const splitAtPlayhead = useProjectStore((s) => s.splitAtPlayhead);
  const addMarkerAtPlayhead = useProjectStore((s) => s.addMarkerAtPlayhead);
  const setTrackFlags = useProjectStore((s) => s.setTrackFlags);
  const activeTool = useProjectStore((s) => s.activeTool);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const deleteContextual = useProjectStore((s) => s.deleteContextual);

  const duration = useMemo(() => {
    if (!project) return 40;
    let max = 40;
    for (const t of project.tracks) {
      for (const c of t.clips) {
        max = Math.max(max, c.start + c.duration);
      }
    }
    return Math.max(40, Math.ceil(max / 10) * 10);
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
    <div className="flex h-[220px] shrink-0 flex-col bg-panel">
      <div className="mb-[var(--layout-gap)] flex h-9 items-center gap-1 bg-panel-elevated px-2">
        <button
          type="button"
          title="Deshacer"
          onClick={() => undo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconUndo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Rehacer"
          onClick={() => redo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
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
          <span className="text-[10px] text-muted">Zoom</span>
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
              <span className="truncate text-[10px] text-muted">{track.name}</span>
            </div>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-auto">
          <div style={{ width: widthPx, minWidth: "100%" }}>
            <div
              className="relative mb-[var(--layout-gap)] h-6 cursor-pointer bg-panel-elevated"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - rect.left + e.currentTarget.parentElement!.parentElement!.scrollLeft;
                setPlayhead(Math.max(0, x / timelineZoom));
              }}
            >
              {ticks.map((t) => (
                <span
                  key={t}
                  className="absolute top-0 h-full border-l border-black/40 pl-0.5 font-mono text-[9px] text-muted"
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
              {project.tracks.map((track, ti) => {
                const sorted = [...track.clips].sort((a, b) => a.start - b.start);
                return (
                  <div
                    key={track.id}
                    className={`relative mb-px h-10 ${
                      track.hidden ? "opacity-40" : ""
                    }`}
                    style={{ width: widthPx }}
                  >
                    {sorted.map((clip, ci) => {
                      const next = sorted[ci + 1];
                      const adjacent =
                        next &&
                        Math.abs(next.start - (clip.start + clip.duration)) < 0.05;
                      return (
                        <div key={clip.id}>
                          <button
                            type="button"
                            disabled={track.locked}
                            onClick={() => {
                              selectClip(clip.id);
                              if (activeTool === "razor") {
                                splitAtPlayhead();
                              }
                            }}
                            className={`absolute top-1 h-8 overflow-hidden rounded px-1.5 text-left text-[10px] ${clipColor(
                              track.type,
                              ti,
                            )} ${
                              selectedClipId === clip.id
                                ? "ring-2 ring-accent ring-offset-1 ring-offset-panel"
                                : ""
                            }`}
                            style={{
                              left: clip.start * timelineZoom,
                              width: Math.max(16, clip.duration * timelineZoom),
                            }}
                            title={clip.label ?? clip.id}
                          >
                            <span className="block truncate">
                              {clip.label ?? clip.id.slice(0, 8)}
                            </span>
                            {track.type === "audio" ? (
                              <span className="mt-0.5 block h-2 w-full rounded-sm bg-white/20" />
                            ) : null}
                          </button>
                          {adjacent ? (
                            <span
                              className="absolute top-2 z-[1] text-white/80"
                              style={{
                                left:
                                  (clip.start + clip.duration) * timelineZoom - 8,
                              }}
                            >
                              <IconLayers2 className="h-3 w-3" />
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                );
              })}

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
