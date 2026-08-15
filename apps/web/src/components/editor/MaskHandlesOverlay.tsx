"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  createMaskPointId,
  ensureMaskPointIds,
  normalizeClipMask,
  type ClipMask,
  type MaskPoint,
} from "@video-studio/core";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  mask: ClipMask;
};

const MASK_BBOX_CORNERS = ["nw", "ne", "sw", "se"] as const;

/**
 * Overlay handles for editing mask bbox / polygon vertices in composition %.
 * Parent must be `position: relative` covering the preview frame.
 */
export function MaskHandlesOverlay({ mask }: Props) {
  const updateSelectedClipMask = useProjectStore(
    (s) => s.updateSelectedClipMask,
  );
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const rootRef = useRef<HTMLDivElement>(null);
  const m = normalizeClipMask(mask);

  const [seedPoints] = useState(() =>
    m.kind === "polygon" && m.points && m.points.some((p) => !p.id)
      ? ensureMaskPointIds(m.points)
      : null,
  );

  useLayoutEffect(() => {
    if (seedPoints) {
      updateSelectedClipMask({ kind: "polygon", points: seedPoints });
    }
  }, [seedPoints, updateSelectedClipMask]);

  const points: MaskPoint[] | undefined =
    m.kind === "polygon"
      ? m.points?.every((p) => p.id)
        ? m.points
        : (seedPoints ?? (m.points ? ensureMaskPointIds(m.points) : undefined))
      : undefined;

  const pointerToNorm = useCallback((clientX: number, clientY: number) => {
    const el = rootRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return { x: 0, y: 0 };
    return {
      x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (clientY - r.top) / r.height)),
    };
  }, []);

  function startVertexDrag(index: number, e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    beginGesture();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      const pts = [...(points ?? [])];
      if (!pts[index]) return;
      const n = pointerToNorm(ev.clientX, ev.clientY);
      pts[index] = { ...pts[index]!, ...n };
      updateSelectedClipMask({ kind: "polygon", points: pts });
    };
    const onUp = () => {
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      endGesture();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startBBoxCorner(
    corner: "nw" | "ne" | "sw" | "se",
    e: React.PointerEvent,
  ) {
    e.preventDefault();
    e.stopPropagation();
    beginGesture();
    const start = {
      x: m.x,
      y: m.y,
      w: m.w,
      h: m.h,
      px: e.clientX,
      py: e.clientY,
    };
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.px) / rect.width;
      const dy = (ev.clientY - start.py) / rect.height;
      let x = start.x;
      let y = start.y;
      let w = start.w;
      let h = start.h;
      if (corner.includes("w")) {
        x = start.x + dx;
        w = start.w - dx;
      }
      if (corner.includes("e")) {
        w = start.w + dx;
      }
      if (corner.includes("n")) {
        y = start.y + dy;
        h = start.h - dy;
      }
      if (corner.includes("s")) {
        h = start.h + dy;
      }
      if (w < 0.05) {
        if (corner.includes("w")) x = start.x + start.w - 0.05;
        w = 0.05;
      }
      if (h < 0.05) {
        if (corner.includes("n")) y = start.y + start.h - 0.05;
        h = 0.05;
      }
      updateSelectedClipMask({
        x: Math.min(1, Math.max(0, x)),
        y: Math.min(1, Math.max(0, y)),
        w: Math.min(1, Math.max(0.05, w)),
        h: Math.min(1, Math.max(0.05, h)),
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      endGesture();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function insertOnEdge(i: number, e: React.MouseEvent) {
    if (e.detail < 2) return;
    e.preventDefault();
    e.stopPropagation();
    const pts = [...(points ?? [])] as MaskPoint[];
    if (pts.length < 2) return;
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const mid = {
      id: createMaskPointId(),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
    pts.splice(i + 1, 0, mid);
    updateSelectedClipMask({ kind: "polygon", points: pts });
  }

  const corners = MASK_BBOX_CORNERS;
  const cornerPos: Record<(typeof corners)[number], { left: string; top: string }> = {
    nw: { left: `${m.x * 100}%`, top: `${m.y * 100}%` },
    ne: { left: `${(m.x + m.w) * 100}%`, top: `${m.y * 100}%` },
    sw: { left: `${m.x * 100}%`, top: `${(m.y + m.h) * 100}%` },
    se: { left: `${(m.x + m.w) * 100}%`, top: `${(m.y + m.h) * 100}%` },
  };

  return (
    <div
      ref={rootRef}
      className="pointer-events-none absolute inset-0 z-20"
      role="presentation"
    >
      {m.kind === "polygon" && points
        ? points.map((p, i) => (
            <button
              key={p.id}
              type="button"
              tabIndex={-1}
              aria-label={`Vértice de máscara ${i + 1}`}
              title="Arrastra · doble clic para quitar"
              className="pointer-events-auto absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-white shadow"
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              onPointerDown={(e) => startVertexDrag(i, e)}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (points.length <= 3) return;
                updateSelectedClipMask({
                  kind: "polygon",
                  points: points.filter((_, j) => j !== i),
                });
              }}
            />
          ))
        : null}
      {m.kind === "polygon" && points
        ? points.map((p, i) => {
            const n = points[(i + 1) % points.length]!;
            const mx = ((p.x + n.x) / 2) * 100;
            const my = ((p.y + n.y) / 2) * 100;
            return (
              <button
                key={`edge-${p.id}-${n.id}`}
                type="button"
                tabIndex={-1}
                aria-label={`Añadir punto en arista ${i + 1}`}
                title="Doble clic: añadir punto"
                className="pointer-events-auto absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/40"
                style={{ left: `${mx}%`, top: `${my}%` }}
                onDoubleClick={(e) => insertOnEdge(i, e)}
              />
            );
          })
        : null}
      {m.kind !== "polygon"
        ? corners.map((c) => (
            <button
              key={c}
              type="button"
              tabIndex={-1}
              aria-label={`Escalar máscara esquina ${c}`}
              className="pointer-events-auto absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-accent bg-white shadow"
              style={cornerPos[c]}
              onPointerDown={(e) => startBBoxCorner(c, e)}
            />
          ))
        : null}
      <div
        className="pointer-events-none absolute border border-dashed border-accent/70"
        style={{
          left: `${m.x * 100}%`,
          top: `${m.y * 100}%`,
          width: `${m.w * 100}%`,
          height: `${m.h * 100}%`,
          borderRadius:
            m.kind === "ellipse"
              ? "50%"
              : m.kind === "roundRect"
                ? `${(m.cornerRadius ?? 0.15) * 50}%`
                : undefined,
        }}
      />
    </div>
  );
}
