"use client";

import type { EditorModuleId } from "@/stores/project-store";

const CATALOG: Record<
  Exclude<EditorModuleId, "medios" | "ajustes" | "ia" | "mockups">,
  { title: string; items: string[] }
> = {
  texto: {
    title: "Texto",
    items: ["Título", "Subtítulo", "Lower third", "Créditos", "Caption"],
  },
  transiciones: {
    title: "Transiciones",
    items: ["Fundido", "Disolver", "Wipe", "Zoom", "Slide"],
  },
  efectos: {
    title: "Efectos",
    items: ["Glow", "Blur", "Shake", "Vignette", "Glitch"],
  },
  filtros: {
    title: "Filtros",
    items: ["Cine", "B&N", "Warm", "Cool", "Vintage"],
  },
  elementos: {
    title: "Elementos",
    items: ["Flecha", "Círculo", "Sticker", "Frame", "Shape"],
  },
  audio: {
    title: "Audio",
    items: ["SFX whoosh", "Click", "Ambient", "Riser", "Hit"],
  },
  titulos: {
    title: "Títulos",
    items: ["Intro", "Outro", "Capítulo", "Nombre", "Location"],
  },
};

type Props = {
  moduleId: Exclude<EditorModuleId, "medios" | "ajustes" | "ia" | "mockups">;
};

export function ModulePlaceholder({ moduleId }: Props) {
  const cat = CATALOG[moduleId];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">{cat.title}</h2>
        <p className="text-base text-muted">Catálogo — próximamente</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        <div className="grid grid-cols-2 gap-2">
          {cat.items.map((item) => (
            <button
              key={item}
              type="button"
              disabled
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-border bg-panel-elevated text-xs text-muted opacity-70"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded bg-accent-soft text-sm font-semibold text-accent">
                Aa
              </span>
              {item}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
