"use client";

import { AutomatePanel } from "@/components/editor/AutomatePanel";
import { AudioPanel } from "@/components/editor/AudioPanel";
import { BackgroundsPanel } from "@/components/editor/BackgroundsPanel";
import { ElementsPanel } from "@/components/editor/ElementsPanel";
import { GraphEditorPanel } from "@/components/editor/GraphEditorPanel";
import { InspectorPanel } from "@/components/editor/InspectorPanel";
import { MediaLibrary } from "@/components/editor/MediaLibrary";
import { MockupPanel } from "@/components/editor/MockupPanel";
import { SettingsPanel } from "@/components/editor/SettingsPanel";
import { ModuleNav } from "@/components/editor/ModuleNav";
import { ModulePlaceholder } from "@/components/editor/ModulePlaceholder";
import { PreviewPlayer } from "@/components/editor/PreviewPlayer";
import { ShortcutsHelpDialog } from "@/components/editor/ShortcutsHelpDialog";
import { StatusBar } from "@/components/editor/StatusBar";
import { TimelinePanel } from "@/components/editor/TimelinePanel";
import { TopBar } from "@/components/editor/TopBar";
import { ZoomPanel } from "@/components/editor/ZoomPanel";
import { IconChevronLeft, IconChevronRight } from "@/components/icons";
import { useEditorHotkeys } from "@/hooks/useEditorHotkeys";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  projectId: string;
  onExport: () => void;
};

export function StudioShell({ projectId, onExport }: Props) {
  const activeModule = useProjectStore((s) => s.activeModule);
  const catalogOpen = useProjectStore((s) => s.catalogOpen);
  const toggleCatalog = useProjectStore((s) => s.toggleCatalog);
  const inspectorOpen = useProjectStore((s) => s.inspectorOpen);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  useEditorHotkeys({ enabled: true });

  function modulePanel() {
    switch (activeModule) {
      case "medios":
        return <MediaLibrary projectId={projectId} />;
      case "ia":
        return <AutomatePanel projectId={projectId} />;
      case "texto":
      case "titulos":
        return <ElementsPanel mode="text" />;
      case "elementos":
        return <ElementsPanel mode="elements" />;
      case "filtros":
        return <BackgroundsPanel />;
      case "efectos":
        return <ZoomPanel />;
      case "audio":
        return <AudioPanel />;
      case "mockups":
        return <MockupPanel />;
      case "ajustes":
        return <SettingsPanel />;
      case "transiciones":
        return <ModulePlaceholder moduleId="transiciones" />;
      default:
        return <MediaLibrary projectId={projectId} />;
    }
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <a
        href="#studio-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:text-white"
      >
        Saltar al contenido principal
      </a>
      <div className="flex items-center justify-center bg-accent-soft/80 px-3 py-1 text-base text-accent xl:hidden">
        Escritorio recomendado (≥1280px) para editar con comodidad.
      </div>
      <TopBar onExport={onExport} />
      <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)] px-[var(--layout-gap)] pb-[var(--layout-gap)]">
        <ModuleNav />
        {catalogOpen ? (
          <aside
            className="relative flex w-[340px] shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel px-6 py-4"
            aria-label="Catálogo"
          >
            <button
              type="button"
              title="Ocultar panel"
              aria-label="Ocultar panel de catálogo"
              aria-expanded={true}
              aria-controls="catalog-panel"
              onClick={() => toggleCatalog()}
              className="absolute right-2 top-2 z-10 rounded-md p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconChevronLeft className="h-4 w-4" />
            </button>
            <div id="catalog-panel" className="min-h-0 flex-1 overflow-hidden">
              {modulePanel()}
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
        <main
          id="studio-main"
          className="flex min-w-0 flex-1 flex-col gap-[var(--layout-gap)]"
          tabIndex={-1}
        >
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
          <TimelinePanel />
        </main>
      </div>
      <StatusBar />
      <ShortcutsHelpDialog />
    </div>
  );
}
