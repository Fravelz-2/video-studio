"use client";

import {
  IconClapperboard,
  IconLayers2,
  IconMusic,
  IconSettings,
  IconShapes,
  IconSlidersHorizontal,
  IconSparkles,
  IconType,
} from "@/components/icons";
import type { EditorModuleId } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";

const MODULES: Array<{
  id: EditorModuleId;
  label: string;
  Icon: typeof IconClapperboard;
}> = [
  { id: "medios", label: "Medios", Icon: IconClapperboard },
  { id: "texto", label: "Texto", Icon: IconType },
  { id: "transiciones", label: "Transiciones", Icon: IconLayers2 },
  { id: "efectos", label: "Efectos", Icon: IconSparkles },
  { id: "filtros", label: "Filtros", Icon: IconSlidersHorizontal },
  { id: "elementos", label: "Elementos", Icon: IconShapes },
  { id: "audio", label: "Audio", Icon: IconMusic },
  { id: "titulos", label: "Títulos", Icon: IconType },
  { id: "ajustes", label: "Ajustes", Icon: IconSettings },
];

export function ModuleNav() {
  const activeModule = useProjectStore((s) => s.activeModule);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);

  return (
    <nav
      className="flex w-24 shrink-0 flex-col items-center gap-1.5 overflow-y-auto bg-panel px-2.5 py-4"
      aria-label="Módulos"
    >
      {MODULES.map(({ id, label, Icon }) => {
        const active = activeModule === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            onClick={() => setActiveModule(id)}
            className={`flex w-full flex-col items-center gap-1.5 rounded-md px-2.5 py-3.5 text-xs transition-colors ${
              active
                ? "bg-accent-soft text-accent"
                : "text-muted hover:bg-panel-elevated hover:text-foreground"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="leading-tight">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
