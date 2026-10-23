"use client";

import { useEffect } from "react";
import type { AnimProperty, EasingId } from "@video-studio/core";
import { findTrack, interpolateNumber } from "@video-studio/core";
import { useThrottledPlayhead } from "@/hooks/useThrottledPlayhead";
import { getSelectedClip, useProjectStore } from "@/stores/project-store";

const EASINGS: EasingId[] = [
  "linear",
  "easeIn",
  "easeOut",
  "easeInOut",
  "easeOutQuart",
  "easeInOutQuart",
];

const LABELS: Partial<Record<AnimProperty, string>> = {
  x: "Posición X",
  y: "Posición Y",
  scaleX: "Escala X",
  scaleY: "Escala Y",
  rotation: "Rotación",
  opacity: "Opacidad",
  gain: "Gain",
  cropX: "Izquierda",
  cropY: "Arriba",
  cropW: "Derecha",
  cropH: "Abajo",
  maskX: "Máscara X",
  maskY: "Máscara Y",
  maskW: "Máscara W",
  maskH: "Máscara H",
  maskFeather: "Máscara feather",
};

export function GraphEditorPanel() {
  const open = useProjectStore((s) => s.graphEditorOpen);
  const setOpen = useProjectStore((s) => s.setGraphEditorOpen);
  const property = useProjectStore((s) => s.selectedAnimProperty);
  const setProperty = useProjectStore((s) => s.setSelectedAnimProperty);
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const playhead = useThrottledPlayhead(12);
  const setEasing = useProjectStore((s) => s.setSelectedClipKeyframeEasing);
  const deleteKf = useProjectStore((s) => s.deleteSelectedClipKeyframe);
  const moveKf = useProjectStore((s) => s.moveSelectedClipKeyframe);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);

  const found = getSelectedClip(project, selectedClipId);
  const clip = found?.clip;

  useEffect(() => {
    if (open && (!clip || !property)) {
      setOpen(false);
    }
  }, [open, clip, property, setOpen]);

  if (!open || !clip || !property) return null;

  const tr = findTrack(clip.animation, property);
  const kfs = tr?.keyframes ?? [];
  const w = 280;
  const h = 100;
  const pad = 8;
  const values = kfs.map((k) => k.value);
  const vmin = values.length ? Math.min(...values) : 0;
  const vmax = values.length ? Math.max(...values) : 1;
  const span = Math.max(1e-6, vmax - vmin);
  const dur = Math.max(0.001, clip.duration);

  const toX = (t: number) => pad + (t / dur) * (w - pad * 2);
  const toY = (v: number) => pad + (1 - (v - vmin) / span) * (h - pad * 2);

  const samples: string[] = [];
  if (kfs.length >= 2) {
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * dur;
      const v = interpolateNumber(kfs, t) ?? vmin;
      samples.push(`${i === 0 ? "M" : "L"}${toX(t)},${toY(v)}`);
    }
  }

  const localT = Math.min(Math.max(0, playhead - clip.start), clip.duration);

  return (
    <div className="border-t border-border bg-panel p-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium">Curva</span>
          <select
            aria-label="Propiedad de animación"
            value={property}
            onChange={(e) => setProperty(e.target.value as AnimProperty)}
            className="rounded border border-border bg-panel-elevated px-1 py-0.5 text-xs"
          >
            {(clip.animation ?? []).flatMap((t) =>
              t.keyframes.length
                ? [
                    <option key={t.property} value={t.property}>
                      {LABELS[t.property] ?? t.property}
                    </option>,
                  ]
                : [],
            )}
          </select>
        </div>
        <button
          type="button"
          className="text-xs text-muted hover:text-foreground"
          onClick={() => setOpen(false)}
        >
          Cerrar
        </button>
      </div>
      <svg
        width={w}
        height={h}
        className="w-full rounded bg-black/40"
        role="img"
        aria-label={`Curva de animación: ${LABELS[property] ?? property}`}
      >
        <line
          x1={toX(localT)}
          y1={0}
          x2={toX(localT)}
          y2={h}
          stroke="var(--accent)"
          strokeWidth={1}
          opacity={0.5}
        />
        {samples.length ? (
          <path
            d={samples.join(" ")}
            fill="none"
            stroke="#7dd3fc"
            strokeWidth={1.5}
          />
        ) : null}
        {kfs.map((kf) => (
          <circle
            key={kf.id}
            cx={toX(kf.t)}
            cy={toY(kf.value)}
            r={5}
            fill="var(--accent)"
            className="cursor-ew-resize"
            onPointerDown={(e) => {
              e.preventDefault();
              beginGesture();
              const startX = e.clientX;
              const startT = kf.t;
              const onMove = (ev: PointerEvent) => {
                const rect = (e.target as SVGElement).ownerSVGElement!.getBoundingClientRect();
                const dx = ev.clientX - startX;
                const dt = (dx / (rect.width - pad * 2)) * dur;
                moveKf(property, kf.id, startT + dt);
              };
              const onUp = () => {
                endGesture();
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
              };
              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", onUp);
            }}
          />
        ))}
      </svg>
      <div className="mt-1 space-y-1">
        {kfs.map((kf) => (
          <div
            key={kf.id}
            className="flex items-center gap-1 text-[10px] text-muted"
          >
            <span className="w-14 truncate">{kf.t.toFixed(2)}s</span>
            <span className="w-12">{kf.value.toFixed(2)}</span>
            <select
              aria-label={`Easing del keyframe en ${kf.t.toFixed(2)}s`}
              value={kf.easingOut}
              onChange={(e) =>
                setEasing(property, kf.id, e.target.value as EasingId)
              }
              className="flex-1 rounded border border-border bg-panel-elevated px-1 py-0.5"
            >
              {EASINGS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="text-danger"
              aria-label={`Eliminar keyframe en ${kf.t.toFixed(2)}s`}
              onClick={() => deleteKf(property, kf.id)}
            >
              ×
            </button>
          </div>
        ))}
        {!kfs.length ? (
          <p className="text-[10px] text-muted">
            Sin keyframes. Usa el diamante en el inspector.
          </p>
        ) : null}
      </div>
    </div>
  );
}
