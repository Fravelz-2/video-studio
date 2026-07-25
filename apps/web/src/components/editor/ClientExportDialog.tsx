"use client";

import { useRef, useState } from "react";
import {
  EXPORT_QUALITIES,
  exportFastFfmpeg,
  exportStudioMp4,
  type ExportQualityId,
} from "@/lib/openvid/client-export";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  compositionDuration,
  flattenVideoSegments,
  resolvePlaybackAt,
} from "@video-studio/core";
import { StudioDialog } from "@/components/editor/StudioDialog";

export function ClientExportPanel() {
  const assets = useProjectStore((s) => s.assets);
  const project = useProjectStore((s) => s.project);
  const [quality, setQuality] = useState<ExportQualityId>("1080p");
  const [mode, setMode] = useState<"studio" | "fast">("studio");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function runExport() {
    if (!project) {
      setError("No hay proyecto cargado");
      return;
    }
    const segs = flattenVideoSegments(project);
    if (segs.length === 0) {
      setError("Añade un clip de vídeo o imagen a la timeline");
      return;
    }
    const hasVisual = segs.some((s) => {
      const a = assets.find((x) => x.id === s.clip.assetId);
      return a?.kind === "video" || a?.kind === "image";
    });
    if (!hasVisual) {
      setError("La timeline no tiene clips de vídeo o imagen exportables");
      return;
    }

    setBusy(true);
    setError(null);
    setProgress(0);
    setMessage("Iniciando…");
    abortRef.current = new AbortController();

    const resolveMediaUrl = (assetId: string) => `/api/media/${assetId}`;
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
      durationSec: compositionDuration(project),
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

  const playhead = useProjectStore((s) => s.playhead);
  const atPlayhead = project ? resolvePlaybackAt(project, playhead) : null;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        Exporta la composición de la timeline
        {atPlayhead?.primary
          ? ` · clip activo: ${atPlayhead.primary.clip.label ?? atPlayhead.primary.clip.id.slice(0, 8)}`
          : ""}
        .
      </p>
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => setMode("studio")}
          className={`flex-1 rounded px-2 py-1 text-base ${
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
          className={`flex-1 rounded px-2 py-1 text-base ${
            mode === "fast"
              ? "bg-accent text-white"
              : "border border-border text-muted"
          }`}
        >
          Rápido
        </button>
      </div>
      <div className="flex gap-1">
        {EXPORT_QUALITIES.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => setQuality(q.id)}
            className={`rounded px-2 py-1 text-base ${
              quality === q.id
                ? "bg-accent text-white"
                : "border border-border text-muted"
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void runExport()}
        className="w-full rounded-md bg-accent py-1.5 text-xs font-semibold text-white disabled:opacity-40"
      >
        {busy ? `${message || "Exportando…"} ${progress}%` : "Descargar MP4"}
      </button>
      {busy ? (
        <button
          type="button"
          onClick={() => abortRef.current?.abort()}
          className="w-full rounded border border-border py-1 text-base text-muted"
        >
          Cancelar
        </button>
      ) : null}
      {error ? <p className="text-base text-danger">{error}</p> : null}
      <p className="text-base text-muted">
        Ambos modos exportan la composición (clips, look, elementos, audio). Si el
        navegador no tiene H.264, se usa el encoder interno (ffmpeg).
      </p>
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
export function ClientExportInline() {
  return <ClientExportPanel />;
}
