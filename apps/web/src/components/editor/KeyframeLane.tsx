"use client";

import type { AnimProperty, Clip } from "@video-studio/core";
import { useProjectStore } from "@/stores/project-store";

const LABELS: Partial<Record<AnimProperty, string>> = {
  x: "X",
  y: "Y",
  scaleX: "Escala X",
  scaleY: "Escala Y",
  rotation: "Rotación",
  opacity: "Opacidad",
  gain: "Gain",
  cropX: "Izquierda",
  cropY: "Arriba",
  cropW: "Derecha",
  cropH: "Abajo",
  maskX: "Mask X",
  maskY: "Mask Y",
  maskW: "Mask W",
  maskH: "Mask H",
  maskFeather: "Mask feather",
};

type Props = {
  clip: Clip;
  pxPerSec: number;
  scrollLeft: number;
};

export function KeyframeLanes({ clip, pxPerSec }: Props) {
  const selectedAnimProperty = useProjectStore((s) => s.selectedAnimProperty);
  const setSelectedAnimProperty = useProjectStore(
    (s) => s.setSelectedAnimProperty,
  );
  const moveSelectedClipKeyframe = useProjectStore(
    (s) => s.moveSelectedClipKeyframe,
  );
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const tracks = (clip.animation ?? []).filter((tr) => tr.keyframes.length > 0);
  if (!tracks.length) return null;

  const width = Math.max(40, clip.duration * pxPerSec);

  return (
    <div className="mt-0.5 space-y-0.5 border-l-2 border-accent/30 pl-1">
      {tracks.map((tr) => (
        <div
          key={tr.property}
          className={`relative h-4 rounded bg-panel-elevated/80 ${
            selectedAnimProperty === tr.property ? "ring-1 ring-accent/50" : ""
          }`}
          style={{ width }}
        >
          <button
            type="button"
            aria-label={`Seleccionar pista ${LABELS[tr.property] ?? tr.property}`}
            className="absolute inset-0 z-0 rounded bg-transparent"
            onClick={() => setSelectedAnimProperty(tr.property)}
          />
          <span className="pointer-events-none absolute left-1 top-0 z-[1] text-[9px] leading-4 text-muted">
            {LABELS[tr.property] ?? tr.property}
          </span>
          {tr.keyframes.map((kf) => {
            const left = (kf.t / Math.max(0.001, clip.duration)) * 100;
            return (
              <button
                key={kf.id}
                type="button"
                title={`${LABELS[tr.property] ?? tr.property} @ ${kf.t.toFixed(2)}s`}
                className="absolute top-0.5 z-[2] h-3 w-3 -translate-x-1/2 rotate-45 border border-accent bg-accent/90"
                style={{ left: `${left}%` }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  beginGesture();
                  const startX = e.clientX;
                  const startT = kf.t;
                  const onMove = (ev: PointerEvent) => {
                    const dt = (ev.clientX - startX) / pxPerSec;
                    moveSelectedClipKeyframe(
                      tr.property,
                      kf.id,
                      startT + dt,
                    );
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
            );
          })}
        </div>
      ))}
    </div>
  );
}
