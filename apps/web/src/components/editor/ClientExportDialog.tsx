"use client";

import { useRef, useState } from "react";
import {
  EXPORT_QUALITIES,
  exportFastFfmpeg,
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

export function ClientExportPanel({
  compact = false,
}: {
  compact?: boolean;
} = {}) {
  const assets = useProjectStore((s) => s.assets);
  const project = useProjectStore((s) => s.project);
  const workArea = useProjectStore((s) => s.workArea);
  const [quality, setQuality] = useState<ExportQualityId>("1080p");
  const [mode, setMode] = useState<"studio" | "fast">("studio");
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
  const exportQuality: ExportQualityId =
    mode === "fast" && quality === "1080p" ? "720p" : quality;
  const exportCanvas = project
    ? resolveExportCanvasSize(project, exportQuality)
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

    const resolveMediaUrl = (assetId: string) => mediaApiUrl(assetId);
    const onProgress = (pct: number, msg: string) => {
      setProgress(pct);
      setMessage(msg);
    };

    const exportOpts = {
      project,
      resolveMediaUrl,
      studio: getStudio(project),
      quality: mode === "fast" && quality === "1080p" ? ("720p" as const) : quality,
      assets: assets.map((a) => ({ id: a.id, kind: a.kind })),
      onProgress,
      signal: abortRef.current.signal,
      durationSec: fullDuration,
      ...(rangeActive && workArea
        ? {
            rangeStartSec: workArea.start,
            rangeEndSec: workArea.end,
          }
        : {}),
    };

    try {
      if (mode === "fast") {
        await exportFastFfmpeg(exportOpts);
      } else {
        await exportStudioMp4(exportOpts);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {!compact ? (
        <p className="text-xs text-muted">
          Exporta la composición de la timeline ({fullDuration.toFixed(1)}s).
          Funciona también sin clips de vídeo (fondo, textos, elementos).
        </p>
      ) : null}
      {workArea ? (
        <label
          className={`flex cursor-pointer items-start gap-2 rounded border border-border px-2 py-1.5 text-xs ${
            compact ? "" : "bg-panel-elevated"
          }`}
        >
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
      ) : compact ? null : (
        <p className="text-base text-muted">
          Tip: marca un rango arriba del timeline para exportar solo un clip.
        </p>
      )}
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => setMode("studio")}
          className={`flex-1 rounded px-2 py-1 text-xs ${
            mode === "studio"
              ? "bg-accent text-white"
              : "border border-border text-muted"
          }`}
        >
          Studio
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("fast");
            if (quality === "1080p") setQuality("720p");
          }}
          className={`flex-1 rounded px-2 py-1 text-xs ${
            mode === "fast"
              ? "bg-accent text-white"
              : "border border-border text-muted"
          }`}
        >
          Studio 720p
        </button>
      </div>
      <p className="text-[11px] leading-snug text-muted">
        Mismo pipeline Studio (canvas). 720p solo recorta resolución; no es
        FFmpeg WASM scale/pad.
      </p>
      {project && timelineUsesClientOnlyVisuals(project) ? (
        <p className="rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-[11px] leading-snug text-muted">
          {CLIENT_ONLY_VISUALS_WARNING_ES}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {EXPORT_QUALITIES.map((q) => {
          const disabled = mode === "fast" && q.id === "1080p";
          const active = exportQuality === q.id;
          return (
            <button
              key={q.id}
              type="button"
              disabled={disabled || busy}
              title={
                disabled
                  ? "Studio 720p exporta como máximo a 720p"
                  : undefined
              }
              onClick={() => setQuality(q.id)}
              className={`rounded px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${
                active
                  ? "bg-accent text-white"
                  : "border border-border text-muted"
              }`}
            >
              {q.label}
            </button>
          );
        })}
      </div>
      {exportCanvas ? (
        <p className="text-[11px] text-muted">
          Salida: {exportCanvas.w}×{exportCanvas.h}px · {exportCanvas.fps} fps
          (formato del proyecto)
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void runExport()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent py-1.5 text-xs font-semibold text-white disabled:opacity-40"
      >
        {busy ? <Spinner size="sm" className="border-white border-r-transparent" /> : null}
        {busy
          ? `${message || "Exportando…"} ${progress}%`
          : rangeActive
            ? `Descargar (${exportDuration.toFixed(1)}s)`
          : `Descargar MP4 (${exportDuration.toFixed(1)}s)`}
      </button>
      {busy ? (
        <ProgressBar
          value={progress}
          label={message || "Exportando…"}
        />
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
      {!compact ? (
        <p className="text-base text-muted">
          Ambos modos exportan la composición (clips, look, elementos, audio). Si
          el navegador no tiene H.264, se usa el encoder interno (ffmpeg).
        </p>
      ) : null}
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

/** Inline panel still usable from Ajustes. */
export function ClientExportInline({ compact = false }: { compact?: boolean }) {
  return <ClientExportPanel compact={compact} />;
}
