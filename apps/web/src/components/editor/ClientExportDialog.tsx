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
      setError("Añade un clip de vídeo a la timeline");
      return;
    }
    const firstAsset = assets.find((a) => a.id === segs[0]!.clip.assetId);
    if (!firstAsset || firstAsset.kind !== "video") {
      setError("El primer clip de la timeline no es un vídeo exportable");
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

    try {
      if (mode === "fast") {
        const sameAsset = segs.every((s) => s.clip.assetId === firstAsset.id);
        if (!sameAsset) {
          setError(
            "Export rápido solo soporta un asset; usa Studio o un solo vídeo en la timeline",
          );
          return;
        }
        await exportFastFfmpeg({
          mediaUrl: resolveMediaUrl(firstAsset.id),
          quality,
          onProgress,
          trim: {
            start: segs[0]!.clip.in,
            end: segs[segs.length - 1]!.clip.out,
          },
        });
      } else {
        await exportStudioMp4({
          project,
          resolveMediaUrl,
          studio: getStudio(project),
          quality,
          onProgress,
          signal: abortRef.current.signal,
          durationSec: compositionDuration(project),
        });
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
          Studio (look)
        </button>
        <button
          type="button"
          onClick={() => setMode("fast")}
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
        Studio recorre la timeline (clips, look, zoom). Rápido: un solo asset con
        trim.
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
