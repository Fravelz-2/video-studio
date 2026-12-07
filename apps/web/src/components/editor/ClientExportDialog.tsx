"use client";

import { useRef, useState } from "react";
import {
  EXPORT_QUALITIES,
  exportStudioMp4,
  resolveExportCanvasSize,
  type ExportQualityId,
} from "@/lib/openvid/client-export";
import { mediaApiUrl } from "@/lib/media-url";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  CLIENT_ONLY_VISUALS_WARNING_ES,
  compositionDuration,
  timelineUsesClientOnlyVisuals,
} from "@video-studio/core";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { ProgressBar, Spinner } from "@/components/loading";

function formatRange(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${ms}`;
}

export function ClientExportPanel() {
  const assets = useProjectStore((s) => s.assets);
  const project = useProjectStore((s) => s.project);
  const workArea = useProjectStore((s) => s.workArea);
  const [quality, setQuality] = useState<ExportQualityId>("1080p");
  const [useRange, setUseRange] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fullDuration = project ? compositionDuration(project) : 0;
  const rangeActive = Boolean(workArea && useRange);
  const exportDuration =
    rangeActive && workArea
      ? Math.max(0.05, workArea.end - workArea.start)
      : fullDuration;
  const exportCanvas = project
    ? resolveExportCanvasSize(project, quality)
    : null;

  async function runExport() {
    if (!project) {
      setError("No hay proyecto cargado");
      return;
    }
    if (fullDuration <= 0) {
      setError("Duración de timeline inválida");
      return;
    }

    setBusy(true);
    setError(null);
    setProgress(0);
    setMessage("Iniciando…");
    abortRef.current = new AbortController();

    try {
      await exportStudioMp4({
        project,
        resolveMediaUrl: (assetId: string) => mediaApiUrl(assetId),
        studio: getStudio(project),
        quality,
        assets: assets.map((a) => ({ id: a.id, kind: a.kind })),
        onProgress: (pct: number, msg: string) => {
          setProgress(pct);
          setMessage(msg);
        },
        signal: abortRef.current.signal,
        durationSec: fullDuration,
        ...(rangeActive && workArea
          ? { rangeStartSec: workArea.start, rangeEndSec: workArea.end }
          : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="space-y-3">
      {workArea ? (
        <label className="flex cursor-pointer items-start gap-2 rounded border border-border bg-panel-elevated px-2 py-1.5 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={useRange}
            onChange={(e) => setUseRange(e.target.checked)}
            disabled={busy}
          />
          <span>
            <span className="font-medium text-foreground">Solo rango</span>
            <span className="mt-0.5 block text-muted">
              {formatRange(workArea.start)} → {formatRange(workArea.end)} (
              {exportDuration.toFixed(1)}s)
            </span>
          </span>
        </label>
      ) : null}
      {project && timelineUsesClientOnlyVisuals(project) ? (
        <p className="rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-[11px] leading-snug text-muted">
          {CLIENT_ONLY_VISUALS_WARNING_ES}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {EXPORT_QUALITIES.map((q) => (
          <button
            key={q.id}
            type="button"
            disabled={busy}
            onClick={() => setQuality(q.id)}
            className={`rounded px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${
              quality === q.id
                ? "bg-accent text-white"
                : "border border-border text-muted"
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>
      {exportCanvas ? (
        <p className="text-[11px] text-muted">
          {exportCanvas.w}×{exportCanvas.h} · {exportCanvas.fps} fps ·{" "}
          {exportDuration.toFixed(1)} s
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void runExport()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent py-1.5 text-xs font-semibold text-white disabled:opacity-40"
      >
        {busy ? <Spinner size="sm" className="border-white border-r-transparent" /> : null}
        {busy ? `${message || "Exportando…"} ${progress}%` : "Descargar MP4"}
      </button>
      {busy ? (
        <ProgressBar value={progress} label={message || "Exportando…"} />
      ) : null}
      {busy ? (
        <button
          type="button"
          onClick={() => abortRef.current?.abort()}
          className="w-full rounded border border-border py-1 text-xs text-muted"
        >
          Cancelar
        </button>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}

/** Modal wrapper opened from Exportar / Ctrl+E. */
export function ClientExportDialog() {
  const open = useProjectStore((s) => s.exportModalOpen);
  const close = useProjectStore((s) => s.closeExportModal);

  return (
    <StudioDialog open={open} title="Exportar" onClose={close} wide>
      <ClientExportPanel />
    </StudioDialog>
  );
}
