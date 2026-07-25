"use client";

import { useRef } from "react";
import type { Clip, Track } from "@video-studio/core";
import { useClipDraggable } from "@/lib/drag-and-drop";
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
  const trimClipById = useProjectStore((s) => s.trimClipById);
  const project = useProjectStore((s) => s.project);

  const enabled = !track.locked && activeTool === "select";
  useClipDraggable(
    ref,
    { clipId: clip.id, trackId: track.id },
    enabled,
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

    function onMove(ev: PointerEvent) {
      const dx = (ev.clientX - startX) / zoom;
      if (edge === "in") {
        const maxIn = orig.out - 0.05;
        const nextIn = Math.min(maxIn, Math.max(0, orig.in + dx));
        const delta = nextIn - orig.in;
        trimClipById(clip.id, {
          in: nextIn,
          start: orig.start + delta,
          out: orig.out,
        });
      } else {
        const minOut = orig.in + 0.05;
        const nextOut = Math.max(minOut, orig.out + dx);
        trimClipById(clip.id, { out: nextOut, in: orig.in, start: orig.start });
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

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        selectClip(clip.id);
        if (activeTool === "razor" && ref.current) {
          const rect = ref.current.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const t = clip.start + x / timelineZoom;
          setPlayhead(t);
          splitAtTime(t);
        }
      }}
      className={`absolute top-1 h-8 overflow-hidden rounded px-1.5 text-left text-base ${clipColor(
        track.type,
        trackIndex,
      )} ${selected ? "ring-2 ring-accent ring-offset-1 ring-offset-panel" : ""} ${
        enabled ? "cursor-grab active:cursor-grabbing" : "cursor-default"
      }`}
      style={{
        left: clip.start * timelineZoom,
        width: Math.max(16, clip.duration * timelineZoom),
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
