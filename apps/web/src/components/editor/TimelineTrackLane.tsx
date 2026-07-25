"use client";

import { useRef } from "react";
import type { Track } from "@video-studio/core";
import {
  findNonOverlappingPlacement,
  frameSnap,
  pxThresholdToSec,
  collectSnapTargets,
  snapTime,
} from "@video-studio/core";
import { useTrackDropTarget } from "@/lib/drag-and-drop";
import { useProjectStore } from "@/stores/project-store";
import { TimelineClip } from "@/components/editor/TimelineClip";
import { IconLayers2 } from "@/components/icons";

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
  const selectClip = useProjectStore((s) => s.selectClip);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const setDropCaret = useProjectStore((s) => s.setDropCaret);
  const snapEnabled = useProjectStore((s) => s.snapEnabled);
  const playhead = useProjectStore((s) => s.playhead);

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
        selectClip(clipId);
      },
    },
    !track.locked,
  );

  const sorted = [...track.clips].sort((a, b) => a.start - b.start);

  return (
    <div
      ref={ref}
      className={`relative mb-px h-10 ${track.hidden ? "opacity-40" : ""} ${
        isOver
          ? isValid
            ? "bg-accent/10 ring-1 ring-inset ring-accent/50"
            : "bg-danger/10 ring-1 ring-inset ring-danger/50"
          : ""
      }`}
      style={{ width: widthPx }}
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
              selected={selectedClipId === clip.id}
              adjacent={Boolean(adjacent)}
            />
            {adjacent ? (
              <span
                className="absolute top-2 z-[1] text-white/80"
                style={{
                  left: (clip.start + clip.duration) * timelineZoom - 8,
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
}
