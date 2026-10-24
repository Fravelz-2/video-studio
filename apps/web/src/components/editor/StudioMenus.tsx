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
import Link from "next/link";
import { CreateProjectButton } from "@/components/CreateProjectButton";
import {
  DropdownItem,
  DropdownSeparator,
  StudioDropdown,
} from "@/components/editor/StudioDropdown";
import { PosterPickerDialog } from "@/components/editor/PosterPickerDialog";
import { ProjectsModal } from "@/components/editor/ProjectsModal";
import { SaveTemplateDialog } from "@/components/editor/SaveTemplateDialog";
import { StudioPromptDialog } from "@/components/editor/StudioPromptDialog";
import { TemplatePickerDialog } from "@/components/editor/TemplatePickerDialog";
import { IconMenu, IconUpload } from "@/components/icons";
import { MenubarProjectTitle } from "@/components/editor/StatusBar";
import { STUDIO_VIEW_MENU } from "@/lib/studio-view-menu";
import { toggleAppFullscreen } from "@/lib/toggle-app-fullscreen";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  onExport: () => void;
  /** Rail/bottom: hamburger. Menubar: always-visible Proyecto/Editar/Ver/Ayuda. */
  variant?: "rail" | "bottom" | "menubar";
};

type MenuId = "proyecto" | "editar" | "ver" | "ayuda";

const TOP_MENUS: Array<{ id: MenuId; label: string }> = [
  { id: "proyecto", label: "Proyecto" },
  { id: "editar", label: "Editar" },
  { id: "ver", label: "Ver" },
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
  const timelineCollapsed = useProjectStore((s) => s.timelineCollapsed);
  const toggleCatalog = useProjectStore((s) => s.toggleCatalog);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  const toggleTimelineCollapsed = useProjectStore(
    (s) => s.toggleTimelineCollapsed,
  );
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
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [panelsOpen, setPanelsOpen] = useState(false);

  const isMenubar = variant === "menubar";

  function close() {
    setNuevoOpen(false);
    setPanelsOpen(false);
    setOpenMenu(null);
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
    if (isMenubar || !menusOpen) return;
    positionFlyoutEvent();
  }, [isMenubar, menusOpen, variant, openMenu, project]);

  useEffect(() => {
    if (isMenubar || !menusOpen) return;

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (panelsOpen) {
          setPanelsOpen(false);
          return;
        }
        if (nuevoOpen) {
          setNuevoOpen(false);
          return;
        }
        if (openMenu) {
          setOpenMenu(null);
          return;
        }
        closeEvent();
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
    }, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [isMenubar, menusOpen, nuevoOpen, openMenu, panelsOpen, baseId]);

  function runAndClose(fn: () => void) {
    fn();
    close();
  }

  async function onToggleFullscreen() {
    await toggleAppFullscreen();
    close();
  }

  function openPhotoEditor() {
    window.location.assign("/photo");
  }

  async function onOpenPlayheadInPhoto() {
    try {
      const { openPlayheadInPhoto } = await import("@/lib/editor-photo-actions");
      await openPlayheadInPhoto((href) => {
        window.location.assign(href);
      });
    } catch (err) {
      useProjectStore
        .getState()
        .setEditorNotice(
          err instanceof Error ? err.message : "No se pudo capturar el fotograma",
        );
    }
  }

  async function onDownloadPlayheadStill() {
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
  }

  function proyectoItems() {
    return (
      <>
        <div className="relative">
          <DropdownItem
            label="Nuevo"
            submenu
            onClick={() => setNuevoOpen((v) => !v)}
          />
          <StudioDropdown
            open={nuevoOpen}
            onClose={() => setNuevoOpen(false)}
            side="right"
            triggerId={`${baseId}-nuevo-trigger`}
            id={`${baseId}-nuevo-menu`}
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
          </StudioDropdown>
        </div>
        <DropdownItem
          label="Guardar"
          shortcut="Ctrl+S"
          onClick={() => runAndClose(() => requestSave())}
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
        <DropdownItem
          label="Abrir…"
          hint="Lista y ficha"
          onClick={() => runAndClose(() => openProjectsModal())}
        />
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
          label="Exportar MP4…"
          shortcut="Ctrl+E"
          onClick={() => runAndClose(onExport)}
        />
      </>
    );
  }

  function editarItems() {
    return (
      <>
        <DropdownItem
          label="Deshacer"
          shortcut="Ctrl+Z"
          onClick={() => {
            if (past.length) runAndClose(undo);
            else close();
          }}
        />
        <DropdownItem
          label="Rehacer"
          shortcut="Ctrl+Shift+Z"
          onClick={() => {
            if (future.length) runAndClose(redo);
            else close();
          }}
        />
        <DropdownSeparator />
        <DropdownItem
          label="Cortar en playhead"
          shortcut="S"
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
          shortcut="Esc"
          onClick={() => runAndClose(clearSelection)}
        />
        <DropdownSeparator />
        <DropdownItem
          label="Editar foto"
          hint="/photo"
          onClick={() => runAndClose(openPhotoEditor)}
        />
        <DropdownItem
          label="Editar fotograma"
          hint="Still → /photo"
          onClick={() => {
            close();
            void onOpenPlayheadInPhoto();
          }}
        />
        <DropdownItem
          label="Descargar fotograma"
          onClick={() => {
            close();
            void onDownloadPlayheadStill();
          }}
        />
      </>
    );
  }

  function verItems() {
    return (
      <>
        <DropdownItem
          label={STUDIO_VIEW_MENU.items[0]!.label}
          onClick={() => runAndClose(() => openModule("ia"))}
        />
        <DropdownItem
          label={STUDIO_VIEW_MENU.items[1]!.label}
          onClick={() => runAndClose(toggleInspector)}
        />
        <div className="relative">
          <DropdownItem
            label={STUDIO_VIEW_MENU.items[2]!.label}
            submenu
            onClick={() => setPanelsOpen((v) => !v)}
          />
          <StudioDropdown
            open={panelsOpen}
            onClose={() => setPanelsOpen(false)}
            side="right"
          >
            {STUDIO_VIEW_MENU.panels.map((panel) => {
              const checked =
                panel.id === "catalog"
                  ? catalogOpen
                  : panel.id === "inspector"
                    ? inspectorOpen
                    : !timelineCollapsed;
              return (
                <DropdownItem
                  key={panel.id}
                  label={panel.label}
                  checked={checked}
                  onClick={() => {
                    if (panel.id === "catalog") toggleCatalog();
                    else if (panel.id === "inspector") toggleInspector();
                    else toggleTimelineCollapsed();
                    close();
                  }}
                />
              );
            })}
          </StudioDropdown>
        </div>
        <DropdownSeparator />
        <DropdownItem
          label={STUDIO_VIEW_MENU.items[3]!.label}
          shortcut={STUDIO_VIEW_MENU.items[3]!.shortcut}
          onClick={() => void onToggleFullscreen()}
        />
      </>
    );
  }

  function ayudaItems() {
    return (
      <>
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
          shortcut="?"
          onClick={() => runAndClose(() => toggleShortcutsHelp())}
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
      </>
    );
  }

  function menuBody(id: MenuId) {
    if (id === "proyecto") return proyectoItems();
    if (id === "editar") return editarItems();
    if (id === "ver") return verItems();
    return ayudaItems();
  }

  function renderMenuTrigger(id: MenuId, label: string, layout: "menubar" | "stack") {
    const triggerId = `${baseId}-${id}`;
    const open = openMenu === id;
    return (
      <div key={id} className="relative">
        <button
          type="button"
          id={triggerId}
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? `${baseId}-${id}-menu` : undefined}
          onClick={() => {
            setNuevoOpen(false);
            setPanelsOpen(false);
            setOpenMenu(open ? null : id);
          }}
          onMouseEnter={() => {
            if (openMenu && openMenu !== id) {
              setNuevoOpen(false);
              setPanelsOpen(false);
              setOpenMenu(id);
            }
          }}
          className={`px-2.5 py-1 text-xs font-medium outline-none ${
            open
              ? "bg-accent-soft text-accent"
              : "text-foreground hover:bg-panel-elevated"
          } ${layout === "stack" ? "flex w-full justify-start" : ""}`}
        >
          {label}
        </button>
        <StudioDropdown
          open={open}
          onClose={() => {
            if (openMenu === id) {
              setOpenMenu(null);
              setNuevoOpen(false);
              setPanelsOpen(false);
            }
          }}
          side={layout === "stack" ? "right" : "bottom"}
          triggerId={triggerId}
          id={`${baseId}-${id}-menu`}
        >
          {menuBody(id)}
        </StudioDropdown>
      </div>
    );
  }

  const hamburgerFlyout =
    !isMenubar && menusOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={flyoutRef}
            id={`${baseId}-menu`}
            className="fixed z-[80] min-w-[10rem] overflow-visible rounded-md border border-border bg-panel-elevated py-1 shadow-xl"
          >
            <div
              role="menubar"
              aria-label="Menú principal"
              className="flex flex-col"
            >
              {TOP_MENUS.map((m) => renderMenuTrigger(m.id, m.label, "stack"))}
            </div>
          </div>,
          document.body,
        )
      : null;

  const dialogs = (
    <>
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

  if (isMenubar) {
    const leading = TOP_MENUS.slice(0, 3);
    const ayuda = TOP_MENUS[3];
    return (
      <>
        <div
          role="menubar"
          aria-label="Menú principal"
          className="relative z-50 grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-border bg-panel px-3"
        >
          <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
            <Link
              href="/"
              title="Video Studio — inicio"
              className="mr-2 flex shrink-0 items-center gap-2 rounded-md px-1 py-1 text-sm font-medium text-foreground hover:bg-panel-elevated"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo.svg"
                alt=""
                width={18}
                height={18}
                className="h-[18px] w-[18px] rounded-[4px]"
                draggable={false}
              />
              Video Studio
            </Link>
            {leading.map((m) => renderMenuTrigger(m.id, m.label, "menubar"))}
            <button
              type="button"
              role="menuitem"
              className="px-2.5 py-1 text-xs font-medium text-foreground hover:bg-panel-elevated"
              onClick={() => onExport()}
            >
              Exportar
            </button>
            {ayuda
              ? renderMenuTrigger(ayuda.id, ayuda.label, "menubar")
              : null}
            <button
              type="button"
              role="menuitem"
              className="px-2.5 py-1 text-xs font-medium text-foreground hover:bg-panel-elevated"
              onClick={() => openPhotoEditor()}
            >
              Photo
            </button>
          </div>
          <MenubarProjectTitle />
          <div className="flex justify-end">
            <button
              type="button"
              title="Exportar"
              aria-label="Exportar"
              onClick={() => onExport()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <IconUpload className="h-3.5 w-3.5" aria-hidden />
              Exportar
            </button>
          </div>
        </div>
        {dialogs}
      </>
    );
  }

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
            if (menusOpen) close();
            else setMenusOpen(true);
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
      {hamburgerFlyout}
      {dialogs}
    </>
  );
}
