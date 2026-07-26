"use client";

import { EditableNumber } from "@/components/editor/EditableNumber";
import { IconTrash2 } from "@/components/icons";
import { createZoomFragment } from "@/lib/openvid/zoom";
import { getStudio, useProjectStore } from "@/stores/project-store";

export function ZoomPanel() {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const addZoomFragment = useProjectStore((s) => s.addZoomFragment);
  const updateZoomFragment = useProjectStore((s) => s.updateZoomFragment);
  const deleteZoomFragment = useProjectStore((s) => s.deleteZoomFragment);
  const selectZoom = useProjectStore((s) => s.selectZoom);
  const addCompositionZoomFromRange = useProjectStore(
    (s) => s.addCompositionZoomFromRange,
  );
  const studio = getStudio(project);
  const selectedId = studio.selectedZoomId;
  const selected = studio.zoomFragments.find((z) => z.id === selectedId) ?? null;

  function addAtPlayhead() {
    const start = Math.max(0, playhead);
    const frag = createZoomFragment(start, start + 2);
    addZoomFragment(frag);
  }

  function addKeyframedAtPlayhead() {
    const start = Math.max(0, playhead);
    addCompositionZoomFromRange(start, start + 2);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Zoom</h2>
        <p className="text-base text-muted">
          Zoom cinemático sobre la secuencia (playhead)
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <button
          type="button"
          onClick={addAtPlayhead}
          className="w-full rounded-lg bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          Añadir zoom en playhead (+2s)
        </button>
        <button
          type="button"
          onClick={addKeyframedAtPlayhead}
          className="w-full rounded-lg border border-border px-3 py-2 text-xs hover:border-accent"
        >
          Añadir zoom keyframed (+2s)
        </button>

        {studio.zoomFragments.length === 0 ? (
          <p className="text-base text-muted">
            Sin fragmentos. Coloca el playhead y añade uno.
          </p>
        ) : (
          <ul className="space-y-2">
            {studio.zoomFragments.map((z) => (
              <li
                key={z.id}
                className={`flex items-center gap-1 rounded-lg border ${
                  selectedId === z.id
                    ? "border-accent bg-accent-soft"
                    : "border-border bg-panel-elevated"
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectZoom(z.id)}
                  className="min-w-0 flex-1 px-3 py-2 text-left text-base hover:opacity-90"
                >
                  <span className="font-mono">
                    {z.startTime.toFixed(1)}s – {z.endTime.toFixed(1)}s · lvl{" "}
                    {z.zoomLevel}
                  </span>
                </button>
                <button
                  type="button"
                  title="Eliminar"
                  aria-label="Eliminar zoom"
                  className="mr-1 rounded p-1.5 text-muted hover:bg-panel hover:text-danger"
                  onClick={() => deleteZoomFragment(z.id)}
                >
                  <IconTrash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}

        {selected ? (
          <div className="space-y-3 rounded-lg border border-border bg-panel-elevated p-3">
            <p className="text-xs font-medium">Fragmento seleccionado</p>
            <label className="block text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>Nivel (1–10)</span>
                <EditableNumber
                  value={selected.zoomLevel}
                  display={String(selected.zoomLevel)}
                  min={1}
                  max={10}
                  step={1}
                  onChange={(v) =>
                    updateZoomFragment(selected.id, { zoomLevel: v })
                  }
                />
              </span>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={selected.zoomLevel}
                aria-label="Nivel de zoom"
                onChange={(e) =>
                  updateZoomFragment(selected.id, {
                    zoomLevel: Number(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="block text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>Velocidad (1–10)</span>
                <EditableNumber
                  value={selected.speed}
                  display={String(selected.speed)}
                  min={1}
                  max={10}
                  step={1}
                  onChange={(v) =>
                    updateZoomFragment(selected.id, { speed: v })
                  }
                />
              </span>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={selected.speed}
                aria-label="Velocidad de zoom"
                onChange={(e) =>
                  updateZoomFragment(selected.id, {
                    speed: Number(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="block text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>Foco X %</span>
                <EditableNumber
                  value={selected.focusX}
                  display={`${Math.round(selected.focusX)}%`}
                  min={0}
                  max={100}
                  step={1}
                  onChange={(v) =>
                    updateZoomFragment(selected.id, { focusX: v })
                  }
                />
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={selected.focusX}
                aria-label="Foco X"
                onChange={(e) =>
                  updateZoomFragment(selected.id, {
                    focusX: Number(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="block text-base text-muted">
              <span className="mb-1 flex justify-between">
                <span>Foco Y %</span>
                <EditableNumber
                  value={selected.focusY}
                  display={`${Math.round(selected.focusY)}%`}
                  min={0}
                  max={100}
                  step={1}
                  onChange={(v) =>
                    updateZoomFragment(selected.id, { focusY: v })
                  }
                />
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={selected.focusY}
                aria-label="Foco Y"
                onChange={(e) =>
                  updateZoomFragment(selected.id, {
                    focusY: Number(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </label>
            <label className="flex items-center justify-between text-base text-muted">
              Movimiento de foco
              <input
                type="checkbox"
                checked={Boolean(selected.movementEnabled)}
                onChange={(e) =>
                  updateZoomFragment(selected.id, {
                    movementEnabled: e.target.checked,
                    movementEndX: selected.movementEndX ?? 50,
                    movementEndY: selected.movementEndY ?? 50,
                  })
                }
                className="accent-accent"
              />
            </label>
            {selected.movementEnabled ? (
              <>
                <label className="block text-base text-muted">
                  <span className="mb-1 flex justify-between">
                    <span>Fin X %</span>
                    <EditableNumber
                      value={selected.movementEndX ?? 50}
                      display={`${Math.round(selected.movementEndX ?? 50)}%`}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) =>
                        updateZoomFragment(selected.id, { movementEndX: v })
                      }
                    />
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={selected.movementEndX ?? 50}
                    aria-label="Fin foco X"
                    onChange={(e) =>
                      updateZoomFragment(selected.id, {
                        movementEndX: Number(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block text-base text-muted">
                  <span className="mb-1 flex justify-between">
                    <span>Fin Y %</span>
                    <EditableNumber
                      value={selected.movementEndY ?? 50}
                      display={`${Math.round(selected.movementEndY ?? 50)}%`}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) =>
                        updateZoomFragment(selected.id, { movementEndY: v })
                      }
                    />
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={selected.movementEndY ?? 50}
                    aria-label="Fin foco Y"
                    onChange={(e) =>
                      updateZoomFragment(selected.id, {
                        movementEndY: Number(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </label>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
