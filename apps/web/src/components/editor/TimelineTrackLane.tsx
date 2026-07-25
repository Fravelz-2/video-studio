"use client";

import { useRef } from "react";
import type { Track } from "@video-studio/core";
import { useTrackDropTarget } from "@/lib/drag-and-drop";
import { useProjectStore } from "@/stores/project-store";
import { TimelineClip } from "@/components/editor/TimelineClip";
import { IconLayers2 } from "@/components/icons";

type Props = {
  track: Track;
  trackIndex: number;
  widthPx: number;
  timelineZoom: number;
  scrollLeft: number;
};

export function TimelineTrackLane({
  track,
  trackIndex,
  widthPx,
  timelineZoom,
  scrollLeft,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const assets = useProjectStore((s) => s.assets);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const moveClipTo = useProjectStore((s) => s.moveClipTo);
  const selectClip = useProjectStore((s) => s.selectClip);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);

  const isOver = useTrackDropTarget(
    ref,
    track.id,
    {
      pxToTime: (clientX, rect) => {
        const x = clientX - rect.left + scrollLeft;
        return Math.max(0, x / timelineZoom);
      },
      onAssetDrop: (assetId, startSec) => {
        const asset = assets.find((a) => a.id === assetId);
        if (!asset) return;
        placeAssetOnTimeline(asset, { trackId: track.id, start: startSec });
      },
      onClipDrop: (clipId, startSec) => {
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
        isOver ? "bg-accent/10 ring-1 ring-inset ring-accent/50" : ""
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
