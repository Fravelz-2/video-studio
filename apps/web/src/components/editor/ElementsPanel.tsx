"use client";

import { useState } from "react";
import { createId, TEXT_PRESETS, FONT_FAMILIES } from "@video-studio/core";
import type { CanvasElement } from "@video-studio/core";
import {
  getImagePreviewPath,
  IMAGE_CATEGORIES,
  PINNED_IMAGE_ITEMS,
  renderSvgShape,
  SVG_CATEGORIES,
} from "@/lib/openvid/canvas-elements.config";
import { getStudio, useProjectStore } from "@/stores/project-store";

type Mode = "elements" | "text" | "layers";

type Props = { mode?: Mode };

export function ElementsPanel({ mode = "elements" }: Props) {
  const project = useProjectStore((s) => s.project);
  const addCanvasElement = useProjectStore((s) => s.addCanvasElement);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const deleteCanvasElement = useProjectStore((s) => s.deleteCanvasElement);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const studio = getStudio(project);
  const [tab, setTab] = useState<Mode>(mode);

  function addImage(path: string, category: string) {
    const el: CanvasElement = {
      id: createId(),
      type: "image",
      category,
      imagePath: path,
      x: 20,
      y: 20,
      width: 18,
      height: 18,
      rotation: 0,
      opacity: 1,
      zIndex: studio.canvasElements.length + 1,
      visible: true,
      locked: false,
    };
    addCanvasElement(el);
  }

  function addSvg(svgId: string, category: string) {
    const el: CanvasElement = {
      id: createId(),
      type: "svg",
      category,
      svgId,
      color: "#ffffff",
      x: 35,
      y: 35,
      width: 12,
      height: 12,
      rotation: 0,
      opacity: 1,
      zIndex: studio.canvasElements.length + 1,
      visible: true,
      locked: false,
    };
    addCanvasElement(el);
  }

  function addText(sample: string, fontSize: number, weight: "normal" | "medium" | "bold") {
    const el: CanvasElement = {
      id: createId(),
      type: "text",
      content: sample,
      fontSize,
      fontFamily: FONT_FAMILIES[0],
      fontWeight: weight,
      color: "#ffffff",
      x: 25,
      y: 40,
      width: 50,
      height: 12,
      rotation: 0,
      opacity: 1,
      zIndex: studio.canvasElements.length + 1,
      visible: true,
      locked: false,
    };
    addCanvasElement(el);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-3 py-2">
        <h2 className="text-sm font-medium">
          {tab === "text" ? "Texto" : tab === "layers" ? "Capas" : "Elementos"}
        </h2>
      </div>
      <div className="flex border-b border-border text-[11px]">
        {(["elements", "text", "layers"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setTab(m)}
            className={`flex-1 py-1.5 ${
              tab === m ? "border-b-2 border-accent text-accent" : "text-muted"
            }`}
          >
            {m === "elements" ? "Media" : m === "text" ? "Texto" : "Capas"}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === "elements" ? (
          <div className="space-y-3">
            <p className="text-[10px] text-muted uppercase">Destacados</p>
            <div className="grid grid-cols-3 gap-1.5">
              {PINNED_IMAGE_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addImage(item.imagePath, "pinned")}
                  className="aspect-square overflow-hidden rounded border border-border bg-panel-elevated"
                  title={item.name}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getImagePreviewPath(item)}
                    alt={item.name}
                    className="h-full w-full object-contain"
                  />
                </button>
              ))}
            </div>
            <p className="text-[10px] text-muted uppercase">Formas</p>
            <div className="grid grid-cols-3 gap-1.5">
              {SVG_CATEGORIES.flatMap((c) => c.items).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addSvg(item.id, "shapes")}
                  className="flex aspect-square items-center justify-center rounded border border-border bg-panel-elevated p-2 text-white"
                  title={item.name}
                >
                  {renderSvgShape(item.id, "#a855f7")}
                </button>
              ))}
            </div>
            {IMAGE_CATEGORIES.map((cat) => (
              <div key={cat.id}>
                <p className="mb-1 text-[10px] text-muted uppercase">{cat.title}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {cat.items.slice(0, 12).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addImage(item.imagePath, cat.id)}
                      className="aspect-square overflow-hidden rounded border border-border bg-panel-elevated"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={getImagePreviewPath(item)}
                        alt={item.name}
                        className="h-full w-full object-contain"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {tab === "text" ? (
          <div className="space-y-2">
            {TEXT_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => addText(p.sample, p.fontSize, p.weight)}
                className="w-full rounded-md border border-border bg-panel-elevated px-3 py-2 text-left hover:border-accent"
              >
                <span
                  className="block text-foreground"
                  style={{
                    fontSize: Math.min(22, p.fontSize / 2),
                    fontWeight: p.weight === "bold" ? 700 : p.weight === "medium" ? 500 : 400,
                  }}
                >
                  {p.sample}
                </span>
                <span className="text-[10px] text-muted">{p.label}</span>
              </button>
            ))}
          </div>
        ) : null}

        {tab === "layers" ? (
          <ul className="space-y-1">
            {[...studio.canvasElements]
              .sort((a, b) => b.zIndex - a.zIndex)
              .map((el) => (
                <li
                  key={el.id}
                  className={`flex items-center gap-1 rounded border px-2 py-1.5 text-[11px] ${
                    studio.selectedElementId === el.id
                      ? "border-accent bg-accent-soft"
                      : "border-border"
                  }`}
                >
                  <button
                    type="button"
                    className="flex-1 truncate text-left"
                    onClick={() => selectCanvasElement(el.id)}
                  >
                    {el.type === "text"
                      ? el.content
                      : el.type === "svg"
                        ? el.svgId
                        : el.imagePath.split("/").pop()}
                  </button>
                  <button
                    type="button"
                    className="text-muted hover:text-foreground"
                    onClick={() =>
                      updateCanvasElement(el.id, {
                        visible: el.visible === false ? true : false,
                      })
                    }
                    title="Visibilidad"
                  >
                    {el.visible === false ? "👁‍🗨" : "👁"}
                  </button>
                  <button
                    type="button"
                    className="text-danger"
                    onClick={() => deleteCanvasElement(el.id)}
                  >
                    ×
                  </button>
                </li>
              ))}
            {studio.canvasElements.length === 0 ? (
              <p className="text-xs text-muted">Sin capas aún.</p>
            ) : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
