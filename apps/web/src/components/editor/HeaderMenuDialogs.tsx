"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import {
  MenuAction,
  StudioDialog,
} from "@/components/editor/StudioDialog";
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
  onClose: () => void;
  projectId?: string;
  onExport: () => void;
};

export function HeaderMenuDialogs({
  menu,
  onClose,
  projectId,
  onExport,
}: Props) {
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
  const [nameDraft, setNameDraft] = useState(project?.name ?? "");
  const [prevMenu, setPrevMenu] = useState(menu);

  if (menu !== prevMenu) {
    setPrevMenu(menu);
    if (menu === "proyecto") {
      setNameDraft(project?.name ?? "");
    }
  }

  useEffect(() => {
    if (!menu) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, onClose]);

  function renameAndSave() {
    if (!project || !nameDraft.trim()) return;
    setProject({ ...project, name: nameDraft.trim() });
    requestSave();
    onClose();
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
    onClose();
  }

  return (
    <>
      <StudioDialog
        open={menu === "proyecto"}
        title="Proyecto"
        onClose={onClose}
      >
        <div className="space-y-3">
          <label className="block text-base text-muted">
            Nombre
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2.5 py-2 text-xs outline-none focus:border-accent"
            />
          </label>
          <MenuAction
            label="Guardar nombre"
            hint="Actualiza el título y guarda el proyecto"
            onClick={renameAndSave}
          />
          <MenuAction
            label="Guardar ahora"
            hint="Ctrl+S — fuerza persistencia"
            onClick={() => {
              requestSave();
              onClose();
            }}
          />
          <CreateProjectButton
            label="Nuevo proyecto"
            className="flex w-full flex-col items-start rounded-lg border border-border px-3 py-2.5 text-left text-xs font-medium hover:border-accent hover:bg-panel-elevated disabled:opacity-50"
          />
          <Link
            href={projectId ? `/projects/${projectId}` : "/projects"}
            onClick={onClose}
            className="flex w-full flex-col items-start rounded-lg border border-border px-3 py-2.5 text-left hover:border-accent hover:bg-panel-elevated"
          >
            <span className="text-xs font-medium">Abrir ficha / lista</span>
            <span className="mt-0.5 text-base text-muted">
              Ir a /projects
            </span>
          </Link>
          {project ? (
            <p className="rounded-lg border border-border bg-panel-elevated px-3 py-2 font-mono text-base text-muted">
              {project.width}×{project.height} · {project.fps} fps
              <br />
              id: {project.id}
            </p>
          ) : null}
        </div>
      </StudioDialog>

      <StudioDialog open={menu === "editar"} title="Editar" onClose={onClose}>
        <div className="space-y-2">
          <MenuAction
            label="Deshacer"
            hint="Ctrl+Z"
            onClick={() => {
              undo();
              onClose();
            }}
          />
          <MenuAction
            label="Rehacer"
            hint="Ctrl+Shift+Z"
            onClick={() => {
              redo();
              onClose();
            }}
          />
          <MenuAction
            label="Cortar en playhead"
            hint="S — divide el clip seleccionado"
            onClick={() => {
              splitAtPlayhead();
              onClose();
            }}
          />
          <MenuAction
            label="Eliminar selección"
            hint="Delete — elemento, zoom o clip"
            danger
            onClick={() => {
              deleteContextual();
              onClose();
            }}
          />
          <MenuAction
            label="Limpiar selección"
            hint="Esc"
            onClick={() => {
              clearSelection();
              onClose();
            }}
          />
        </div>
      </StudioDialog>

      <StudioDialog open={menu === "ver"} title="Ver" onClose={onClose}>
        <div className="space-y-2">
          <MenuAction
            label={catalogOpen ? "Ocultar panel de catálogo" : "Mostrar catálogo"}
            hint="Biblioteca, IA, elementos…"
            onClick={() => {
              toggleCatalog();
              onClose();
            }}
          />
          <MenuAction
            label={
              inspectorOpen ? "Ocultar inspector" : "Mostrar inspector"
            }
            hint="Video / Audio / Color / Efectos"
            onClick={() => {
              toggleInspector();
              onClose();
            }}
          />
          <MenuAction
            label="Abrir Biblioteca"
            onClick={() => {
              openModule("medios");
              onClose();
            }}
          />
          <MenuAction
            label="Pantalla completa"
            hint="F11 / botón del header"
            onClick={() => void toggleFullscreen()}
          />
        </div>
      </StudioDialog>

      <StudioDialog
        open={menu === "exportar"}
        title="Exportar"
        onClose={onClose}
      >
        <div className="space-y-2">
          <p className="text-base text-muted">
            El export vive en Ajustes (mockups + exportación cliente) y en el
            panel IA para jobs del worker.
          </p>
          <MenuAction
            label="Abrir Ajustes / export"
            hint="Ctrl+E"
            onClick={() => {
              openModule("ajustes");
              onExport();
              onClose();
            }}
          />
          <MenuAction
            label="Abrir IA / automatizar"
            hint="Presets y jobs FFmpeg"
            onClick={() => {
              openModule("ia");
              onClose();
            }}
          />
        </div>
      </StudioDialog>

      <StudioDialog open={menu === "ayuda"} title="Ayuda" onClose={onClose} wide>
        <div className="space-y-2">
          <MenuAction
            label="Atajos de teclado"
            hint="? · Ctrl+/"
            onClick={() => {
              onClose();
              toggleShortcutsHelp();
            }}
          />
          <div className="rounded-lg border border-border bg-panel-elevated px-3 py-3 text-base text-muted">
            <p className="text-xs font-medium text-foreground">
              Acerca de Video Studio
            </p>
            <p className="mt-1">
              Editor híbrido: automatización + timeline. Assets OpenVid bajo
              PolyForm Noncommercial. Worker local con{" "}
              <code className="text-foreground">pnpm worker</code>.
            </p>
          </div>
        </div>
      </StudioDialog>

      <StudioDialog open={menu === "cuenta"} title="Cuenta" onClose={onClose}>
        <div className="space-y-2 text-base text-muted">
          <p>
            Sesión local: no hay login. Los proyectos se guardan en SQLite
            (`storage/dev.db`).
          </p>
          <MenuAction label="Cerrar" onClick={onClose} />
        </div>
      </StudioDialog>
    </>
  );
}
