"use client";

import {
  IconBot,
  IconClapperboard,
  IconMusic,
  IconSettings,
  IconShapes,
  IconSlidersHorizontal,
  IconSmartphone,
  IconType,
} from "@/components/icons";
import type { EditorModuleId } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";

const MODULES: Array<{
  id: EditorModuleId;
  label: string;
  Icon: typeof IconClapperboard;
  disabled?: boolean;
  /** Last-mile Automate tools get priority; satellites stay available but secondary. */
  satellite?: boolean;
}> = [
  { id: "ia", label: "IA", Icon: IconBot },
  { id: "texto", label: "Subs", Icon: IconType },
  { id: "medios", label: "Medios", Icon: IconClapperboard },
  { id: "audio", label: "Audio", Icon: IconMusic },
  { id: "elementos", label: "Elementos", Icon: IconShapes, satellite: true },
  { id: "filtros", label: "Fondos", Icon: IconSlidersHorizontal, satellite: true },
  { id: "mockups", label: "Mockups", Icon: IconSmartphone, satellite: true },
];

const FOOTER_MODULES: typeof MODULES = [
  { id: "ajustes", label: "Ajustes", Icon: IconSettings },
];

function ModuleButton({
  id,
  label,
  Icon,
  disabled,
  satellite,
  active,
  onSelect,
}: {
  id: EditorModuleId;
  label: string;
  Icon: typeof IconClapperboard;
  disabled?: boolean;
  satellite?: boolean;
  active: boolean;
  onSelect: (id: EditorModuleId) => void;
}) {
  return (
    <button
      type="button"
      title={
        disabled
          ? `${label} (próximamente)`
          : satellite
            ? `${label} (satélite — no foco Automate)`
            : label
      }
      disabled={disabled}
      onClick={() => onSelect(id)}
      className={`flex min-w-0 flex-col items-center gap-1 rounded-md px-1.5 py-2.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? "bg-accent-soft text-accent"
          : satellite
            ? "text-muted/70 hover:bg-panel-elevated hover:text-muted"
            : "text-muted hover:bg-panel-elevated hover:text-foreground"
      }`}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      <span className="w-full max-w-full text-center text-xs leading-tight break-words [overflow-wrap:anywhere]">
        {label}
      </span>
    </button>
  );
}

export function ModuleNav() {
  const activeModule = useProjectStore((s) => s.activeModule);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);

  return (
    <nav
      className="flex w-28 shrink-0 flex-col items-stretch gap-1 overflow-y-auto rounded-[var(--panel-radius)] bg-panel px-1.5 py-4"
      aria-label="Módulos"
    >
      {MODULES.map((m) => (
        <ModuleButton
          key={m.id}
          {...m}
          active={activeModule === m.id}
          onSelect={setActiveModule}
        />
      ))}
      <div className="mt-auto flex flex-col gap-1 pt-2">
        {FOOTER_MODULES.map((m) => (
          <ModuleButton
            key={m.id}
            {...m}
            active={activeModule === m.id}
            onSelect={setActiveModule}
          />
        ))}
      </div>
    </nav>
  );
}

