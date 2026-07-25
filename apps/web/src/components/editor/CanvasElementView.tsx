"use client";

import { useRef } from "react";
import type { CanvasElement } from "@video-studio/core";
import { renderSvgShape } from "@/lib/openvid/canvas-elements.config";
import { useCanvasElementDraggable } from "@/lib/drag-and-drop";

type Props = {
  el: CanvasElement;
  selected: boolean;
  onSelect: () => void;
};

export function CanvasElementView({ el, selected, onSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useCanvasElementDraggable(ref, el.id, true);

  return (
    <div
      ref={ref}
      data-canvas-el={el.id}
      role="button"
      tabIndex={0}
      aria-label="Elemento del canvas"
      className={`pointer-events-auto absolute cursor-grab active:cursor-grabbing ${
        selected ? "ring-2 ring-accent" : ""
      }`}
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
          src={el.imagePath}
          alt=""
          className="h-full w-full object-contain"
          draggable={false}
        />
      ) : el.type === "svg" ? (
        renderSvgShape(el.svgId, el.color ?? "#fff")
      ) : (
        <div
          className="flex h-full w-full items-center justify-center text-center"
          style={{
            color: el.color,
            fontSize: el.fontSize / 3,
            fontFamily: el.fontFamily,
            fontWeight:
              el.fontWeight === "bold"
                ? 700
                : el.fontWeight === "medium"
                  ? 500
                  : 400,
          }}
        >
          {el.content}
        </div>
      )}
    </div>
  );
}
