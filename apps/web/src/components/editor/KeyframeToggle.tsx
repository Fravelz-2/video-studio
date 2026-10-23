"use client";

import type { AnimProperty } from "@video-studio/core";
import {
  findTrack,
  LOOK_ANIM_PROPERTIES,
  trackHasKeyframes,
} from "@video-studio/core";
import { IconDiamond } from "@/components/icons";
import { useThrottledPlayhead } from "@/hooks/useThrottledPlayhead";
import { getSelectedClip, getStudio, useProjectStore } from "@/stores/project-store";

type Scope = "clip" | "look" | "canvas";

export function KeyframeToggle({
  property,
  label,
  scope = "clip",
}: {
  property: AnimProperty;
  label?: string;
  scope?: Scope;
}) {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const playhead = useThrottledPlayhead(8);
  const toggleClip = useProjectStore((s) => s.toggleClipKeyframeAtPlayhead);
  const toggleLook = useProjectStore((s) => s.toggleLookKeyframeAtPlayhead);
  const toggleCanvas = useProjectStore((s) => s.toggleCanvasKeyframeAtPlayhead);
  const setSelectedAnimProperty = useProjectStore(
    (s) => s.setSelectedAnimProperty,
  );
  const setGraphEditorOpen = useProjectStore((s) => s.setGraphEditorOpen);

  const studio = getStudio(project);
  const found = getSelectedClip(project, selectedClipId);
  const clip = found?.clip;
  const selectedEl = studio.canvasElements.find(
    (e) => e.id === studio.selectedElementId,
  );

  const effectiveScope: Scope =
    scope === "clip" && LOOK_ANIM_PROPERTIES.includes(property)
      ? "look"
      : scope;

  const animation =
    effectiveScope === "look"
      ? studio.animation
      : effectiveScope === "canvas"
        ? selectedEl?.animation
        : clip?.animation;

  const hasTrack = trackHasKeyframes(animation, property);
  const t =
    effectiveScope === "look"
      ? playhead
      : effectiveScope === "canvas" && selectedEl
        ? Math.max(0, playhead - (selectedEl.start ?? 0))
        : clip
          ? Math.min(Math.max(0, playhead - clip.start), clip.duration)
          : 0;
  const tr = findTrack(animation, property);
  const atPlayhead = tr?.keyframes.some((kf) => Math.abs(kf.t - t) < 0.05);

  const disabled =
    effectiveScope === "look"
      ? !project
      : effectiveScope === "canvas"
        ? !selectedEl
        : !clip;

  const accessibleName = label
    ? `${label}: ${atPlayhead ? "Quitar" : "Añadir"} keyframe`
    : atPlayhead
      ? "Quitar keyframe"
      : "Añadir keyframe";

  return (
    <button
      type="button"
      title={accessibleName}
      aria-label={accessibleName}
      aria-pressed={Boolean(atPlayhead)}
      disabled={disabled}
      onClick={() => {
        if (effectiveScope === "look") toggleLook(property);
        else if (effectiveScope === "canvas") toggleCanvas(property);
        else toggleClip(property);
        setSelectedAnimProperty(property);
        if (effectiveScope === "clip") setGraphEditorOpen(true);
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
