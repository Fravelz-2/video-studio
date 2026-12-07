"use client";

import { useEffect, useRef, useState } from "react";
import { AutomatePanel } from "@/components/editor/AutomatePanel";
import { AudioPanel } from "@/components/editor/AudioPanel";
import { BackgroundsPanel } from "@/components/editor/BackgroundsPanel";
import { CaptionsPanel } from "@/components/editor/CaptionsPanel";
import { ElementsPanel } from "@/components/editor/ElementsPanel";
import { GraphEditorPanel } from "@/components/editor/GraphEditorPanel";
import { InspectorPanel } from "@/components/editor/InspectorPanel";
import { MediaLibrary } from "@/components/editor/MediaLibrary";
import { MockupPanel } from "@/components/editor/MockupPanel";
import { SettingsPanel } from "@/components/editor/SettingsPanel";
import { ModuleNav } from "@/components/editor/ModuleNav";
import { PreviewPlayer } from "@/components/editor/PreviewPlayer";
import { StudioMenus } from "@/components/editor/StudioMenus";
import { ShortcutsHelpDialog } from "@/components/editor/ShortcutsHelpDialog";
import { ThumbnailAsideBlock } from "@/components/editor/ThumbnailAsideBlock";
import {
  CompactSaveStatus,
  StatusBar,
} from "@/components/editor/StatusBar";
import { TimelinePanel } from "@/components/editor/TimelinePanel";
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconX,
} from "@/components/icons";
import { StudioShellSkeleton } from "@/components/loading";
import { useEditorHotkeys } from "@/hooks/useEditorHotkeys";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  projectId: string;
  onExport: () => void;
  /** Draft `/` — Automate-first catalog (Procesar). */
  homeMode?: boolean;
};

const MODULE_LABELS: Record<string, string> = {
  medios: "Medios",
  ia: "IA",
  texto: "Texto",
  elementos: "Elementos",
  filtros: "Fondos",
  audio: "Audio",
  mockups: "Mockups",
  ajustes: "Ajustes",
};

function MobileSheetDialog({
  open,
  label,
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      className="fixed inset-0 z-40 m-0 hidden h-dvh max-h-none w-screen max-w-none flex-col bg-background p-0 text-foreground open:flex [&::backdrop]:bg-transparent"
      onClose={onClose}
    >
      {children}
    </dialog>
  );
}

export function StudioShell({ projectId, onExport, homeMode = false }: Props) {
  const activeModule = useProjectStore((s) => s.activeModule);
  const catalogOpen = useProjectStore((s) => s.catalogOpen);
  const catalogWidth = useProjectStore((s) => s.catalogWidth);
  const setCatalogWidth = useProjectStore((s) => s.setCatalogWidth);
  const setCatalogOpen = useProjectStore((s) => s.setCatalogOpen);
  const toggleCatalog = useProjectStore((s) => s.toggleCatalog);
  const inspectorOpen = useProjectStore((s) => s.inspectorOpen);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  const setInspectorOpen = useProjectStore((s) => s.setInspectorOpen);
  const timelineCollapsed = useProjectStore((s) => s.timelineCollapsed);
  const toggleTimelineCollapsed = useProjectStore(
    (s) => s.toggleTimelineCollapsed,
  );
  const setTimelineHeight = useProjectStore((s) => s.setTimelineHeight);
  const [compact, setCompact] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);
  useEditorHotkeys({ enabled: true });

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    function apply(isCompact: boolean) {
      setCompact(isCompact);
      if (isCompact) {
        useProjectStore.setState({
          catalogOpen: false,
          inspectorOpen: false,
        });
        const h = useProjectStore.getState().timelineHeight;
        if (h > 220) setTimelineHeight(200);
      } else {
        useProjectStore.setState({
          catalogOpen: true,
          inspectorOpen: true,
          timelineCollapsed: false,
        });
      }
    }
    // Defer so layout sync is not a cascading setState inside the effect body.
    const raf = requestAnimationFrame(() => {
      apply(mq.matches);
      setLayoutReady(true);
    });
    const onChange = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener("change", onChange);
    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener("change", onChange);
    };
  }, [setTimelineHeight]);

  function modulePanel() {
    switch (activeModule) {
      case "medios":
        return <MediaLibrary projectId={projectId} />;
      case "ia":
        return <AutomatePanel projectId={projectId} homeMode={homeMode} />;
      case "texto":
        return <CaptionsPanel />;
      case "elementos":
        return <ElementsPanel key="elementos" mode="elements" />;
      case "filtros":
        return <BackgroundsPanel />;
      case "audio":
        return <AudioPanel />;
      case "mockups":
        return <MockupPanel />;
      case "ajustes":
        return <SettingsPanel />;
      default:
        return <MediaLibrary projectId={projectId} />;
    }
  }

  function startCatalogResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = catalogWidth;

    function onMove(ev: PointerEvent) {
      const dx = ev.clientX - startX;
      setCatalogWidth(startW + dx);
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    }
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const catalogTitle = MODULE_LABELS[activeModule] ?? "Catálogo";

  if (!layoutReady) {
    return (
      <>
        <StudioShellSkeleton label="Preparando estudio" />
        <ShortcutsHelpDialog />
      </>
    );
  }

  return (
    <div
      className="studio-shell flex h-dvh min-h-0 flex-col bg-background text-foreground"
      data-studio-layout="cards"
    >
      <a
        href="#studio-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:text-white"
      >
        Saltar al contenido principal
      </a>

      {!compact ? (
        <div data-studio-region="menubar">
          <StudioMenus variant="menubar" onExport={onExport} />
        </div>
      ) : null}

      <div
        id="studio-main"
        className="flex min-h-0 flex-1 flex-col overflow-hidden pt-[var(--layout-gap)]"
        tabIndex={-1}
      >
        {!compact ? (
          <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)] px-[var(--layout-gap)] pb-[var(--layout-gap)]">
            <ModuleNav variant="rail" onExport={onExport} />
            {catalogOpen ? (
              <aside
                data-studio-region="catalog"
                className="relative flex shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel px-4 py-3"
                style={{ width: catalogWidth }}
                aria-label="Catálogo"
              >
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Redimensionar ancho del catálogo"
                  title="Redimensionar panel"
                  onPointerDown={startCatalogResize}
                  className="absolute inset-y-0 right-0 z-20 flex w-2 cursor-ew-resize items-center justify-center hover:bg-accent/20"
                >
                  <span
                    className="pointer-events-none h-10 w-0.5 rounded-full bg-border"
                    aria-hidden
                  />
                </div>
                <button
                  type="button"
                  title="Ocultar panel"
                  aria-label="Ocultar panel de catálogo"
                  aria-expanded={true}
                  aria-controls="catalog-panel"
                  onClick={() => toggleCatalog()}
                  className="absolute right-3 top-2 z-10 rounded-md p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
                >
                  <IconChevronLeft className="h-4 w-4" />
                </button>
                <div
                  id="catalog-panel"
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {modulePanel()}
                  </div>
                  <ThumbnailAsideBlock
                    key={projectId}
                    projectId={projectId}
                    draft={homeMode}
                  />
                </div>
              </aside>
            ) : (
              <button
                type="button"
                title="Mostrar panel"
                aria-label="Mostrar panel de catálogo"
                aria-expanded={false}
                onClick={() => toggleCatalog()}
                className="flex w-7 shrink-0 items-center justify-center self-stretch rounded-[var(--panel-radius)] bg-panel text-muted hover:bg-panel-elevated hover:text-foreground"
              >
                <IconChevronRight className="h-4 w-4" />
              </button>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-[var(--layout-gap)]">
              <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)]">
                <PreviewPlayer />
                {inspectorOpen ? (
                  <InspectorPanel />
                ) : (
                  <button
                    type="button"
                    title="Mostrar inspector"
                    aria-label="Mostrar panel inspector"
                    aria-expanded={false}
                    onClick={() => toggleInspector()}
                    className="flex w-7 shrink-0 items-center justify-center self-stretch rounded-[var(--panel-radius)] bg-panel text-muted hover:bg-panel-elevated hover:text-foreground"
                  >
                    <IconChevronLeft className="h-4 w-4" />
                  </button>
                )}
              </div>
              <GraphEditorPanel />
              {!timelineCollapsed ? (
                <TimelinePanel />
              ) : (
                <button
                  type="button"
                  title="Mostrar timeline"
                  aria-label="Mostrar timeline"
                  aria-expanded={false}
                  onClick={() => toggleTimelineCollapsed()}
                  className="flex h-7 shrink-0 items-center justify-center rounded-[var(--panel-radius)] bg-panel text-muted hover:bg-panel-elevated hover:text-foreground"
                >
                  <IconChevronUp className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-[var(--layout-gap)] px-[var(--layout-gap)] pb-0">
            <div className="flex shrink-0 items-center justify-between gap-2 px-0.5">
              <CompactSaveStatus />
              <button
                type="button"
                title={
                  timelineCollapsed ? "Mostrar timeline" : "Ocultar timeline"
                }
                aria-label={
                  timelineCollapsed ? "Mostrar timeline" : "Ocultar timeline"
                }
                aria-pressed={timelineCollapsed}
                onClick={() => toggleTimelineCollapsed()}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground"
              >
                {timelineCollapsed ? (
                  <IconChevronUp className="h-5 w-5" />
                ) : (
                  <IconChevronDown className="h-5 w-5" />
                )}
              </button>
            </div>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[var(--layout-gap)]">
              <PreviewPlayer />
              {!timelineCollapsed ? <TimelinePanel /> : null}
            </div>
            <ModuleNav variant="bottom" onExport={onExport} />
          </div>
        )}
      </div>

      {!compact ? <StatusBar draft={homeMode} /> : null}

      {compact ? (
        <MobileSheetDialog
          open={catalogOpen}
          label={catalogTitle}
          onClose={() => setCatalogOpen(false)}
        >
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-3">
            <h2 className="text-sm font-medium">{catalogTitle}</h2>
            <button
              type="button"
              title="Cerrar"
              aria-label="Cerrar catálogo"
              onClick={() => setCatalogOpen(false)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconX className="h-5 w-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-2">
            <div className="min-h-0 flex-1 overflow-hidden">{modulePanel()}</div>
            <ThumbnailAsideBlock
                    key={projectId}
                    projectId={projectId}
                    draft={homeMode}
                  />
          </div>
        </MobileSheetDialog>
      ) : null}

      {compact ? (
        <MobileSheetDialog
          open={inspectorOpen}
          label="Inspector"
          onClose={() => setInspectorOpen(false)}
        >
          <InspectorPanel variant="sheet" />
        </MobileSheetDialog>
      ) : null}

      <ShortcutsHelpDialog />
    </div>
  );
}
