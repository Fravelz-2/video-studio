"use client";

import { AutomatePanel } from "@/components/editor/AutomatePanel";
import { AudioPanel } from "@/components/editor/AudioPanel";
import { BackgroundsPanel } from "@/components/editor/BackgroundsPanel";
import { ElementsPanel } from "@/components/editor/ElementsPanel";
import { InspectorPanel } from "@/components/editor/InspectorPanel";
import { MediaLibrary } from "@/components/editor/MediaLibrary";
import { MockupPanel } from "@/components/editor/MockupPanel";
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
      case "ajustes":
        return <MockupPanel />;
      case "transiciones":
        return <ModulePlaceholder moduleId="transiciones" />;
      default:
        return <MediaLibrary projectId={projectId} />;
    }
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <div className="flex items-center justify-center bg-accent-soft/80 px-3 py-1 text-base text-accent xl:hidden">
        Escritorio recomendado (≥1280px) para editar con comodidad.
      </div>
      <TopBar projectId={projectId} onExport={onExport} />
      <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)] px-[var(--layout-gap)] pb-[var(--layout-gap)]">
        <ModuleNav />
        {catalogOpen ? (
          <div className="relative flex w-[340px] shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel px-6 py-4">
            <button
              type="button"
              title="Ocultar panel"
              aria-label="Ocultar panel de catálogo"
              onClick={() => toggleCatalog()}
              className="absolute right-2 top-2 z-10 rounded-md p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconChevronLeft className="h-4 w-4" />
            </button>
            {modulePanel()}
          </div>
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
              <div className="relative flex h-full min-h-0 w-[300px] shrink-0 flex-col">
                <button
                  type="button"
                  title="Ocultar inspector"
                  aria-label="Ocultar panel inspector"
                  onClick={() => toggleInspector()}
                  className="absolute right-2 top-2 z-10 rounded-md p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
                >
                  <IconChevronRight className="h-4 w-4" />
                </button>
                <InspectorPanel />
              </div>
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
          <TimelinePanel />
        </div>
      </div>
      <StatusBar />
      <ShortcutsHelpDialog />
    </div>
  );
}
