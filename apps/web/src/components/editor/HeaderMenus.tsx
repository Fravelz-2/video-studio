"use client";

import { useState } from "react";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import {
  DropdownItem,
  DropdownSeparator,
  StudioDropdown,
} from "@/components/editor/StudioDropdown";
import { ProjectsModal } from "@/components/editor/ProjectsModal";
import { useProjectStore } from "@/stores/project-store";

export type HeaderMenuId =
  | "proyecto"
  | "editar"
  | "ver"
  | "exportar"
  | "ayuda"
  | "cuenta"
  | null;

type Props = {
  menu: HeaderMenuId;
  setMenu: (m: HeaderMenuId) => void;
  onExport: () => void;
};

const MENUS: Array<{ id: Exclude<HeaderMenuId, null>; label: string }> = [
  { id: "proyecto", label: "Proyecto" },
  { id: "editar", label: "Editar" },
  { id: "ver", label: "Ver" },
  { id: "exportar", label: "Exportar" },
  { id: "ayuda", label: "Ayuda" },
];

export function HeaderMenus({ menu, setMenu, onExport }: Props) {
  const project = useProjectStore((s) => s.project);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const splitAtPlayhead = useProjectStore((s) => s.splitAtPlayhead);
  const deleteContextual = useProjectStore((s) => s.deleteContextual);
  const clearSelection = useProjectStore((s) => s.clearSelection);
  const catalogOpen = useProjectStore((s) => s.catalogOpen);
  const inspectorOpen = useProjectStore((s) => s.inspectorOpen);
  const toggleCatalog = useProjectStore((s) => s.toggleCatalog);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  const openModule = useProjectStore((s) => s.openModule);
  const requestSave = useProjectStore((s) => s.requestSave);
  const setProject = useProjectStore((s) => s.setProject);
  const toggleShortcutsHelp = useProjectStore((s) => s.toggleShortcutsHelp);
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);

  const [nameDraft, setNameDraft] = useState(project?.name ?? "");
  const [nameMenu, setNameMenu] = useState(menu);
  if (menu !== nameMenu) {
    setNameMenu(menu);
    if (menu === "proyecto") setNameDraft(project?.name ?? "");
  }

  function close() {
    setMenu(null);
  }

  function run(fn: () => void) {
    fn();
    close();
  }

  function renameAndSave() {
    if (!project || !nameDraft.trim()) return;
    setProject({ ...project, name: nameDraft.trim() });
    requestSave();
    close();
  }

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
    close();
  }

  return (
    <>
      <div className="hidden items-center gap-1 md:flex">
        {MENUS.map(({ id, label }) => (
          <div key={id} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menu === id}
              onClick={() => setMenu(menu === id ? null : id)}
              className={`rounded px-2 py-1 text-xs hover:bg-panel-elevated hover:text-foreground ${
                menu === id
                  ? "bg-panel-elevated text-foreground"
                  : "text-muted"
              }`}
            >
              {label}
            </button>

            {id === "proyecto" ? (
              <StudioDropdown open={menu === "proyecto"} onClose={close}>
                <div className="px-3 py-2">
                  <label className="block text-base text-muted">
                    Nombre
                    <input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") renameAndSave();
                      }}
                      className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
                    />
                  </label>
                </div>
                <DropdownItem
                  label="Guardar nombre"
                  hint="Actualiza el título"
                  onClick={renameAndSave}
                />
                <DropdownItem
                  label="Guardar ahora"
                  hint="Ctrl+S"
                  onClick={() =>
                    run(() => {
                      requestSave();
                    })
                  }
                />
                <DropdownSeparator />
                <div className="px-1 py-0.5">
                  <CreateProjectButton
                    label="Nuevo proyecto"
                    className="flex w-full flex-col items-start rounded px-2 py-2 text-left text-xs font-medium hover:bg-panel-elevated disabled:opacity-50"
                  />
                </div>
                <DropdownItem
                  label="Proyectos…"
                  hint="Lista y ficha"
                  onClick={() =>
                    run(() => {
                      openProjectsModal();
                    })
                  }
                />
                {project ? (
                  <>
                    <DropdownSeparator />
                    <p className="px-3 py-2 font-mono text-base text-muted">
                      {project.width}×{project.height} · {project.fps} fps
                    </p>
                  </>
                ) : null}
              </StudioDropdown>
            ) : null}

            {id === "editar" ? (
              <StudioDropdown open={menu === "editar"} onClose={close}>
                <DropdownItem
                  label="Deshacer"
                  hint="Ctrl+Z"
                  onClick={() => run(undo)}
                />
                <DropdownItem
                  label="Rehacer"
                  hint="Ctrl+Shift+Z"
                  onClick={() => run(redo)}
                />
                <DropdownSeparator />
                <DropdownItem
                  label="Cortar en playhead"
                  hint="S"
                  onClick={() => run(splitAtPlayhead)}
                />
                <DropdownItem
                  label="Eliminar selección"
                  hint="Delete"
                  danger
                  onClick={() => run(deleteContextual)}
                />
                <DropdownItem
                  label="Limpiar selección"
                  hint="Esc"
                  onClick={() => run(clearSelection)}
                />
              </StudioDropdown>
            ) : null}

            {id === "ver" ? (
              <StudioDropdown open={menu === "ver"} onClose={close}>
                <DropdownItem
                  label={
                    catalogOpen ? "Ocultar catálogo" : "Mostrar catálogo"
                  }
                  onClick={() => run(toggleCatalog)}
                />
                <DropdownItem
                  label={
                    inspectorOpen ? "Ocultar inspector" : "Mostrar inspector"
                  }
                  onClick={() => run(toggleInspector)}
                />
                <DropdownItem
                  label="Abrir Biblioteca"
                  onClick={() =>
                    run(() => {
                      openModule("medios");
                    })
                  }
                />
                <DropdownItem
                  label="Pantalla completa"
                  onClick={() => void toggleFullscreen()}
                />
              </StudioDropdown>
            ) : null}

            {id === "exportar" ? (
              <StudioDropdown open={menu === "exportar"} onClose={close}>
                <DropdownItem
                  label="Abrir Ajustes / export"
                  hint="Ctrl+E"
                  onClick={() =>
                    run(() => {
                      openModule("ajustes");
                      onExport();
                    })
                  }
                />
                <DropdownItem
                  label="Abrir IA / automatizar"
                  onClick={() =>
                    run(() => {
                      openModule("ia");
                    })
                  }
                />
              </StudioDropdown>
            ) : null}

            {id === "ayuda" ? (
              <StudioDropdown open={menu === "ayuda"} onClose={close}>
                <DropdownItem
                  label="Atajos de teclado"
                  hint="? · Ctrl+/"
                  onClick={() =>
                    run(() => {
                      toggleShortcutsHelp();
                    })
                  }
                />
                <DropdownSeparator />
                <div className="max-w-[260px] px-3 py-2 text-base text-muted">
                  <p className="text-xs font-medium text-foreground">
                    Acerca de Video Studio
                  </p>
                  <p className="mt-1">
                    Editor híbrido: automatización + timeline. Worker local con{" "}
                    <code className="text-foreground">pnpm worker</code>.
                  </p>
                </div>
              </StudioDropdown>
            ) : null}
          </div>
        ))}
      </div>

      <ProjectsModal />
    </>
  );
}

export function AccountDropdown({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <StudioDropdown open={open} onClose={onClose} align="right">
      <div className="max-w-[240px] px-3 py-2 text-base text-muted">
        <p>
          Sesión local: no hay login. Los proyectos se guardan en SQLite
          (`storage/dev.db`).
        </p>
      </div>
      <DropdownItem label="Cerrar" onClick={onClose} />
    </StudioDropdown>
  );
}
