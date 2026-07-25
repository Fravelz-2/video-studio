"use client";

import Link from "next/link";
import { useState } from "react";
import {
  IconMaximize,
  IconRedo2,
  IconUndo2,
  IconUpload,
  IconUser,
} from "@/components/icons";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import {
  AccountDropdown,
  HeaderMenus,
  type HeaderMenuId,
} from "@/components/editor/HeaderMenus";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  projectId?: string;
  onExport: () => void;
};

export function TopBar({ projectId: _projectId, onExport }: Props) {
  const [menu, setMenu] = useState<HeaderMenuId>(null);
  const project = useProjectStore((s) => s.project);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const toggleShortcutsHelp = useProjectStore((s) => s.toggleShortcutsHelp);
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);

  const statusLabel =
    saveStatus === "saving"
      ? "Guardando…"
      : saveStatus === "saved"
        ? "Guardado automáticamente"
        : saveStatus === "error"
          ? "Error al guardar"
          : "Listo";

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      /* ignore */
    }
  }

  return (
    <header className="flex min-h-14 shrink-0 items-center gap-4 bg-transparent px-5 py-3">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Link
          href="/"
          className="shrink-0 text-sm font-semibold tracking-tight text-foreground hover:text-accent"
        >
          Video Studio
        </Link>
        <HeaderMenus menu={menu} setMenu={setMenu} onExport={onExport} />
        <div className="hidden items-center gap-1 md:flex">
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
          <button
            type="button"
            onClick={() => {
              setMenu(null);
              openProjectsModal();
            }}
            className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            Proyectos
          </button>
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
          onClick={() => void toggleFullscreen()}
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
        <div className="relative ml-1">
          <button
            type="button"
            title="Cuenta"
            aria-haspopup="menu"
            aria-expanded={menu === "cuenta"}
            onClick={() =>
              setMenu(menu === "cuenta" ? null : "cuenta")
            }
            className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-accent hover:ring-2 hover:ring-accent/40"
          >
            <IconUser className="h-4 w-4" />
          </button>
          <AccountDropdown
            open={menu === "cuenta"}
            onClose={() => setMenu(null)}
          />
        </div>
      </div>
    </header>
  );
}
