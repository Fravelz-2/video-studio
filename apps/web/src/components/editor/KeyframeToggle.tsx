"use client";

import type { AnimProperty } from "@video-studio/core";
import { findTrack, trackHasKeyframes } from "@video-studio/core";
import { IconDiamond } from "@/components/icons";
import { getSelectedClip, useProjectStore } from "@/stores/project-store";

export function KeyframeToggle({
  property,
  label,
}: {
  property: AnimProperty;
  label?: string;
}) {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const playhead = useProjectStore((s) => s.playhead);
  const toggle = useProjectStore((s) => s.toggleClipKeyframeAtPlayhead);
  const setSelectedAnimProperty = useProjectStore(
    (s) => s.setSelectedAnimProperty,
  );
  const setGraphEditorOpen = useProjectStore((s) => s.setGraphEditorOpen);

  const found = getSelectedClip(project, selectedClipId);
  const clip = found?.clip;
  const hasTrack = clip
    ? trackHasKeyframes(clip.animation, property)
    : false;
  const localT = clip
    ? Math.min(Math.max(0, playhead - clip.start), clip.duration)
    : 0;
  const tr = clip ? findTrack(clip.animation, property) : undefined;
  const atPlayhead = tr?.keyframes.some((kf) => Math.abs(kf.t - localT) < 0.05);

  return (
    <button
      type="button"
      title={
        label
          ? `${label}: ${atPlayhead ? "Quitar" : "Añadir"} keyframe`
          : atPlayhead
            ? "Quitar keyframe"
            : "Añadir keyframe"
      }
      disabled={!clip}
      onClick={() => {
        toggle(property);
        setSelectedAnimProperty(property);
        setGraphEditorOpen(true);
      }}
      className={`rounded p-0.5 ${
        atPlayhead
          ? "text-accent"
          : hasTrack
            ? "text-accent/60"
            : "text-muted hover:text-foreground"
      } disabled:opacity-40`}
    >
      <IconDiamond className="h-3.5 w-3.5" />
    </button>
  );
}
