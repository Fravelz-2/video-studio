"use client";

import { useRef } from "react";
import type { Clip, Track } from "@video-studio/core";
import {
  collectSnapTargets,
  frameSnap,
  pxThresholdToSec,
  snapTime,
} from "@video-studio/core";
import { useClipDraggable } from "@/lib/drag-and-drop";
import { downloadMediaAsset } from "@/lib/download-media";
import { openStudioContextMenu } from "@/stores/context-menu-store";
import { useProjectStore } from "@/stores/project-store";

function clipColor(trackType: string, index: number): string {
  if (trackType === "audio") return index % 2 === 0 ? "bg-audio/80" : "bg-accent/70";
  if (trackType === "overlay") return "bg-accent/80";
  return "bg-accent-soft";
}

type Props = {
  clip: Clip;
  track: Track;
  trackIndex: number;
  timelineZoom: number;
  selected: boolean;
  adjacent: boolean;
};

export function TimelineClip({
  clip,
  track,
  trackIndex,
  timelineZoom,
  selected,
  adjacent,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const selectClip = useProjectStore((s) => s.selectClip);
  const activeTool = useProjectStore((s) => s.activeTool);
  const splitAtTime = useProjectStore((s) => s.splitAtTime);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const cancelGesture = useProjectStore((s) => s.cancelGesture);
  const trimClipById = useProjectStore((s) => s.trimClipById);
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);
  const enabled =
    !track.locked && (activeTool === "select" || activeTool === "multi");
  const widthPx = Math.max(16, clip.duration * timelineZoom);

  function selectionModeFromEvent(e: {
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
  }): "replace" | "toggle" | "range" | "toEnd" {
    if (activeTool === "multi") {
      if (e.shiftKey) return "range";
      if (e.metaKey || e.ctrlKey) return "toEnd";
      return "toggle";
    }
    if (e.metaKey || e.ctrlKey) return "toggle";
    return "replace";
  }

  useClipDraggable(
    ref,
    {
      clipId: clip.id,
      trackId: track.id,
      widthPx,
      label: clip.label,
    },
    enabled,
    () => {
      const ids = useProjectStore.getState().selectedClipIds;
      if (!ids.includes(clip.id)) {
        selectClip(clip.id);
      }
      beginGesture();
    },
    ({ droppedOnTrack }) => {
      if (!droppedOnTrack) {
        cancelGesture();
      }
    },
  );

  function startTrim(edge: "in" | "out", e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (track.locked || !project) return;
    selectClip(clip.id);
    beginGesture();
    const startX = e.clientX;
    const orig = { ...clip };
    const zoom = timelineZoom;
    const mediaDur =
      assets.find((a) => a.id === clip.assetId)?.probe?.durationSec ?? null;
    const fps = project.fps;

    function onMove(ev: PointerEvent) {
      const dx = (ev.clientX - startX) / zoom;
      const state = useProjectStore.getState();
      const p = state.project;
      if (!p) return;
      const threshold = pxThresholdToSec(zoom, 8);
      const targets = collectSnapTargets(p, {
        playhead: state.playhead,
        excludeClipId: clip.id,
        trackId: track.id,
      });

      if (edge === "in") {
        let nextIn = Math.min(orig.out - 0.05, Math.max(0, orig.in + dx));
        let nextStart = orig.start + (nextIn - orig.in);

        if (mediaDur != null) {
          nextIn = Math.min(nextIn, Math.max(0, mediaDur - 0.05));
          nextStart = orig.start + (nextIn - orig.in);
        }

        if (state.snapEnabled) {
          const snapped = snapTime(nextStart, targets, threshold);
          if (snapped.snapped) {
            nextStart = snapped.time;
            nextIn = orig.in + (nextStart - orig.start);
          }
        }
        nextIn = frameSnap(Math.max(0, Math.min(orig.out - 0.05, nextIn)), fps);
        nextStart = orig.start + (nextIn - orig.in);
        if (nextStart < 0) {
          nextIn = orig.in - orig.start;
          nextStart = 0;
        }
        trimClipById(clip.id, {
          in: nextIn,
          start: nextStart,
          out: orig.out,
        });
      } else {
        let nextOut = Math.max(orig.in + 0.05, orig.out + dx);
        if (mediaDur != null) {
          nextOut = Math.min(nextOut, mediaDur);
        }
        let edgeTime = orig.start + (nextOut - orig.in);
        if (state.snapEnabled) {
          const snapped = snapTime(edgeTime, targets, threshold);
          if (snapped.snapped) {
            edgeTime = snapped.time;
            nextOut = orig.in + (edgeTime - orig.start);
          }
        }
        nextOut = frameSnap(
          Math.max(orig.in + 0.05, nextOut),
          fps,
        );
        if (mediaDur != null) {
          nextOut = Math.min(nextOut, mediaDur);
        }
        trimClipById(clip.id, {
          out: nextOut,
          in: orig.in,
          start: orig.start,
        });
      }
    }
    function onUp() {
      endGesture();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function openMenu(e: React.MouseEvent) {
    e.stopPropagation();
    selectClip(clip.id);
    const asset = assets.find((a) => a.id === clip.assetId);
    const items = [
      {
        id: "select",
        label: "Seleccionar clip",
        onSelect: () => selectClip(clip.id),
      },
      {
        id: "split",
        label: "Dividir en playhead",
        hint: "Si el playhead está sobre el clip",
        onSelect: () => {
          const { playhead, splitAtTime } = useProjectStore.getState();
          if (playhead > clip.start && playhead < clip.start + clip.duration) {
            splitAtTime(playhead);
          }
        },
      },
      ...(asset
        ? [
            {
              id: "download",
              label: "Descargar medio",
              hint: asset.originalName,
              separatorBefore: true,
              onSelect: () => {
                void downloadMediaAsset(asset.id, asset.originalName).catch(
                  () => undefined,
                );
              },
            },
          ]
        : []),
      {
        id: "delete",
        label: "Eliminar clip",
        danger: true,
        separatorBefore: true,
        disabled: track.locked,
        onSelect: () => {
          selectClip(clip.id);
          useProjectStore.getState().deleteSelectedRipple();
        },
      },
    ];
    openStudioContextMenu(e, {
      title: clip.label ?? asset?.originalName ?? "Clip",
      items,
    });
  }

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      data-studio-context-menu="clip"
      onContextMenu={openMenu}
      onPointerDown={(e) => {
        if (activeTool !== "razor" || e.button !== 0 || !ref.current) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = ref.current.getBoundingClientRect();
        const x = Math.max(0, e.clientX - rect.left);
        const t = clip.start + x / timelineZoom;
        setPlayhead(t);
        splitAtTime(t, { clipIds: [clip.id], allowMidpoint: false });
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (activeTool === "razor") {
          // Handled on pointerdown so the cut isn't lost to drag/click quirks.
          return;
        }
        selectClip(clip.id, { mode: selectionModeFromEvent(e) });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectClip(clip.id, { mode: selectionModeFromEvent(e) });
        }
      }}
      className={`absolute top-1 h-8 overflow-hidden rounded px-1.5 text-left text-base ${clipColor(
        track.type,
        trackIndex,
      )} ${selected ? "ring-2 ring-accent ring-offset-1 ring-offset-panel" : ""} ${
        activeTool === "razor"
          ? "cursor-col-resize"
          : enabled
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-default"
      }`}
      style={{
        left: clip.start * timelineZoom,
        width: widthPx,
      }}
      title={clip.label ?? clip.id}
    >
      {selected && enabled ? (
        <>
          <span
            className="absolute left-0 top-0 z-[2] h-full w-1.5 cursor-ew-resize bg-white/40 hover:bg-white/70"
            onPointerDown={(e) => startTrim("in", e)}
          />
          <span
            className="absolute right-0 top-0 z-[2] h-full w-1.5 cursor-ew-resize bg-white/40 hover:bg-white/70"
            onPointerDown={(e) => startTrim("out", e)}
          />
        </>
      ) : null}
      <span className="block truncate pl-1">{clip.label ?? clip.id.slice(0, 8)}</span>
      {track.type === "audio" ? (
        <span className="mt-0.5 block h-2 w-full rounded-sm bg-white/20" />
      ) : null}
      {adjacent ? (
        <span className="pointer-events-none absolute right-0 top-0 text-white/80" />
      ) : null}
    </div>
  );
}
