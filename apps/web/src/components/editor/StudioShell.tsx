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
import { useEditorHotkeys } from "@/hooks/useEditorHotkeys";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  projectId: string;
  onExport: () => void;
};

export function StudioShell({ projectId, onExport }: Props) {
  const activeModule = useProjectStore((s) => s.activeModule);
  useEditorHotkeys({ enabled: true });

  function modulePanel() {
    switch (activeModule) {
      case "medios":
        return <MediaLibrary projectId={projectId} />;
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
        return (
          <div className="flex h-full min-h-0 flex-col gap-[var(--layout-gap)] overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto bg-panel">
              <MockupPanel />
            </div>
            <div className="max-h-[40%] shrink-0 overflow-y-auto bg-panel">
              <AutomatePanel projectId={projectId} />
            </div>
          </div>
        );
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
      <div
        className="flex min-h-0 flex-1 gap-[var(--layout-gap)] px-[var(--layout-gap)]"
      >
        <ModuleNav />
        <div className="flex w-[340px] shrink-0 flex-col overflow-hidden bg-panel px-6 py-4">
          {modulePanel()}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-[var(--layout-gap)]">
          <div className="flex min-h-0 flex-1 gap-[var(--layout-gap)]">
            <PreviewPlayer />
            <InspectorPanel />
          </div>
          <TimelinePanel />
        </div>
      </div>
      <StatusBar />
      <ShortcutsHelpDialog />
    </div>
  );
}
