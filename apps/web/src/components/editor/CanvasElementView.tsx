"use client";

import { useRef } from "react";
import Image from "next/image";
import type { CanvasElement } from "@video-studio/core";
import {
  COMPOSITION_REF_HEIGHT,
  cssTextBackground,
  resolveTextBackgroundFit,
  resolveTextCornerRadii,
  resolveTextPadding,
} from "@video-studio/core";
import {
  clientToCompositionPct,
  resizeFromCorner,
  type CanvasCorner,
} from "@/lib/canvas-element-geometry";
import { renderSvgShape } from "@/lib/openvid/canvas-elements.config";
import { useCanvasElementDraggable } from "@/lib/drag-and-drop";
import { withStudioMediaToken } from "@/lib/media-url";
import { useProjectStore } from "@/stores/project-store";

type Corner = CanvasCorner;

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
      className={`box-border flex items-start justify-start overflow-hidden whitespace-pre-wrap break-words text-left leading-tight ${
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
  const ref = useRef<HTMLButtonElement>(null);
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

    // Must use the composition layer (same space as el.x/y/width/height %),
    // not the element wrapper — otherwise the pointer is in element-local %.
    const layer = ref.current?.closest(
      "[data-canvas-layer]",
    ) as HTMLElement | null;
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

    function onMove(ev: PointerEvent) {
      const rect = layer!.getBoundingClientRect();
      const pointer = clientToCompositionPct(ev.clientX, ev.clientY, rect);
      const next = resizeFromCorner(corner, pointer, orig, !ev.shiftKey);
      updateCanvasElement(el.id, next);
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
      data-canvas-el={el.id}
      className={`pointer-events-auto absolute ${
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
    >
      <button
        type="button"
        ref={ref}
        aria-label="Elemento del canvas"
        className={`h-full w-full cursor-grab border-0 bg-transparent p-0 active:cursor-grabbing ${
          locked ? "cursor-default" : ""
        }`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        {el.type === "image" ? (
          <div className="relative h-full w-full">
            <Image
              src={withStudioMediaToken(el.imagePath)}
              alt=""
              fill
              unoptimized
              sizes="100vw"
              className="object-contain"
              draggable={false}
            />
          </div>
        ) : el.type === "svg" ? (
          renderSvgShape(el.svgId, el.color ?? "#fff")
        ) : (
          <TextElementFace el={el} />
        )}
      </button>

      {selected && !locked
        ? CORNERS.map((c) => (
            <span
              key={c.id}
              aria-hidden
              title="Arrastra para redimensionar · Shift = libre"
              onPointerDown={(e) => startResize(c.id, e)}
              className={`absolute z-10 h-3 w-3 rounded-sm border-2 border-accent bg-white shadow-sm ${c.className}`}
              style={{ cursor: c.cursor }}
            />
          ))
        : null}
    </div>
  );
}
