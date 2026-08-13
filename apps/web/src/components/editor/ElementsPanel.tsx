"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { createId, TEXT_PRESETS, FONT_FAMILIES } from "@video-studio/core";
import type { CanvasElement } from "@video-studio/core";
import {
  getImagePreviewPath,
  IMAGE_CATEGORIES,
  PINNED_IMAGE_ITEMS,
  renderSvgShape,
  SVG_CATEGORIES,
} from "@/lib/openvid/canvas-elements.config";
import {
  STUDIO_CATALOG_ELEMENT_DRAG,
  useCatalogElementDraggable,
  type StudioCatalogElementDragData,
} from "@/lib/drag-and-drop";
import { getStudio, useProjectStore } from "@/stores/project-store";

type Mode = "elements" | "text" | "layers";

type Props = { mode?: Mode };

function timedDefaults() {
  const start = Math.max(0, useProjectStore.getState().playhead);
  return { start, duration: 10 };
}

function CatalogTile({
  payload,
  title,
  className,
  onClick,
  children,
}: {
  payload: StudioCatalogElementDragData;
  title?: string;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useCatalogElementDraggable(ref, payload, true);
  return (
    <button
      ref={ref}
      type="button"
      title={title ?? "Clic para añadir · arrastra al preview o timeline"}
      onClick={onClick}
      className={className}
    >
      {children}
    </button>
  );
}

export function ElementsPanel({ mode = "elements" }: Props) {
  const project = useProjectStore((s) => s.project);
  const addCanvasElement = useProjectStore((s) => s.addCanvasElement);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const deleteCanvasElement = useProjectStore((s) => s.deleteCanvasElement);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const openModule = useProjectStore((s) => s.openModule);
  const studio = getStudio(project);
  const [showLayers, setShowLayers] = useState(false);
  const tab: Mode = showLayers
    ? "layers"
    : mode === "text"
      ? "text"
      : "elements";

  function chooseTab(next: Mode) {
    if (next === "layers") {
      setShowLayers(true);
      return;
    }
    setShowLayers(false);
    if (next === "text") openModule("texto");
    else if (next === "elements") openModule("elementos");
  }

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
      ...timedDefaults(),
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
      ...timedDefaults(),
    };
    addCanvasElement(el);
  }

  function addText(
    sample: string,
    fontSize: number,
    weight: "normal" | "medium" | "bold",
  ) {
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
      ...timedDefaults(),
    };
    addCanvasElement(el);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">
          {tab === "text" ? "Texto" : tab === "layers" ? "Capas" : "Elementos"}
        </h2>
        {tab !== "layers" ? (
          <p className="text-base text-muted">
            Clic o arrastra al preview / timeline (10 s)
          </p>
        ) : null}
      </div>
      <div className="flex border-b border-border text-base">
        {(["elements", "text", "layers"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => chooseTab(m)}
            className={`flex-1 py-1.5 ${
              tab === m ? "border-b-2 border-accent text-accent" : "text-muted"
            }`}
          >
            {m === "elements" ? "Media" : m === "text" ? "Texto" : "Capas"}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {tab === "elements" ? (
          <div className="space-y-3">
            <p className="text-base text-muted uppercase">Destacados</p>
            <div className="grid grid-cols-3 gap-1.5">
              {PINNED_IMAGE_ITEMS.map((item) => (
                <CatalogTile
                  key={item.id}
                  title={item.name}
                  payload={{
                    type: STUDIO_CATALOG_ELEMENT_DRAG,
                    kind: "image",
                    category: "pinned",
                    imagePath: item.imagePath,
                    label: item.name,
                  }}
                  onClick={() => addImage(item.imagePath, "pinned")}
                  className="relative aspect-square cursor-grab overflow-hidden rounded border border-border bg-panel-elevated active:cursor-grabbing"
                >
                  <Image
                    src={getImagePreviewPath(item)}
                    alt={item.name}
                    fill
                    sizes="120px"
                    className="object-contain"
                    draggable={false}
                  />
                </CatalogTile>
              ))}
            </div>
            <p className="text-base text-muted uppercase">Formas</p>
            <div className="grid grid-cols-3 gap-1.5">
              {SVG_CATEGORIES.flatMap((c) =>
                c.items.map((item) => (
                  <CatalogTile
                    key={item.id}
                    title={item.name}
                    payload={{
                      type: STUDIO_CATALOG_ELEMENT_DRAG,
                      kind: "svg",
                      category: "shapes",
                      svgId: item.id,
                      label: item.name,
                    }}
                    onClick={() => addSvg(item.id, "shapes")}
                    className="flex aspect-square cursor-grab items-center justify-center rounded border border-border bg-panel-elevated p-2 text-white active:cursor-grabbing"
                  >
                    {renderSvgShape(item.id, "#a855f7")}
                  </CatalogTile>
                )),
              )}
            </div>
            {IMAGE_CATEGORIES.map((cat) => (
              <div key={cat.id}>
                <p className="mb-1 text-base text-muted uppercase">{cat.title}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {cat.items.slice(0, 12).map((item) => (
                    <CatalogTile
                      key={item.id}
                      title={item.name}
                      payload={{
                        type: STUDIO_CATALOG_ELEMENT_DRAG,
                        kind: "image",
                        category: cat.id,
                        imagePath: item.imagePath,
                        label: item.name,
                      }}
                      onClick={() => addImage(item.imagePath, cat.id)}
                      className="relative aspect-square cursor-grab overflow-hidden rounded border border-border bg-panel-elevated active:cursor-grabbing"
                    >
                      <Image
                        src={getImagePreviewPath(item)}
                        alt={item.name}
                        fill
                        sizes="120px"
                        className="object-contain"
                        draggable={false}
                      />
                    </CatalogTile>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {tab === "text" ? (
          <div className="space-y-2">
            {TEXT_PRESETS.map((p) => (
              <CatalogTile
                key={p.label}
                title={p.label}
                payload={{
                  type: STUDIO_CATALOG_ELEMENT_DRAG,
                  kind: "text",
                  content: p.sample,
                  fontSize: p.fontSize,
                  fontWeight: p.weight,
                  label: p.label,
                }}
                onClick={() => addText(p.sample, p.fontSize, p.weight)}
                className="w-full cursor-grab rounded-md border border-border bg-panel-elevated px-3 py-2 text-left hover:border-accent active:cursor-grabbing"
              >
                <span
                  className="block text-foreground"
                  style={{
                    fontSize: Math.min(22, p.fontSize / 2),
                    fontWeight:
                      p.weight === "bold"
                        ? 700
                        : p.weight === "medium"
                          ? 500
                          : 400,
                  }}
                >
                  {p.sample}
                </span>
                <span className="text-base text-muted">{p.label}</span>
              </CatalogTile>
            ))}
          </div>
        ) : null}

        {tab === "layers" ? (
          <ul className="space-y-1">
            {studio.canvasElements
              .toSorted((a, b) => b.zIndex - a.zIndex)
              .map((el) => (
                <li
                  key={el.id}
                  className={`flex items-center gap-1 rounded border px-2 py-1.5 text-base ${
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
                    aria-label={
                      el.visible === false ? "Mostrar capa" : "Ocultar capa"
                    }
                  >
                    {el.visible === false ? "👁‍🗨" : "👁"}
                  </button>
                  <button
                    type="button"
                    className="text-danger"
                    aria-label="Eliminar capa"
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
