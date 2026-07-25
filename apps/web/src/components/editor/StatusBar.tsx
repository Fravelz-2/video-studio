"use client";

import { useProjectStore } from "@/stores/project-store";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StatusBar() {
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);
  const notice = useProjectStore((s) => s.editorNotice);

  const bytes = assets.reduce((sum, a) => sum + (a.bytes ?? 0), 0);

  return (
    <footer className="mt-[var(--layout-gap)] flex h-7 shrink-0 items-center justify-between gap-4 bg-transparent px-3 text-base text-muted">
      <span>Video Studio 1.0.0</span>
      <span className="truncate text-center">
        {notice ? (
          <span className="text-accent">{notice}</span>
        ) : (
          <>
            {project?.name ?? "Proyecto sin título"} | {project?.width ?? 1920} x{" "}
            {project?.height ?? 1080} | {project?.fps ?? 30}fps
          </>
        )}
      </span>
      <span title="Suma de bytes de assets del proyecto">
        Assets del proyecto: {formatBytes(bytes)}
      </span>
    </footer>
  );
}
