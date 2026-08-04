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
  StudioDropdown,
} from "@/components/editor/StudioDropdown";
import { PosterPickerDialog } from "@/components/editor/PosterPickerDialog";
import { ProjectsModal } from "@/components/editor/ProjectsModal";
import { SaveTemplateDialog } from "@/components/editor/SaveTemplateDialog";
import { TemplatePickerDialog } from "@/components/editor/TemplatePickerDialog";
import { IconMenu } from "@/components/icons";
import { useProjectStore } from "@/stores/project-store";

export type StudioMenuId =
  | "proyecto"
  | "editar"
  | "ver"
  | "exportar"
  | "ayuda"
  | null;

type Props = {
  onExport: () => void;
  /** Rail opens flyout upward beside the nav; bottom opens above the tab bar. */
  variant?: "rail" | "bottom";
};

const MENUS: Array<{ id: Exclude<StudioMenuId, null>; label: string }> = [
  { id: "proyecto", label: "Proyecto" },
  { id: "editar", label: "Editar" },
  { id: "ver", label: "Ver" },
  { id: "exportar", label: "Exportar" },
  { id: "ayuda", label: "Ayuda" },
];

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
  const [menu, setMenu] = useState<StudioMenuId>(null);
  const [nameDraft, setNameDraft] = useState(project?.name ?? "");
  const [nameMenu, setNameMenu] = useState(menu);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [posterPickerOpen, setPosterPickerOpen] = useState(false);
  const [menusOpen, setMenusOpen] = useState(false);

  // Reset draft when opening the project menu (React "adjust state during render").
  if (menu !== nameMenu) {
    setNameMenu(menu);
    if (menu === "proyecto") setNameDraft(project?.name ?? "");
  }

  function close() {
    setMenu(null);
    setMenusOpen(false);
  }

  function closeSubmenu() {
    setMenu(null);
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
  }, [menusOpen, variant]);

  useEffect(() => {
    if (!menusOpen) return;

    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (menu) {
        setMenu(null);
        return;
      }
      closeEvent();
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
    }, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [menusOpen, menu]);

  function runAndClose(fn: () => void) {
    fn();
    close();
  }

  function renameAndSave() {
    if (!project || !nameDraft.trim()) return;
    commit({ ...project, name: nameDraft.trim() });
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

  function triggerId(id: string) {
    return `${baseId}-trigger-${id}`;
  }

  function menuPanelId(id: string) {
    return `${baseId}-menu-${id}`;
  }

  const flyoutClass =
    "fixed z-[80] flex min-w-[10rem] flex-col gap-0.5 rounded-md border border-border bg-panel-elevated p-1 shadow-xl";

  const flyout =
    menusOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={flyoutRef}
            className={flyoutClass}
            role="menubar"
            aria-label="Menú principal"
          >
            {MENUS.map(({ id, label }) => (
              <div key={id} className="relative">
                <button
                  type="button"
                  id={triggerId(id)}
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={menu === id}
                  aria-controls={menu === id ? menuPanelId(id) : undefined}
                  onClick={() => setMenu(menu === id ? null : id)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" && menu !== id) {
                      e.preventDefault();
                      setMenu(id);
                    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      const idx = MENUS.findIndex((m) => m.id === id);
                      const next =
                        e.key === "ArrowRight"
                          ? MENUS[(idx + 1) % MENUS.length]!
                          : MENUS[(idx - 1 + MENUS.length) % MENUS.length]!;
                      setMenu(next.id);
                      requestAnimationFrame(() => {
                        document.getElementById(triggerId(next.id))?.focus();
                      });
                    }
                  }}
                  className={`min-h-10 w-full rounded px-3 py-2 text-left text-xs hover:bg-panel hover:text-foreground ${
                    menu === id
                      ? "bg-panel text-foreground"
                      : "text-muted"
                  }`}
                >
                  {label}
                </button>

                {id === "proyecto" ? (
                  <StudioDropdown
                    open={menu === "proyecto"}
                    onClose={closeSubmenu}
                    id={menuPanelId("proyecto")}
                    triggerId={triggerId("proyecto")}
                    side={variant === "rail" ? "right" : "top"}
                  >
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
                        runAndClose(() => {
                          requestSave();
                        })
                      }
                    />
                    <DropdownSeparator />
                    <div className="px-1 py-0.5">
                      <CreateProjectButton
                        label="En blanco"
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
                      label="Proyectos…"
                      hint="Lista y ficha"
                      onClick={() =>
                        runAndClose(() => {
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
                  <StudioDropdown
                    open={menu === "editar"}
                    onClose={closeSubmenu}
                    id={menuPanelId("editar")}
                    triggerId={triggerId("editar")}
                    side={variant === "rail" ? "right" : "top"}
                  >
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
                  </StudioDropdown>
                ) : null}

                {id === "ver" ? (
                  <StudioDropdown
                    open={menu === "ver"}
                    onClose={closeSubmenu}
                    id={menuPanelId("ver")}
                    triggerId={triggerId("ver")}
                    side={variant === "rail" ? "right" : "top"}
                  >
                    <DropdownItem
                      label={
                        catalogOpen ? "Ocultar catálogo" : "Mostrar catálogo"
                      }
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
                  </StudioDropdown>
                ) : null}

                {id === "exportar" ? (
                  <StudioDropdown
                    open={menu === "exportar"}
                    onClose={closeSubmenu}
                    id={menuPanelId("exportar")}
                    triggerId={triggerId("exportar")}
                    side={variant === "rail" ? "right" : "top"}
                  >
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
                  </StudioDropdown>
                ) : null}

                {id === "ayuda" ? (
                  <StudioDropdown
                    open={menu === "ayuda"}
                    onClose={closeSubmenu}
                    id={menuPanelId("ayuda")}
                    triggerId={triggerId("ayuda")}
                    side={variant === "rail" ? "right" : "top"}
                  >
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
                  </StudioDropdown>
                ) : null}
              </div>
            ))}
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
          onClick={() => {
            if (menusOpen) {
              setMenu(null);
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
