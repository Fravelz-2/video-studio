"use client";

import { useMemo, useRef } from "react";
import type { Track } from "@video-studio/core";
import {
  findNonOverlappingPlacement,
  frameSnap,
  pxThresholdToSec,
  collectSnapTargets,
  snapTime,
} from "@video-studio/core";
import { useTrackDropTarget, catalogElementToCanvas } from "@/lib/drag-and-drop";
import { useProjectStore, getStudio } from "@/stores/project-store";
import { TimelineClip } from "@/components/editor/TimelineClip";
import { KeyframeLanes } from "@/components/editor/KeyframeLane";
import { IconLayers2 } from "@/components/icons";
import {
  TIMELINE_CLIP_H,
  TIMELINE_CLIP_TOP,
  TIMELINE_TRACK_ROW_H,
} from "@/lib/timeline-layout";

type Props = {
  track: Track;
  trackIndex: number;
  widthPx: number;
  timelineZoom: number;
};

export function TimelineTrackLane({
  track,
  trackIndex,
  widthPx,
  timelineZoom,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const assets = useProjectStore((s) => s.assets);
  const project = useProjectStore((s) => s.project);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const moveClipTo = useProjectStore((s) => s.moveClipTo);
  const previewMoveClip = useProjectStore((s) => s.previewMoveClip);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const clearSelection = useProjectStore((s) => s.clearSelection);
  const setDropCaret = useProjectStore((s) => s.setDropCaret);
  const snapEnabled = useProjectStore((s) => s.snapEnabled);
  const playhead = useProjectStore((s) => s.playhead);
  const addCanvasElement = useProjectStore((s) => s.addCanvasElement);

  const { isOver, isValid } = useTrackDropTarget(
    ref,
    { id: track.id, type: track.type, locked: track.locked },
    {
      pxToTime: (clientX, rect) => {
        // getBoundingClientRect already accounts for horizontal scroll.
        const x = clientX - rect.left;
        return Math.max(0, x / timelineZoom);
      },
      pixelsPerSecond: timelineZoom,
      getAssetKind: (assetId) =>
        assets.find((a) => a.id === assetId)?.kind ?? null,
      getClipTrackType: (clipId) => {
        if (!project) return null;
        for (const t of project.tracks) {
          if (t.clips.some((c) => c.id === clipId)) return t.type;
        }
        return null;
      },
      onDragOver: ({ startSec, source, clipId, assetId }) => {
        if (source === "clip" && clipId) {
          previewMoveClip(clipId, { trackId: track.id, start: startSec });
          return;
        }
        if (source === "catalog") {
          setDropCaret({
            trackId: track.id,
            timeSec: startSec,
            valid: true,
          });
          return;
        }
        if (!project) return;
        const asset = assets.find((a) => a.id === assetId);
        if (!asset) return;
        const duration = Math.max(1, asset.probe?.durationSec ?? 5);
        const threshold = pxThresholdToSec(timelineZoom, 8);
        let desired = frameSnap(Math.max(0, startSec), project.fps);
        if (snapEnabled) {
          const targets = collectSnapTargets(project, {
            playhead,
            trackId: track.id,
          });
          desired = snapTime(desired, targets, threshold).time;
          const end = desired + duration;
          const snappedEnd = snapTime(end, targets, threshold);
          if (snappedEnd.snapped) {
            desired = Math.max(0, snappedEnd.time - duration);
          }
        }
        const mode = snapEnabled ? "snap-edge" : "strict";
        const start = findNonOverlappingPlacement(
          track.clips,
          "__asset-preview__",
          duration,
          desired,
          mode,
          threshold,
        );
        setDropCaret({
          trackId: track.id,
          timeSec: start ?? desired,
          valid: start != null,
        });
      },
      onDragLeaveTarget: () => {
        setDropCaret(null);
      },
      onAssetDrop: (assetId, startSec) => {
        const asset = assets.find((a) => a.id === assetId);
        if (!asset) return;
        placeAssetOnTimeline(asset, { trackId: track.id, start: startSec });
      },
      onClipDrop: (clipId, startSec) => {
        // Esc / cancelGesture clears the baseline; ignore the trailing native drop.
        if (!useProjectStore.getState().gestureBaseline) return;
        moveClipTo(clipId, { trackId: track.id, start: startSec });
      },
      onCatalogElementDrop: (data, startSec) => {
        setDropCaret(null);
        const studio = getStudio(project);
        const el = catalogElementToCanvas(data, {
          start: Math.max(0, startSec),
          x: 20,
          y: 20,
          zIndex: studio.canvasElements.length + 1,
        });
        addCanvasElement(el);
      },
    },
    !track.locked,
  );

  const sorted = [...track.clips].sort((a, b) => a.start - b.start);
  const selectedClipIdSet = useMemo(
    () => new Set(selectedClipIds),
    [selectedClipIds],
  );
  const selectedClip = sorted.find((c) => c.id === selectedClipId);
  const kfTrackCount =
    selectedClip?.animation?.filter((t) => t.keyframes.length > 0).length ?? 0;
  const extraKfHeight = kfTrackCount > 0 ? 4 + kfTrackCount * 18 : 0;

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label="Limpiar selección de clip"
      onClick={(e) => {
        if (e.target === e.currentTarget) clearSelection();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          clearSelection();
        }
      }}
      className={`relative mb-px ${track.hidden ? "opacity-40" : ""} ${
        isOver
          ? isValid
            ? "bg-accent/10 ring-1 ring-inset ring-accent/50"
            : "bg-danger/10 ring-1 ring-inset ring-danger/50"
          : ""
      }`}
      style={{ width: widthPx, height: TIMELINE_TRACK_ROW_H + extraKfHeight }}
    >
      {sorted.map((clip, ci) => {
        const next = sorted[ci + 1];
        const adjacent =
          next && Math.abs(next.start - (clip.start + clip.duration)) < 0.05;
        return (
          <div key={clip.id}>
            <TimelineClip
              clip={clip}
              track={track}
              trackIndex={trackIndex}
              timelineZoom={timelineZoom}
              selected={selectedClipIdSet.has(clip.id)}
              adjacent={Boolean(adjacent)}
            />
            {adjacent ? (
              <span
                className="absolute z-[1] text-white/80"
                style={{
                  top: TIMELINE_CLIP_TOP + TIMELINE_CLIP_H / 2 - 6,
                  left: (clip.start + clip.duration) * timelineZoom - 8,
                }}
              >
                <IconLayers2 className="h-3 w-3" />
              </span>
            ) : null}
            {selectedClipId === clip.id && kfTrackCount > 0 ? (
              <div
                className="absolute z-[1]"
                style={{
                  top: TIMELINE_TRACK_ROW_H,
                  left: clip.start * timelineZoom,
                }}
              >
                <KeyframeLanes clip={clip} pxPerSec={timelineZoom} scrollLeft={0} />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
