"use client";

import { getStudio, useProjectStore } from "@/stores/project-store";

export function ZoomPanel() {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const addCompositionZoomFromRange = useProjectStore(
    (s) => s.addCompositionZoomFromRange,
  );
  const clearCompositionZoomAnimation = useProjectStore(
    (s) => s.clearCompositionZoomAnimation,
  );
  const studio = getStudio(project);
  const zoomTracks = (studio.animation ?? []).filter(
    (tr) =>
      (tr.property === "scaleX" ||
        tr.property === "scaleY" ||
        tr.property === "x" ||
        tr.property === "y") &&
      tr.keyframes.length > 0,
  );
  const kfCount = zoomTracks.reduce((n, tr) => n + tr.keyframes.length, 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Efectos / Zoom</h2>
        <p className="text-base text-muted">
          Zoom de composición vía keyframes (unificado)
        </p>
      </div>
      <div className="space-y-2 border-b border-border px-6 py-4">
        <button
          type="button"
          onClick={() =>
            addCompositionZoomFromRange(playhead, playhead + 2)
          }
          className="w-full rounded-md bg-accent py-1.5 text-xs font-medium text-white"
        >
          + Zoom en playhead (2s)
        </button>
        <button
          type="button"
          onClick={() => clearCompositionZoomAnimation()}
          className="w-full rounded-md border border-border py-1.5 text-xs text-muted hover:text-foreground"
        >
          Limpiar zoom de composición
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 py-4 text-xs text-muted">
        {kfCount > 0 ? (
          <p>
            {kfCount} keyframes de zoom en la composición (
            {zoomTracks.map((t) => t.property).join(", ")}). Se interpolan en
            preview y export Studio.
          </p>
        ) : (
          <p>
            Sin zoom de composición. Añade uno en el playhead o anima escala del
            clip desde el Inspector (◇).
          </p>
        )}
      </div>
    </div>
  );
}
