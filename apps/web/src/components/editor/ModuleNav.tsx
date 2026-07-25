"use client";

import {
  IconBot,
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
  { id: "ia", label: "IA", Icon: IconBot },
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
      className="flex w-28 shrink-0 flex-col items-stretch gap-1 overflow-y-auto rounded-[var(--panel-radius)] bg-panel px-1.5 py-4"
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
            className={`flex min-w-0 flex-col items-center gap-1 rounded-md px-1.5 py-2.5 text-xs transition-colors ${
              active
                ? "bg-accent-soft text-accent"
                : "text-muted hover:bg-panel-elevated hover:text-foreground"
            }`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="w-full max-w-full text-center text-xs leading-tight break-words [overflow-wrap:anywhere]">
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
