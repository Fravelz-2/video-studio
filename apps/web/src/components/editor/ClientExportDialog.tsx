"use client";

import { useRef, useState } from "react";
import {
  EXPORT_QUALITIES,
  exportFastFfmpeg,
  exportStudioMp4,
  type ExportQualityId,
} from "@/lib/openvid/client-export";
import { getStudio, useProjectStore } from "@/stores/project-store";

export function ClientExportDialog() {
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
    const video = assets.find((a) => a.kind === "video");
    if (!video) {
      setError("Importa un vídeo primero");
      return;
    }
    setBusy(true);
    setError(null);
    setProgress(0);
    setMessage("Iniciando…");
    abortRef.current = new AbortController();
    const mediaUrl = `/api/media/${video.id}`;
    const onProgress = (pct: number, msg: string) => {
      setProgress(pct);
      setMessage(msg);
    };
    try {
      if (mode === "fast") {
        await exportFastFfmpeg({ mediaUrl, quality, onProgress });
      } else {
        await exportStudioMp4({
          mediaUrl,
          studio: getStudio(project),
          quality,
          onProgress,
          signal: abortRef.current.signal,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="space-y-2 rounded border border-border p-2">
      <p className="text-[10px] font-medium uppercase text-muted">
        Export cliente
      </p>
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => setMode("studio")}
          className={`flex-1 rounded px-2 py-1 text-[10px] ${
            mode === "studio" ? "bg-accent text-white" : "border border-border text-muted"
          }`}
        >
          Studio (look)
        </button>
        <button
          type="button"
          onClick={() => setMode("fast")}
          className={`flex-1 rounded px-2 py-1 text-[10px] ${
            mode === "fast" ? "bg-accent text-white" : "border border-border text-muted"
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
            className={`rounded px-2 py-1 text-[10px] ${
              quality === q.id ? "bg-accent text-white" : "border border-border text-muted"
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
          className="w-full rounded border border-border py-1 text-[10px] text-muted"
        >
          Cancelar
        </button>
      ) : null}
      {error ? <p className="text-[10px] text-danger">{error}</p> : null}
      <p className="text-[9px] text-muted">
        Studio: Mediabunny (canvas + zoom/elementos/fondo) + audio FFmpeg. Rápido:
        solo reescala. Assets OpenVid Noncommercial. Automate worker aparte.
      </p>
    </div>
  );
}
