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
  const clipCount =
    project?.tracks.reduce((sum, t) => sum + t.clips.length, 0) ?? 0;

  return (
    <footer
      className="mt-[var(--layout-gap)] flex h-7 shrink-0 items-center justify-between gap-4 bg-transparent px-3 text-base text-muted"
      aria-label="Estado del estudio"
    >
      <span>Video Studio 1.0.0</span>
      <span
        className="truncate text-center"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {notice ? (
          <span className="text-accent">{notice}</span>
        ) : project ? (
          <>
            {project.name || "Proyecto sin título"} | {project.width} x{" "}
            {project.height} | {project.fps}fps
            {clipCount > 0
              ? ` · ${clipCount} clip${clipCount === 1 ? "" : "s"}`
              : ""}
          </>
        ) : (
          <span>Sin proyecto abierto</span>
        )}
      </span>
      <span title="Suma de bytes de assets del proyecto">
        {assets.length === 0
          ? "Sin assets"
          : `${assets.length} asset${assets.length === 1 ? "" : "s"} · ${formatBytes(bytes)}`}
      </span>
    </footer>
  );
}
