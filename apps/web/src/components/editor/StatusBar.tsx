"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { useProjectStore } from "@/stores/project-store";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function saveStatusLabel(
  saveStatus: ReturnType<typeof useProjectStore.getState>["saveStatus"],
): string {
  switch (saveStatus) {
    case "saving":
      return "Guardando…";
    case "saved":
      return "Guardado";
    case "dirty":
      return "Sin guardar";
    case "error":
      return "Error al guardar";
    default:
      return "Listo";
  }
}

function saveStatusClass(
  saveStatus: ReturnType<typeof useProjectStore.getState>["saveStatus"],
): string {
  switch (saveStatus) {
    case "error":
      return "text-danger";
    case "saving":
      return "text-accent";
    default:
      return "text-muted";
  }
}

export function StatusBar() {
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);
  const notice = useProjectStore((s) => s.editorNotice);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);
  const [reviewJobId, setReviewJobId] = useState<string | null>(null);
  const [cloudParity, setCloudParity] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch("/api/env-status");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { cloudParity?: boolean };
        if (!cancelled) setCloudParity(Boolean(data.cloudParity));
      } catch {
        if (!cancelled) setCloudParity(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
  const statusLabel = saveStatusLabel(saveStatus);
  const statusClass = saveStatusClass(saveStatus);

  return (
    <footer
      className="mt-[var(--layout-gap)] flex h-7 shrink-0 items-center justify-between gap-4 bg-transparent px-3 text-base text-muted"
      aria-label="Estado del estudio"
    >
      <span className="flex min-w-0 shrink-0 items-center gap-2">
        <Link
          href="/"
          className="shrink-0 hover:text-accent hover:underline"
          title="Ir al inicio"
        >
          Video Studio 0.1.0
        </Link>
        {cloudParity ? (
          <span
            className="truncate text-accent"
            title="Firebase + Postgres + R2 de producción. No ejecutes pnpm worker si Railway está activo."
          >
            · Conectado a producción
          </span>
        ) : null}
      </span>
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
            {project.name || "Proyecto sin título"} ·{" "}
            <span className={statusClass}>{statusLabel}</span>
            {" · "}
            {project.width}×{project.height} · {project.fps}fps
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

/** Compact save-status chip for mobile shell (no StatusBar). */
export function CompactSaveStatus() {
  const project = useProjectStore((s) => s.project);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const statusLabel = saveStatusLabel(saveStatus);
  const statusClass = saveStatusClass(saveStatus);

  return (
    <div
      className="flex min-w-0 items-center gap-2 truncate text-xs"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="truncate font-medium text-foreground">
        {project?.name ?? "Proyecto sin título"}
      </span>
      <span className={`shrink-0 ${statusClass}`}>{statusLabel}</span>
    </div>
  );
}
