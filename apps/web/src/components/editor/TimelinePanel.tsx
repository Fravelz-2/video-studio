"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  IconBookmark,
  IconEllipsis,
  IconEye,
  IconEyeOff,
  IconFilm,
  IconLayers2,
  IconLock,
  IconLockOpen,
  IconMagnet,
  IconMousePointer,
  IconMusic,
  IconPlus,
  IconRedo2,
  IconScissors,
  IconSplit,
  IconSquareDashedMousePointer,
  IconTrash2,
  IconUndo2,
} from "@/components/icons";
import { TimelineElementsLane } from "@/components/editor/TimelineElementsLane";
import {
  elementLabel,
  sortedElementLanes,
} from "@/components/editor/timeline-elements-lane-utils";
import { TimelineTrackLane } from "@/components/editor/TimelineTrackLane";
import { TimelineWorkArea } from "@/components/editor/TimelineWorkArea";
import { EditableNumber } from "@/components/editor/EditableNumber";
import { useThrottledPlayhead } from "@/hooks/useThrottledPlayhead";
import {
  getMarkerAtPlayhead,
  getStudio,
  useProjectStore,
} from "@/stores/project-store";
import {
  TIMELINE_ELEMENT_ROW_H,
  TIMELINE_TRACK_ROW_H,
} from "@/lib/timeline-layout";
import {
  collectSnapTargets,
  compositionDuration,
  frameSnap,
  hasTimelineClips,
  MIN_TIMELINE_DURATION_SEC,
  pxThresholdToSec,
  snapTime,
} from "@video-studio/core";

function formatRuler(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TimelinePanel() {
  const project = useProjectStore((s) => s.project);
  const playhead = useThrottledPlayhead(20);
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
  const removeMarkerAtPlayhead = useProjectStore((s) => s.removeMarkerAtPlayhead);
  const setTrackFlags = useProjectStore((s) => s.setTrackFlags);
  const addTrack = useProjectStore((s) => s.addTrack);
  const activeTool = useProjectStore((s) => s.activeTool);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const deleteContextual = useProjectStore((s) => s.deleteContextual);
  const snapEnabled = useProjectStore((s) => s.snapEnabled);
  const toggleSnap = useProjectStore((s) => s.toggleSnap);
  const setSnapEnabled = useProjectStore((s) => s.setSnapEnabled);
  const dropCaret = useProjectStore((s) => s.dropCaret);
  const setTimelineDurationSec = useProjectStore(
    (s) => s.setTimelineDurationSec,
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const timelineBodyRef = useRef<HTMLDivElement>(null);
  const playheadNeedleRef = useRef<HTMLDivElement>(null);
  const timelineZoomRef = useRef(timelineZoom);
  const scrubbingRef = useRef(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [razorHoverSecRaw, setRazorHoverSec] = useState<number | null>(null);
  const razorHoverSec = activeTool === "razor" ? razorHoverSecRaw : null;

  useLayoutEffect(() => {
    timelineZoomRef.current = timelineZoom;
  }, [timelineZoom]);

  useEffect(() => {
    try {
      const v = window.localStorage.getItem("vs.timeline.snap");
      if (v === null) return;
      setSnapEnabled(v !== "0" && v !== "false");
    } catch {
      /* ignore */
    }
  }, [setSnapEnabled]);

  // Move the needle via DOM so full-rate playhead doesn't re-render the timeline tree.
  useEffect(() => {
    const apply = (t: number) => {
      const el = playheadNeedleRef.current;
      if (!el) return;
      el.style.left = `${t * timelineZoomRef.current}px`;
      el.setAttribute("aria-valuenow", String(t));
      el.setAttribute("aria-valuetext", `${Math.floor(t)}s`);
    };
    apply(useProjectStore.getState().playhead);
    return useProjectStore.subscribe((state, prev) => {
      if (state.playhead !== prev.playhead) apply(state.playhead);
    });
  }, []);

  useEffect(() => {
    const el = playheadNeedleRef.current;
    if (!el) return;
    el.style.left = `${useProjectStore.getState().playhead * timelineZoom}px`;
  }, [timelineZoom]);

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
    // Pad ruler a bit past the last clip for easier editing room.
    return Math.max(base + 2, Math.ceil(base / 5) * 5);
  }, [project]);

  const widthPx = duration * timelineZoom;
  const ticks = useMemo(() => {
    const step = timelineZoom >= 60 ? 1 : timelineZoom >= 30 ? 2 : 5;
    const out: number[] = [];
    for (let t = 0; t <= duration; t += step) out.push(t);
    return out;
  }, [duration, timelineZoom]);

  const caretTrackIndex = dropCaret
    ? project?.tracks.findIndex((t) => t.id === dropCaret.trackId) ?? -1
    : -1;

  function clientXToTime(clientX: number): number {
    const body = timelineBodyRef.current;
    if (!body) return 0;
    const x = clientX - body.getBoundingClientRect().left;
    return Math.max(0, Math.min(duration, x / timelineZoom));
  }

  function scrubToClientX(clientX: number) {
    const fps = project?.fps ?? 30;
    let t = frameSnap(clientXToTime(clientX), fps);
    if (project) {
      // Markers always magnetize the playhead; clip edges join when imán is on.
      const threshold = pxThresholdToSec(timelineZoom, 12);
      const markerTargets = project.markers.flatMap((m) =>
        m.label === "__color"
          ? []
          : [{ time: Math.max(0, m.time), kind: "marker" as const }],
      );
      const targets = snapEnabled
        ? collectSnapTargets(project).filter((x) => x.kind !== "playhead")
        : markerTargets;
      const snapped = snapTime(t, targets, threshold);
      if (snapped.snapped) t = frameSnap(snapped.time, fps);
    }
    useProjectStore.setState({ playing: false, playbackRate: 1 });
    setPlayhead(t);
  }

  function startPlayheadScrub(e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    scrubbingRef.current = true;
    scrubToClientX(e.clientX);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    function onMove(ev: PointerEvent) {
      if (!scrubbingRef.current) return;
      scrubToClientX(ev.clientX);
    }
    function onUp() {
      scrubbingRef.current = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  if (!project) return null;

  const studio = getStudio(project);
  const elementLanes = sortedElementLanes(studio.canvasElements);
  const hasElements = elementLanes.length > 0;
  const ELEMENT_ROW_H = TIMELINE_ELEMENT_ROW_H;
  const TRACK_ROW_H = TIMELINE_TRACK_ROW_H;
  const elementsLaneH = elementLanes.length * ELEMENT_ROW_H;
  const tracksH = project.tracks.length * TRACK_ROW_H + elementsLaneH;
  const markerAtPlayhead = getMarkerAtPlayhead(project, playhead);
  const compositionDur = compositionDuration(project);

  return (
    <div
      className="relative flex max-h-[35dvh] shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel lg:max-h-none"
      data-studio-region="timeline"
      style={{ height: timelineHeight }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Redimensionar altura del timeline"
        title="Redimensionar timeline"
        onPointerDown={startResize}
        className="absolute inset-x-0 top-0 z-20 hidden h-2 cursor-ns-resize items-center justify-center hover:bg-accent/20 lg:flex"
      >
        <span className="pointer-events-none h-0.5 w-10 rounded-full bg-border" aria-hidden />
      </div>
      <div className="mb-[var(--layout-gap)] mt-1 flex h-11 shrink-0 items-center gap-1 overflow-x-auto rounded-t-[var(--panel-radius)] bg-panel-elevated px-2 lg:h-9 lg:gap-1.5 lg:overflow-visible">
        <button
          type="button"
          title="Deshacer"
          disabled={past.length === 0}
          aria-disabled={past.length === 0}
          onClick={() => undo()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-30 lg:h-auto lg:w-auto lg:rounded lg:p-1.5"
        >
          <IconUndo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Rehacer"
          disabled={future.length === 0}
          aria-disabled={future.length === 0}
          onClick={() => redo()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-30 lg:h-auto lg:w-auto lg:rounded lg:p-1.5"
        >
          <IconRedo2 className="h-4 w-4" />
        </button>
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <button
          type="button"
          title="Seleccionar (V)"
          aria-pressed={activeTool === "select"}
          onClick={() => setActiveTool("select")}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-panel-elevated lg:h-auto lg:w-auto lg:rounded lg:p-1.5 ${
            activeTool === "select"
              ? "bg-accent-soft text-accent"
              : "text-muted hover:text-foreground"
          }`}
        >
          <IconMousePointer className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Razor (B)"
          aria-pressed={activeTool === "razor"}
          onClick={() => setActiveTool("razor")}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-panel-elevated lg:h-auto lg:w-auto lg:rounded lg:p-1.5 ${
            activeTool === "razor"
              ? "bg-accent-soft text-accent"
              : "text-muted hover:text-foreground"
          }`}
        >
          <IconScissors className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Dividir clip(s) seleccionados en el playhead (S)"
          onClick={() => splitAtPlayhead()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground lg:h-auto lg:w-auto lg:rounded lg:p-1.5"
        >
          <IconSplit className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Eliminar (Delete)"
          onClick={() => deleteContextual()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground lg:h-auto lg:w-auto lg:rounded lg:p-1.5"
        >
          <IconTrash2 className="h-4 w-4" />
        </button>
        <div className="relative shrink-0 lg:contents">
          <button
            type="button"
            title="Más herramientas"
            aria-label="Más herramientas del timeline"
            aria-expanded={toolsMenuOpen}
            onClick={() => setToolsMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground lg:hidden"
          >
            <IconEllipsis className="h-4 w-4" />
          </button>
          <div
            className={
              toolsMenuOpen
                ? "absolute left-0 top-full z-30 mt-1 flex flex-col gap-0.5 rounded-md border border-border bg-panel-elevated p-1 shadow-xl lg:static lg:mt-0 lg:flex-row lg:items-center lg:gap-1.5 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
                : "hidden items-center gap-1.5 lg:flex"
            }
          >
            <button
              type="button"
              title="Multi-selección (A): clic=toggle · Ctrl=hasta el final · Shift=misma pista"
              aria-pressed={activeTool === "multi"}
              onClick={() => {
                setActiveTool("multi");
                setToolsMenuOpen(false);
              }}
              className={`flex h-10 items-center gap-2 rounded-md px-2 hover:bg-panel-elevated lg:h-auto lg:w-auto lg:gap-0 lg:rounded lg:p-1.5 ${
                activeTool === "multi"
                  ? "bg-accent-soft text-accent"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <IconSquareDashedMousePointer className="h-4 w-4" />
              <span className="text-xs lg:hidden">Multi</span>
            </button>
            <button
              type="button"
              title="Imán / pegar a bordes"
              aria-pressed={snapEnabled}
              onClick={() => {
                toggleSnap();
                setToolsMenuOpen(false);
              }}
              className={`flex h-10 items-center gap-2 rounded-md px-2 hover:bg-panel-elevated lg:h-auto lg:w-auto lg:gap-0 lg:rounded lg:p-1.5 ${
                snapEnabled
                  ? "bg-accent-soft text-accent"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <IconMagnet className="h-4 w-4" />
              <span className="text-xs lg:hidden">Imán</span>
            </button>
            <button
              type="button"
              title={
                markerAtPlayhead
                  ? "Borrar marcador (M)"
                  : "Crear marcador (M)"
              }
              aria-label={
                markerAtPlayhead ? "Borrar marcador" : "Crear marcador"
              }
              onClick={() => {
                if (markerAtPlayhead) removeMarkerAtPlayhead();
                else addMarkerAtPlayhead();
                setToolsMenuOpen(false);
              }}
              className={`flex h-10 items-center gap-2 rounded-md px-2 hover:bg-panel-elevated lg:h-auto lg:w-auto lg:gap-0 lg:rounded lg:p-1.5 ${
                markerAtPlayhead
                  ? "bg-danger/15 text-danger hover:text-danger"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <IconBookmark className="h-4 w-4" />
              <span className="text-xs lg:hidden">Marcador</span>
            </button>
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 pr-1">
          <span className="hidden text-base text-muted sm:inline">Duración</span>
          <EditableNumber
            value={compositionDur}
            min={MIN_TIMELINE_DURATION_SEC}
            max={3600}
            step={0.1}
            suffix="s"
            display={`${compositionDur.toFixed(1)}s`}
            disabled={hasTimelineClips(project)}
            title={
              hasTimelineClips(project)
                ? "Se ajusta al contenido de la timeline"
                : "Duración de la composición (clic para editar)"
            }
            onChange={(v) => setTimelineDurationSec(v)}
            className="font-mono text-base text-foreground"
          />
          <span className="mx-1 h-4 w-px bg-border" />
          <span className="text-base text-muted">Zoom</span>
          <input
            type="range"
            min={8}
            max={120}
            value={timelineZoom}
            onChange={(e) => setTimelineZoom(Number(e.target.value))}
            aria-label="Zoom del timeline"
            className="studio-slider w-28"
          />
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto"
      >
        <div className="flex min-w-full">
          {/* Gutter scrolls vertically with lanes; sticky on horizontal pan. */}
          <div className="sticky left-0 z-30 w-36 shrink-0 self-start border-r border-border bg-panel">
            <div className="mb-0.5 flex h-4 items-center px-2 text-[10px] text-muted">
              In/Out
            </div>
            <div className="mb-[var(--layout-gap)] h-6 bg-panel-elevated" />
            {hasElements
              ? elementLanes.map((el, i) => (
                  <div
                    key={el.id}
                    className="mb-px flex items-center gap-1 bg-panel px-2"
                    style={{ height: ELEMENT_ROW_H }}
                    title={elementLabel(el)}
                  >
                    <IconLayers2 className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                    <span className="truncate text-base text-muted">
                      E{i + 1} · {elementLabel(el)}
                    </span>
                  </div>
                ))
              : null}
            {project.tracks.map((track) => {
              const TypeIcon =
                track.type === "audio"
                  ? IconMusic
                  : track.type === "overlay"
                    ? IconLayers2
                    : IconFilm;
              return (
                <div
                  key={track.id}
                  className="mb-px flex items-center gap-1 bg-panel px-2"
                  style={{ height: TRACK_ROW_H }}
                >
                  <TypeIcon
                    className="h-3.5 w-3.5 shrink-0 text-muted"
                    aria-hidden
                  />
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
                  <span className="truncate text-base text-muted">
                    {track.name}
                  </span>
                </div>
              );
            })}
            <div className="relative mt-1 px-1 pb-2">
              <button
                type="button"
                title="Agregar pista"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen((v) => !v)}
                className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-border py-1.5 text-base text-muted hover:border-accent hover:text-accent"
              >
                <IconPlus className="h-3.5 w-3.5" />
                Pista
              </button>
              {addMenuOpen ? (
                <div className="absolute left-0 top-full z-20 mt-1 w-full overflow-hidden rounded-md border border-border bg-panel-elevated shadow-lg">
                  {(
                    [
                      {
                        type: "video" as const,
                        label: "Video",
                        Icon: IconFilm,
                      },
                      {
                        type: "overlay" as const,
                        label: "Overlay",
                        Icon: IconLayers2,
                      },
                      {
                        type: "audio" as const,
                        label: "Audio",
                        Icon: IconMusic,
                      },
                    ] as const
                  ).map(({ type, label, Icon }) => (
                    <button
                      key={type}
                      type="button"
                      className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-base text-muted hover:bg-panel hover:text-foreground"
                      onClick={() => {
                        addTrack(type);
                        setAddMenuOpen(false);
                      }}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div
            ref={timelineBodyRef}
            className={`relative min-w-0 flex-1 ${activeTool === "razor" ? "cursor-col-resize" : ""}`}
            style={{ width: widthPx, minWidth: widthPx }}
            onPointerMove={(e) => {
              if (activeTool !== "razor") return;
              const fps = project.fps || 30;
              setRazorHoverSec(frameSnap(clientXToTime(e.clientX), fps));
            }}
            onPointerLeave={() => {
              if (activeTool === "razor") setRazorHoverSec(null);
            }}
          >
            <TimelineWorkArea
              duration={compositionDuration(project)}
              timelineZoom={timelineZoom}
              fps={project.fps}
            />
            <div
              className="relative mb-[var(--layout-gap)] h-6 cursor-col-resize bg-panel-elevated"
              onPointerDown={startPlayheadScrub}
              title="Arrastra para mover el playhead"
            >
              {ticks.map((t) => (
                <span
                  key={t}
                  className="pointer-events-none absolute top-0 h-full border-l border-black/40 pl-0.5 font-mono text-base text-muted"
                  style={{ left: t * timelineZoom }}
                >
                  {formatRuler(t)}
                </span>
              ))}
              {project.markers.flatMap((m) =>
                m.label === "__color"
                  ? []
                  : [
                      <span
                        key={m.id}
                        title={m.label}
                        className="pointer-events-none absolute top-0 z-[1] h-full w-0.5 bg-accent"
                        style={{ left: m.time * timelineZoom }}
                      />,
                    ],
              )}
            </div>

            <div className="relative">
              <TimelineElementsLane
                widthPx={widthPx}
                timelineZoom={timelineZoom}
              />
              {project.tracks.map((track, ti) => (
                <TimelineTrackLane
                  key={track.id}
                  track={track}
                  trackIndex={ti}
                  widthPx={widthPx}
                  timelineZoom={timelineZoom}
                />
              ))}

              {dropCaret && caretTrackIndex >= 0 ? (
                <div
                  className={`pointer-events-none absolute z-[11] w-0.5 ${
                    dropCaret.valid ? "bg-accent" : "bg-danger"
                  }`}
                  style={{
                    left: dropCaret.timeSec * timelineZoom,
                    top: elementsLaneH + caretTrackIndex * TRACK_ROW_H,
                    height: TRACK_ROW_H,
                  }}
                  aria-hidden
                />
              ) : null}
            </div>

            <div
              ref={playheadNeedleRef}
              role="slider"
              tabIndex={0}
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={playhead}
              aria-valuetext={`${Math.floor(playhead)}s`}
              title="Arrastra el playhead"
              onKeyDown={(e) => {
                const fps = project.fps || 30;
                const t = useProjectStore.getState().playhead;
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setPlayhead(frameSnap(Math.max(0, t - 1 / fps), fps));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setPlayhead(
                    frameSnap(Math.min(duration, t + 1 / fps), fps),
                  );
                }
              }}
              className="pointer-events-none absolute top-0 z-20 outline-none focus-visible:ring-1 focus-visible:ring-accent"
              style={{
                left: playhead * timelineZoom,
                height: `calc(1rem + 0.125rem + 1.5rem + var(--layout-gap) + ${tracksH}px)`,
              }}
            >
              {/* Only the ruler head captures pointer — never block track DnD */}
              <span
                className="pointer-events-auto absolute -left-2 top-0 h-6 w-4 cursor-col-resize"
                onPointerDown={startPlayheadScrub}
                aria-hidden
              />
              <span
                className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-accent"
                aria-hidden
              />
              <span
                className="pointer-events-auto absolute left-1/2 top-0 z-[1] flex -translate-x-1/2 cursor-col-resize flex-col items-center"
                onPointerDown={startPlayheadScrub}
                aria-hidden
              >
                <span className="h-3 w-3 rotate-45 rounded-[2px] bg-accent shadow-sm ring-1 ring-white/25" />
                <span className="mt-[-2px] h-1.5 w-0.5 bg-accent" />
              </span>
            </div>

            {activeTool === "razor" && razorHoverSec != null ? (
              <div
                className="pointer-events-none absolute top-0 z-[19]"
                style={{
                  left: razorHoverSec * timelineZoom,
                  height: `calc(1rem + 0.125rem + 1.5rem + var(--layout-gap) + ${tracksH}px)`,
                }}
                aria-hidden
              >
                <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-danger shadow-[0_0_0_1px_rgba(0,0,0,0.25)]" />
                <span className="absolute left-1/2 top-[1.65rem] flex -translate-x-1/2 items-center justify-center rounded-sm bg-danger px-0.5 py-0.5 text-white shadow-sm">
                  <IconScissors className="h-3 w-3" />
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
