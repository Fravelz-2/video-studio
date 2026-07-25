"use client";

import Link from "next/link";
import {
  IconMaximize,
  IconRedo2,
  IconUndo2,
  IconUpload,
  IconUser,
} from "@/components/icons";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  projectId?: string;
  onExport: () => void;
};

const MENUS = ["Proyecto", "Editar", "Ver", "Exportar", "Ayuda"] as const;

export function TopBar({ projectId, onExport }: Props) {
  const project = useProjectStore((s) => s.project);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const toggleShortcutsHelp = useProjectStore((s) => s.toggleShortcutsHelp);

  const statusLabel =
    saveStatus === "saving"
      ? "Guardando…"
      : saveStatus === "saved"
        ? "Guardado automáticamente"
        : saveStatus === "error"
          ? "Error al guardar"
          : "Listo";

  return (
    <header className="flex min-h-14 shrink-0 items-center gap-4 bg-transparent px-5 py-3">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Link
          href="/"
          className="shrink-0 text-sm font-semibold tracking-tight text-foreground hover:text-accent"
        >
          Video Studio
        </Link>
        <div className="hidden items-center gap-1 md:flex">
          {MENUS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                if (m === "Exportar") {
                  setActiveModule("ajustes");
                  onExport();
                }
                if (m === "Ayuda") {
                  toggleShortcutsHelp();
                }
              }}
              className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              {m}
            </button>
          ))}
          <button
            type="button"
            title="Atajos de teclado (?)"
            onClick={() => toggleShortcutsHelp()}
            className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            ?
          </button>
          <CreateProjectButton
            label="Nuevo"
            className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-50"
          />
          <Link
            href={projectId ? `/projects/${projectId}` : "/projects"}
            className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            Proyectos
          </Link>
        </div>
      </div>

      <div className="flex flex-col items-center text-center">
        <span className="max-w-[220px] truncate text-xs font-medium">
          {project?.name ?? "Proyecto sin título"}
        </span>
        <span className="text-base text-muted">{statusLabel}</span>
      </div>

      <div className="flex flex-1 items-center justify-end gap-1.5">
        <button
          type="button"
          title="Deshacer"
          onClick={() => undo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconUndo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Rehacer"
          onClick={() => redo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconRedo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Pantalla completa"
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconMaximize className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveModule("ajustes");
            onExport();
          }}
          className="ml-1 inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
        >
          <IconUpload className="h-3.5 w-3.5" />
          Exportar
        </button>
        <span className="ml-1 flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-accent">
          <IconUser className="h-4 w-4" />
        </span>
      </div>
    </header>
  );
}
