"use client";

import { createZoomFragment } from "@/lib/openvid/zoom";
import { getStudio, useProjectStore } from "@/stores/project-store";

export function ZoomPanel() {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const addZoomFragment = useProjectStore((s) => s.addZoomFragment);
  const updateZoomFragment = useProjectStore((s) => s.updateZoomFragment);
  const deleteZoomFragment = useProjectStore((s) => s.deleteZoomFragment);
  const selectZoom = useProjectStore((s) => s.selectZoom);
  const studio = getStudio(project);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Efectos / Zoom</h2>
        <p className="text-base text-muted">Zoom cinemático OpenVid</p>
      </div>
      <div className="space-y-2 border-b border-border px-6 py-4">
        <button
          type="button"
          onClick={() =>
            addZoomFragment(createZoomFragment(playhead, playhead + 2))
          }
          className="w-full rounded-md bg-accent py-1.5 text-xs font-medium text-white"
        >
          + Zoom en playhead
        </button>
      </div>
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 py-4">
        {studio.zoomFragments.map((z) => (
          <li
            key={z.id}
            className={`space-y-1 rounded border p-2 ${
              studio.selectedZoomId === z.id
                ? "border-accent bg-accent-soft"
                : "border-border"
            }`}
          >
            <button
              type="button"
              className="w-full text-left text-base font-medium"
              onClick={() => selectZoom(z.id)}
            >
              {z.startTime.toFixed(1)}s → {z.endTime.toFixed(1)}s
            </button>
            <label className="block text-base text-muted">
              Nivel {z.zoomLevel}
              <input
                type="range"
                min={1}
                max={10}
                value={z.zoomLevel}
                onChange={(e) =>
                  updateZoomFragment(z.id, { zoomLevel: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="block text-base text-muted">
              Velocidad {z.speed}
              <input
                type="range"
                min={1}
                max={10}
                value={z.speed}
                onChange={(e) =>
                  updateZoomFragment(z.id, { speed: Number(e.target.value) })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="flex items-center justify-between text-base text-muted">
              3D
              <input
                type="checkbox"
                checked={!!z.enable3D}
                onChange={(e) =>
                  updateZoomFragment(z.id, { enable3D: e.target.checked })
                }
                className="accent-accent"
              />
            </label>
            <button
              type="button"
              className="text-base text-danger"
              onClick={() => deleteZoomFragment(z.id)}
            >
              Eliminar
            </button>
          </li>
        ))}
        {studio.zoomFragments.length === 0 ? (
          <p className="text-xs text-muted">Sin zooms. Añade uno en el playhead.</p>
        ) : null}
      </ul>
    </div>
  );
}
