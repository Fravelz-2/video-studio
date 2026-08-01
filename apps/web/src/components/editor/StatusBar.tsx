"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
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
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);
  const [reviewJobId, setReviewJobId] = useState<string | null>(null);

  useEffect(() => {
    if (!project?.id) return;
    let cancelled = false;
    const projectId = project.id;

    async function check() {
      try {
        const res = await apiFetch(`/api/projects/${projectId}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          jobs?: Array<{ id: string; status: string }>;
        };
        const hit = (data.jobs ?? []).find(
          (j) => j.status === "awaiting_review",
        );
        if (!cancelled) setReviewJobId(hit?.id ?? null);
      } catch {
        if (!cancelled) setReviewJobId(null);
      }
    }

    void check();
    const t = window.setInterval(() => void check(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [project?.id]);

  const bytes = assets.reduce((sum, a) => sum + (a.bytes ?? 0), 0);
  const clipCount =
    project?.tracks.reduce((sum, t) => sum + t.clips.length, 0) ?? 0;
  const activeReviewJobId = project?.id ? reviewJobId : null;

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
        {activeReviewJobId && project ? (
          <button
            type="button"
            onClick={() => openProjectsModal(project.id)}
            className="text-accent hover:underline"
          >
            Revisar clips detectados →
          </button>
        ) : notice ? (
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
