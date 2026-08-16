"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import {
  DropdownItem,
  DropdownSeparator,
} from "@/components/editor/StudioDropdown";
import { PosterPickerDialog } from "@/components/editor/PosterPickerDialog";
import { ProjectsModal } from "@/components/editor/ProjectsModal";
import { SaveTemplateDialog } from "@/components/editor/SaveTemplateDialog";
import { StudioPromptDialog } from "@/components/editor/StudioPromptDialog";
import { TemplatePickerDialog } from "@/components/editor/TemplatePickerDialog";
import { IconMenu } from "@/components/icons";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  onExport: () => void;
  /** Rail opens flyout upward beside the nav; bottom opens above the tab bar. */
  variant?: "rail" | "bottom";
};

function MenuSectionLabel({ children }: { children: string }) {
  return (
    <p
      role="presentation"
      className="px-3 pb-1 pt-2 text-base font-medium uppercase tracking-wide text-muted"
    >
      {children}
    </p>
  );
}

export function StudioMenus({ onExport, variant = "rail" }: Props) {
  const project = useProjectStore((s) => s.project);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const past = useProjectStore((s) => s.past);
  const future = useProjectStore((s) => s.future);
  const splitAtPlayhead = useProjectStore((s) => s.splitAtPlayhead);
  const deleteContextual = useProjectStore((s) => s.deleteContextual);
  const clearSelection = useProjectStore((s) => s.clearSelection);
  const catalogOpen = useProjectStore((s) => s.catalogOpen);
  const inspectorOpen = useProjectStore((s) => s.inspectorOpen);
  const toggleCatalog = useProjectStore((s) => s.toggleCatalog);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  const openModule = useProjectStore((s) => s.openModule);
  const requestSave = useProjectStore((s) => s.requestSave);
  const commit = useProjectStore((s) => s.commit);
  const toggleShortcutsHelp = useProjectStore((s) => s.toggleShortcutsHelp);
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);
  const draftBindings = useProjectStore((s) => s.draftTemplateBindings);

  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [posterPickerOpen, setPosterPickerOpen] = useState(false);
  const [menusOpen, setMenusOpen] = useState(false);

  function close() {
    setNuevoOpen(false);
    setMenusOpen(false);
  }

  const closeEvent = useEffectEvent(close);

  function positionFlyout() {
    const trigger = rootRef.current;
    const flyout = flyoutRef.current;
    if (!trigger || !flyout) return;
    const t = trigger.getBoundingClientRect();
    const f = flyout.getBoundingClientRect();
    const gap = 4;
    let left: number;
    let top: number;
    if (variant === "rail") {
      left = t.right + gap;
      top = t.bottom - f.height;
    } else {
      left = t.left;
      top = t.top - f.height - gap;
    }
    left = Math.min(Math.max(8, left), window.innerWidth - f.width - 8);
    top = Math.min(Math.max(8, top), window.innerHeight - f.height - 8);
    flyout.style.left = `${left}px`;
    flyout.style.top = `${top}px`;
  }

  const positionFlyoutEvent = useEffectEvent(positionFlyout);

  useLayoutEffect(() => {
    if (!menusOpen) return;
    positionFlyoutEvent();
  }, [menusOpen, variant, nuevoOpen, project]);

  useEffect(() => {
    if (!menusOpen) return;

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (nuevoOpen) {
          setNuevoOpen(false);
          return;
        }
        closeEvent();
        return;
      }

      const panel = flyoutRef.current;
      if (!panel) return;
      // Only navigate top-level items (ignore Nuevo submenu panel).
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(':scope [role="menuitem"]'),
      ).filter((el) => !el.closest(`#${CSS.escape(`${baseId}-nuevo-menu`)}`));
      if (items.length === 0) return;
      const currentIndex = items.findIndex((el) => el === document.activeElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next =
          currentIndex < 0
            ? items[0]
            : items[(currentIndex + 1) % items.length];
        next?.focus();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const next =
          currentIndex < 0
            ? items[items.length - 1]
            : items[(currentIndex - 1 + items.length) % items.length];
        next?.focus();
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        items[0]?.focus();
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    }

    function onPointer(e: MouseEvent) {
      if (!(e.target instanceof Node)) return;
      const root = rootRef.current;
      const flyout = flyoutRef.current;
      if (root?.contains(e.target) || flyout?.contains(e.target)) return;
      closeEvent();
    }

    function onReposition() {
      positionFlyoutEvent();
    }

    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    const t = window.setTimeout(() => {
      window.addEventListener("mousedown", onPointer);
      const first = flyoutRef.current?.querySelector<HTMLElement>(
        '[role="menuitem"]',
      );
      first?.focus();
    }, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [menusOpen, nuevoOpen, baseId]);

  function runAndClose(fn: () => void) {
    fn();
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

  const flyoutClass =
    "fixed z-[80] flex max-h-[min(80vh,40rem)] min-w-[14rem] flex-col overflow-y-auto rounded-md border border-border bg-panel-elevated py-1 shadow-xl";

  const flyout =
    menusOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={flyoutRef}
            id={`${baseId}-menu`}
            className={flyoutClass}
            role="menu"
            aria-label="Menú principal"
          >
            <MenuSectionLabel>Proyecto</MenuSectionLabel>
            <div className="relative">
              <button
                type="button"
                id={`${baseId}-nuevo-trigger`}
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={nuevoOpen}
                aria-controls={nuevoOpen ? `${baseId}-nuevo-menu` : undefined}
                onClick={() => setNuevoOpen((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "Enter") {
                    e.preventDefault();
                    setNuevoOpen(true);
                  } else if (e.key === "ArrowLeft" && nuevoOpen) {
                    e.preventDefault();
                    setNuevoOpen(false);
                  }
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left outline-none hover:bg-panel focus-visible:bg-panel"
              >
                <span className="text-xs font-medium text-foreground">
                  Nuevo
                </span>
                <span className="text-base text-muted" aria-hidden>
                  →
                </span>
              </button>
              {nuevoOpen ? (
                <div
                  id={`${baseId}-nuevo-menu`}
                  role="menu"
                  aria-labelledby={`${baseId}-nuevo-trigger`}
                  className="absolute left-full top-0 z-50 ml-1 min-w-[200px] rounded-[var(--panel-radius)] border border-border bg-panel py-1 shadow-xl"
                >
                  <div className="px-1 py-0.5">
                    <CreateProjectButton
                      label="En blanco"
                      onBeforeCreate={close}
                      className="flex w-full flex-col items-start rounded px-2 py-2 text-left text-xs font-medium hover:bg-panel-elevated disabled:opacity-50"
                    />
                  </div>
                  <DropdownItem
                    label="Desde plantilla…"
                    hint="Variables"
                    onClick={() => {
                      setPickerOpen(true);
                      close();
                    }}
                  />
                </div>
              ) : null}
            </div>
            <DropdownItem
              label="Guardar"
              hint="Ctrl+S"
              onClick={() =>
                runAndClose(() => {
                  requestSave();
                })
              }
            />
            {project ? (
              <DropdownItem
                label="Renombrar…"
                onClick={() => {
                  setRenameOpen(true);
                  close();
                }}
              />
            ) : null}
            <DropdownSeparator />
            {project ? (
              <DropdownItem
                label="Guardar como plantilla…"
                onClick={() => {
                  setSaveTemplateOpen(true);
                  close();
                }}
              />
            ) : null}
            {project ? (
              <DropdownItem
                label="Elegir portada…"
                hint="Frame del video"
                onClick={() => {
                  setPosterPickerOpen(true);
                  close();
                }}
              />
            ) : null}
            <DropdownItem
              label="Abrir…"
              hint="Lista y ficha"
              onClick={() =>
                runAndClose(() => {
                  openProjectsModal();
                })
              }
            />
            {project ? (
              <p className="px-3 py-2 font-mono text-base text-muted">
                {project.width}×{project.height} · {project.fps} fps
              </p>
            ) : null}

            <DropdownSeparator />
            <MenuSectionLabel>Editar</MenuSectionLabel>
            <DropdownItem
              label="Deshacer"
              hint="Ctrl+Z"
              onClick={() => {
                if (past.length) runAndClose(undo);
                else close();
              }}
            />
            <DropdownItem
              label="Rehacer"
              hint="Ctrl+Shift+Z"
              onClick={() => {
                if (future.length) runAndClose(redo);
                else close();
              }}
            />
            <DropdownSeparator />
            <DropdownItem
              label="Cortar en playhead"
              hint="S"
              onClick={() => runAndClose(splitAtPlayhead)}
            />
            <DropdownItem
              label="Eliminar y compactar pista"
              hint="Delete · empaqueta clips en la pista"
              danger
              onClick={() => runAndClose(deleteContextual)}
            />
            <DropdownItem
              label="Limpiar selección"
              hint="Esc"
              onClick={() => runAndClose(clearSelection)}
            />
            <DropdownSeparator />
            <DropdownItem
              label="Editar foto"
              hint="/photo"
              onClick={() =>
                runAndClose(() => {
                  window.location.assign("/photo");
                })
              }
            />
            <DropdownItem
              label="Editar fotograma"
              hint="Still → /photo"
              onClick={() => {
                close();
                void (async () => {
                  try {
                    const { openPlayheadInPhoto } = await import(
                      "@/lib/editor-photo-actions"
                    );
                    await openPlayheadInPhoto((href) => {
                      window.location.assign(href);
                    });
                  } catch (err) {
                    useProjectStore
                      .getState()
                      .setEditorNotice(
                        err instanceof Error
                          ? err.message
                          : "No se pudo capturar el fotograma",
                      );
                  }
                })();
              }}
            />
            <DropdownItem
              label="Descargar fotograma"
              onClick={() => {
                close();
                void (async () => {
                  try {
                    const { downloadPlayheadStill } = await import(
                      "@/lib/editor-photo-actions"
                    );
                    await downloadPlayheadStill();
                  } catch (err) {
                    useProjectStore
                      .getState()
                      .setEditorNotice(
                        err instanceof Error
                          ? err.message
                          : "No se pudo descargar el fotograma",
                      );
                  }
                })();
              }}
            />

            <DropdownSeparator />
            <MenuSectionLabel>Ver</MenuSectionLabel>
            <DropdownItem
              label={catalogOpen ? "Ocultar catálogo" : "Mostrar catálogo"}
              onClick={() => runAndClose(toggleCatalog)}
            />
            <DropdownItem
              label={
                inspectorOpen ? "Ocultar inspector" : "Mostrar inspector"
              }
              onClick={() => runAndClose(toggleInspector)}
            />
            <DropdownItem
              label="Abrir Biblioteca"
              onClick={() =>
                runAndClose(() => {
                  openModule("medios");
                })
              }
            />
            <DropdownItem
              label="Abrir IA"
              onClick={() =>
                runAndClose(() => {
                  openModule("ia");
                })
              }
            />
            <DropdownItem
              label="Abrir Subs"
              onClick={() =>
                runAndClose(() => {
                  openModule("texto");
                })
              }
            />
            <DropdownItem
              label="Abrir Mockups"
              onClick={() =>
                runAndClose(() => {
                  openModule("mockups");
                })
              }
            />
            <DropdownItem
              label="Abrir Photo"
              hint="/photo"
              onClick={() => {
                close();
                window.location.assign("/photo");
              }}
            />
            <DropdownItem
              label="Pantalla completa (app)"
              onClick={() => void toggleFullscreen()}
            />

            <DropdownSeparator />
            <MenuSectionLabel>Exportar</MenuSectionLabel>
            <DropdownItem
              label="Exportar MP4…"
              hint="Ctrl+E"
              onClick={() => runAndClose(onExport)}
            />
            <DropdownItem
              label="Abrir fotograma en Photo"
              hint="Still"
              onClick={() => {
                close();
                void (async () => {
                  try {
                    const { openPlayheadInPhoto } = await import(
                      "@/lib/editor-photo-actions"
                    );
                    await openPlayheadInPhoto((href) => {
                      window.location.assign(href);
                    });
                  } catch (err) {
                    useProjectStore
                      .getState()
                      .setEditorNotice(
                        err instanceof Error
                          ? err.message
                          : "No se pudo capturar el fotograma",
                      );
                  }
                })();
              }}
            />
            <DropdownItem
              label="Descargar fotograma"
              onClick={() => {
                close();
                void (async () => {
                  try {
                    const { downloadPlayheadStill } = await import(
                      "@/lib/editor-photo-actions"
                    );
                    await downloadPlayheadStill();
                  } catch (err) {
                    useProjectStore
                      .getState()
                      .setEditorNotice(
                        err instanceof Error
                          ? err.message
                          : "No se pudo descargar el fotograma",
                      );
                  }
                })();
              }}
            />
            <DropdownItem
              label="Ajustes"
              onClick={() =>
                runAndClose(() => {
                  openModule("ajustes");
                })
              }
            />

            <DropdownSeparator />
            <MenuSectionLabel>Ayuda</MenuSectionLabel>
            <DropdownItem
              label="Ir al inicio"
              hint="/"
              onClick={() =>
                runAndClose(() => {
                  window.location.assign("/");
                })
              }
            />
            <DropdownItem
              label="Atajos de teclado"
              hint="? · Shift+/ · Ctrl+/"
              onClick={() =>
                runAndClose(() => {
                  toggleShortcutsHelp();
                })
              }
            />
            <DropdownItem
              label="Documentación"
              hint="/docs"
              onClick={() =>
                runAndClose(() => {
                  window.open("/docs", "_blank", "noopener,noreferrer");
                })
              }
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="relative shrink-0" ref={rootRef}>
        <button
          type="button"
          title="Menú"
          aria-label="Abrir menú principal"
          aria-expanded={menusOpen}
          aria-haspopup="menu"
          aria-controls={menusOpen ? `${baseId}-menu` : undefined}
          onClick={() => {
            if (menusOpen) {
              setNuevoOpen(false);
              setMenusOpen(false);
            } else {
              setMenusOpen(true);
            }
          }}
          className={
            variant === "rail"
              ? "flex w-full flex-col items-center gap-1 rounded-md px-1.5 py-2.5 text-xs text-muted transition-colors hover:bg-panel-elevated hover:text-foreground"
              : "flex shrink-0 flex-col items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted transition-colors hover:bg-panel-elevated hover:text-foreground min-h-11 min-w-[4.25rem]"
          }
        >
          <IconMenu className="h-5 w-5 shrink-0" aria-hidden />
          <span className="w-full max-w-full text-center text-xs leading-tight break-words [overflow-wrap:anywhere]">
            Menú
          </span>
        </button>
      </div>
      {flyout}

      <ProjectsModal />
      <StudioPromptDialog
        open={renameOpen}
        title="Renombrar proyecto"
        label="Nombre"
        defaultValue={project?.name ?? ""}
        confirmLabel="Guardar"
        cancelLabel="Cancelar"
        onClose={() => setRenameOpen(false)}
        onConfirm={(value) => {
          const trimmed = value.trim();
          if (!project || !trimmed) return;
          commit({ ...project, name: trimmed });
          requestSave();
        }}
      />
      <TemplatePickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
      />
      {project ? (
        <SaveTemplateDialog
          open={saveTemplateOpen}
          onClose={() => setSaveTemplateOpen(false)}
          projectId={project.id}
          projectName={project.name}
          bindings={draftBindings}
        />
      ) : null}
      {project ? (
        <PosterPickerDialog
          open={posterPickerOpen}
          onClose={() => setPosterPickerOpen(false)}
          projectId={project.id}
        />
      ) : null}
    </>
  );
}
