"use client";

import { useProjectStore } from "@/stores/project-store";

export function StatusBar() {
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);

  const bytes = assets.reduce((sum, a) => sum + (a.bytes ?? 0), 0);
  const usedPct = Math.min(100, Math.round((bytes / (500 * 1024 * 1024)) * 100) || 0);

  return (
    <footer className="mt-[var(--layout-gap)] flex h-7 shrink-0 items-center justify-between gap-4 bg-transparent px-3 text-[10px] text-muted">
      <span>Video Studio 1.0.0</span>
      <span className="truncate text-center">
        {project?.name ?? "Proyecto sin título"} | {project?.width ?? 1920} x{" "}
        {project?.height ?? 1080} | {project?.fps ?? 30}fps
      </span>
      <div className="flex items-center gap-2">
        <span>Espacio usado: {usedPct}%</span>
        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${usedPct}%` }}
          />
        </div>
      </div>
    </footer>
  );
}
