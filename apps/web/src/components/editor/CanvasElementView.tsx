"use client";

import { useRef } from "react";
import type { CanvasElement } from "@video-studio/core";
import {
  COMPOSITION_REF_HEIGHT,
  cssTextBackground,
  resolveTextBackgroundFit,
  resolveTextCornerRadii,
  resolveTextPadding,
} from "@video-studio/core";
import { renderSvgShape } from "@/lib/openvid/canvas-elements.config";
import { useCanvasElementDraggable } from "@/lib/drag-and-drop";
import { withStudioMediaToken } from "@/lib/media-url";
import { useProjectStore } from "@/stores/project-store";

type Corner = "nw" | "ne" | "sw" | "se";

const MIN_PCT = 2;

const CORNERS: Array<{
  id: Corner;
  cursor: string;
  className: string;
}> = [
  { id: "nw", cursor: "nwse-resize", className: "-left-1.5 -top-1.5" },
  { id: "ne", cursor: "nesw-resize", className: "-right-1.5 -top-1.5" },
  { id: "sw", cursor: "nesw-resize", className: "-left-1.5 -bottom-1.5" },
  { id: "se", cursor: "nwse-resize", className: "-right-1.5 -bottom-1.5" },
];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function clientToPct(
  clientX: number,
  clientY: number,
  layer: DOMRect,
): { x: number; y: number } {
  if (layer.width <= 0 || layer.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - layer.left) / layer.width) * 100,
    y: ((clientY - layer.top) / layer.height) * 100,
  };
}

function resizeFromCorner(
  corner: Corner,
  pointer: { x: number; y: number },
  orig: { x: number; y: number; width: number; height: number },
  proportional: boolean,
): { x: number; y: number; width: number; height: number } {
  const right = orig.x + orig.width;
  const bottom = orig.y + orig.height;
  const aspect = orig.height > 1e-6 ? orig.width / orig.height : 1;

  let width: number;
  let height: number;
  let x = orig.x;
  let y = orig.y;

  if (corner === "se") {
    width = pointer.x - orig.x;
    height = pointer.y - orig.y;
  } else if (corner === "sw") {
    width = right - pointer.x;
    height = pointer.y - orig.y;
    x = pointer.x;
  } else if (corner === "ne") {
    width = pointer.x - orig.x;
    height = bottom - pointer.y;
    y = pointer.y;
  } else {
    width = right - pointer.x;
    height = bottom - pointer.y;
    x = pointer.x;
    y = pointer.y;
  }

  if (proportional) {
    const scaleW = width / Math.max(orig.width, 1e-6);
    const scaleH = height / Math.max(orig.height, 1e-6);
    let scale = Math.abs(scaleW) >= Math.abs(scaleH) ? scaleW : scaleH;
    scale = Math.max(scale, MIN_PCT / Math.max(orig.width, 1e-6));
    width = orig.width * scale;
    height = width / aspect;

    if (corner === "se") {
      x = orig.x;
      y = orig.y;
    } else if (corner === "sw") {
      x = right - width;
      y = orig.y;
    } else if (corner === "ne") {
      x = orig.x;
      y = bottom - height;
    } else {
      x = right - width;
      y = bottom - height;
    }
  }

  width = clamp(width, MIN_PCT, 100);
  height = clamp(height, MIN_PCT, 100);
  if (proportional) {
    height = clamp(width / aspect, MIN_PCT, 100);
    width = clamp(height * aspect, MIN_PCT, 100);
    if (corner === "sw" || corner === "nw") x = right - width;
    if (corner === "ne" || corner === "nw") y = bottom - height;
    if (corner === "se" || corner === "ne") x = orig.x;
    if (corner === "se" || corner === "sw") y = orig.y;
  }

  x = clamp(x, 0, 100 - width);
  y = clamp(y, 0, 100 - height);

  return { x, y, width, height };
}

function designPx(n: number): string {
  return `calc(var(--comp-h, 1080px) * ${n} / ${COMPOSITION_REF_HEIGHT})`;
}

function TextElementFace({ el }: { el: Extract<CanvasElement, { type: "text" }> }) {
  const pad = resolveTextPadding(el.padding);
  const radii = resolveTextCornerRadii(el.borderRadius);
  const fit = resolveTextBackgroundFit(el.backgroundFit);
  const bgCss = cssTextBackground(el.background);
  const isGradient = el.background?.kind === "gradient";

  return (
    <div
      className={`box-border flex items-start justify-start overflow-hidden whitespace-pre-wrap text-left leading-tight ${
        fit === "fill" ? "h-full w-full" : "max-h-full max-w-full"
      }`}
      style={{
        width: fit === "fill" ? "100%" : "fit-content",
        height: fit === "fill" ? "100%" : "fit-content",
        color: el.color,
        fontSize: designPx(el.fontSize),
        fontFamily: el.fontFamily,
        fontWeight:
          el.fontWeight === "bold"
            ? 700
            : el.fontWeight === "medium"
              ? 500
              : 400,
        textShadow: "0 1px 2px rgba(0,0,0,0.65)",
        padding: `${designPx(pad.top)} ${designPx(pad.right)} ${designPx(pad.bottom)} ${designPx(pad.left)}`,
        borderRadius: `${designPx(radii.tl)} ${designPx(radii.tr)} ${designPx(radii.br)} ${designPx(radii.bl)}`,
        backgroundColor: isGradient ? undefined : bgCss,
        backgroundImage: isGradient ? bgCss : undefined,
      }}
    >
      {el.content}
    </div>
  );
}

type Props = {
  el: CanvasElement;
  selected: boolean;
  onSelect: () => void;
};

export function CanvasElementView({ el, selected, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const locked = Boolean(el.locked);

  useCanvasElementDraggable(ref, el.id, !locked);

  function startResize(corner: Corner, e: React.PointerEvent) {
    if (locked || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    beginGesture();

    const layer = ref.current?.parentElement;
    if (!layer) {
      endGesture();
      return;
    }

    const orig = {
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
    };
    const origFontSize = el.type === "text" ? el.fontSize : null;

    function onMove(ev: PointerEvent) {
      const rect = layer!.getBoundingClientRect();
      const pointer = clientToPct(ev.clientX, ev.clientY, rect);
      const next = resizeFromCorner(corner, pointer, orig, !ev.shiftKey);
      if (origFontSize != null) {
        const scale = next.width / Math.max(orig.width, 1e-6);
        updateCanvasElement(el.id, {
          ...next,
          fontSize: Math.max(8, origFontSize * scale),
        });
      } else {
        updateCanvasElement(el.id, next);
      }
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      endGesture();
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  return (
    <div
      ref={ref}
      data-canvas-el={el.id}
      role="button"
      tabIndex={0}
      aria-label="Elemento del canvas"
      className={`pointer-events-auto absolute cursor-grab active:cursor-grabbing ${
        selected ? "ring-2 ring-accent" : ""
      } ${locked ? "cursor-default" : ""}`}
      style={{
        left: `${el.x}%`,
        top: `${el.y}%`,
        width: `${el.width}%`,
        height: `${el.height}%`,
        opacity: el.opacity,
        transform: `rotate(${el.rotation}deg)`,
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      {el.type === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={withStudioMediaToken(el.imagePath)}
          alt=""
          className="h-full w-full object-contain"
          draggable={false}
        />
      ) : el.type === "svg" ? (
        renderSvgShape(el.svgId, el.color ?? "#fff")
      ) : (
        <TextElementFace el={el} />
      )}

      {selected && !locked
        ? CORNERS.map((c) => (
            <span
              key={c.id}
              role="button"
              tabIndex={0}
              aria-label={`Redimensionar ${c.id}`}
              title="Arrastra para redimensionar · Shift = libre"
              onPointerDown={(e) => startResize(c.id, e)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect();
                }
              }}
              className={`absolute z-10 h-3 w-3 rounded-sm border-2 border-accent bg-white shadow-sm ${c.className}`}
              style={{ cursor: c.cursor }}
            />
          ))
        : null}
    </div>
  );
}
