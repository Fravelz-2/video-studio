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

const BOTTOM_MODULES = [...MODULES, ...FOOTER_MODULES];

function ModuleButton({
  id,
  label,
  Icon,
  disabled,
  satellite,
  active,
  onSelect,
  compact,
}: {
  id: EditorModuleId;
  label: string;
  Icon: typeof IconClapperboard;
  disabled?: boolean;
  satellite?: boolean;
  active: boolean;
  onSelect: (id: EditorModuleId) => void;
  compact?: boolean;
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
      className={`flex shrink-0 flex-col items-center gap-1 rounded-md text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        compact
          ? "min-h-11 min-w-[4.25rem] px-2 py-1.5"
          : "min-w-0 px-1.5 py-2.5"
      } ${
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

type Props = {
  variant?: "rail" | "bottom";
};

export function ModuleNav({ variant = "rail" }: Props) {
  const activeModule = useProjectStore((s) => s.activeModule);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const openModule = useProjectStore((s) => s.openModule);

  function onSelect(id: EditorModuleId) {
    if (variant === "bottom") {
      openModule(id);
      return;
    }
    setActiveModule(id);
  }

  if (variant === "bottom") {
    return (
      <nav
        className="flex shrink-0 gap-1 overflow-x-auto border-t border-border bg-panel px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
        aria-label="Módulos"
      >
        {BOTTOM_MODULES.map((m) => (
          <ModuleButton
            key={m.id}
            {...m}
            compact
            active={activeModule === m.id}
            onSelect={onSelect}
          />
        ))}
      </nav>
    );
  }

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
          onSelect={onSelect}
        />
      ))}
      <div className="mt-auto flex flex-col gap-1 pt-2">
        {FOOTER_MODULES.map((m) => (
          <ModuleButton
            key={m.id}
            {...m}
            active={activeModule === m.id}
            onSelect={onSelect}
          />
        ))}
      </div>
    </nav>
  );
}
