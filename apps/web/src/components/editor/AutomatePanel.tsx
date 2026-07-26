"use client";

import { PRESETS } from "@video-studio/core";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { exportApiUrl } from "@/lib/media-url";
import { useProjectStore } from "@/stores/project-store";

type JobStep = {
  id: string;
  key: string;
  status: string;
  progress: number;
  log?: string | null;
};

type Highlight = {
  start: number;
  end: number;
  score: number;
  reason: string;
};

type Job = {
  id: string;
  status: string;
  progress: number;
  steps: JobStep[];
  error?: string | null;
  result?: {
    artifacts?: Array<{ kind: string; path: string; label: string }>;
    highlights?: Highlight[];
  } | null;
};

type Props = { projectId: string };

export function AutomatePanel({ projectId }: Props) {
  const assets = useProjectStore((s) => s.assets);
  const presetId = useProjectStore((s) => s.presetId);
  const setPresetId = useProjectStore((s) => s.setPresetId);
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);
  const load = useProjectStore((s) => s.load);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const setCatalogOpen = useProjectStore((s) => s.setCatalogOpen);
  const setEditorNotice = useProjectStore((s) => s.setEditorNotice);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bedMusic, setBedMusic] = useState(false);
  const [selected, setSelected] = useState<Record<number, boolean> | null>(
    null,
  );

  const highlights = job?.result?.highlights ?? [];
  const selection =
    selected ?? Object.fromEntries(highlights.map((_, i) => [i, true]));
  const artifacts = job?.result?.artifacts ?? [];
  const failedStep = job?.steps?.find((s) => s.status === "failed");
  const cloudHint =
    typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_CLOUD_AI === "1";
  const showClipsZip =
    artifacts.some((a) => a.label === "clips-zip") ||
    artifacts.some((a) => a.label.startsWith("clip-"));

  const pollJob = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/jobs/${id}`);
    if (!res.ok) throw new Error(`job poll failed: ${res.status}`);
    const data = await res.json();
    setJob(data.job);
    return data.job as Job;
  }, []);

  useEffect(() => {
    if (
      !job ||
      job.status === "completed" ||
      job.status === "failed" ||
      job.status === "cancelled" ||
      job.status === "awaiting_review"
    ) {
      return;
    }
    const t = setInterval(() => {
      void pollJob(job.id);
    }, 1200);
    return () => clearInterval(t);
  }, [job, pollJob]);

  async function runPipeline() {
    if (!assets.length) {
      setError("Importa un medio en Biblioteca primero.");
      return;
    }
    setBusy(true);
    setError(null);
    setSelected(null);
    try {
      const jobRes = await apiFetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          presetId,
          type: "pipeline",
          bedMusicEnabled: bedMusic,
        }),
      });
      if (!jobRes.ok) throw new Error(await jobRes.text());
      const jobData = await jobRes.json();
      setJob(jobData.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCancel() {
    if (!job) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/jobs/${job.id}/cancel`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(await res.text());
      await pollJob(job.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRetry(modeRetry: "step" | "pipeline") {
    if (!job) return;
    setBusy(true);
    setError(null);
    try {
      const failed = job.steps.find((s) => s.status === "failed");
      const res = await apiFetch(`/api/jobs/${job.id}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: modeRetry,
          stepId: failed?.id,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setJob(data.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onResume() {
    if (!job?.result?.highlights) return;
    const selectedHighlights = job.result.highlights.filter(
      (_, i) => selection[i],
    );
    if (!selectedHighlights.length) {
      setError("Selecciona al menos un clip");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/jobs/${job.id}/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedHighlights }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setJob(data.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onOpenInEditor() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}`);
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      const nextAssets = (data.assets ?? []).map(
        (a: {
          id: string;
          kind: string;
          originalName: string;
          mimeType: string;
          bytes: number;
          probe?: unknown;
          probeJson?: string;
        }) => ({
          id: a.id,
          kind: a.kind,
          originalName: a.originalName,
          mimeType: a.mimeType,
          bytes: a.bytes,
          probe:
            a.probe ??
            (typeof a.probeJson === "string"
              ? JSON.parse(a.probeJson)
              : {
                  durationSec: null,
                  width: null,
                  height: null,
                  fps: null,
                  videoCodec: null,
                  audioCodec: null,
                }),
        }),
      );
      load({ ...data.project, id: projectId }, nextAssets);
      setActiveModule("medios");
      setCatalogOpen(true);
      setEditorNotice("Proyecto actualizado desde Automate — revisa el timeline");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const jobRunning =
    job &&
    job.status !== "completed" &&
    job.status !== "failed" &&
    job.status !== "cancelled" &&
    job.status !== "awaiting_review";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">Ajustes / Automatizar</h2>
            <p className="text-base text-muted">
              Preset + worker local (`pnpm worker`)
            </p>
          </div>
          <a
            href="/docs"
            className="shrink-0 text-base text-accent hover:underline"
          >
            Docs agentes
          </a>
        </div>
        {cloudHint ? (
          <p className="mt-2 rounded-md border border-border bg-panel-elevated px-3 py-2 text-base text-muted">
            Hay APIs cloud configuradas: algunos pasos pueden enviar datos fuera
            de esta máquina.
          </p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <p className="text-base font-medium tracking-wide text-muted uppercase">
          Presets
        </p>
        <ul className="space-y-2.5">
          {PRESETS.filter((p) => p.id !== "prompt-to-video").map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                onClick={() => setPresetId(preset.id)}
                className={`w-full rounded-lg border px-3 py-2.5 text-left ${
                  presetId === preset.id
                    ? "border-accent bg-accent-soft"
                    : "border-border bg-panel-elevated hover:border-muted"
                }`}
              >
                <p className="text-xs font-medium">{preset.name}</p>
                <p className="mt-0.5 font-mono text-base leading-snug text-muted">
                  {preset.steps.map((s) => s.key).join(" → ")}
                </p>
              </button>
            </li>
          ))}
        </ul>

        {presetId.startsWith("talking-head") ? (
          <label className="flex items-center gap-2 text-base text-muted">
            <input
              type="checkbox"
              checked={bedMusic}
              onChange={(e) => setBedMusic(e.target.checked)}
            />
            Música de fondo con ducking (archivos en storage/music/)
          </label>
        ) : null}

        <button
          type="button"
          disabled={busy || assets.length === 0}
          onClick={() => void runPipeline()}
          className="w-full rounded-lg bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
        >
          {busy ? "Encolando…" : "Procesar con preset"}
        </button>
        {error ? <p className="text-base text-danger">{error}</p> : null}

        {job ? (
          <div className="space-y-2 rounded-lg border border-border bg-panel-elevated p-3">
            <p className="text-xs font-medium">
              Job {job.status} · {Math.round(job.progress)}%
            </p>
            <ul className="space-y-1">
              {job.steps?.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-col gap-0.5 font-mono text-base text-muted"
                >
                  <div className="flex justify-between gap-2">
                    <span>
                      {s.key} · {s.status}
                    </span>
                    <span>{Math.round(s.progress)}%</span>
                  </div>
                  {s.log &&
                  (s.status === "failed" || s.status === "running") ? (
                    <span className="text-muted">{s.log}</span>
                  ) : null}
                </li>
              ))}
            </ul>

            {jobRunning ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCancel()}
                className="w-full rounded border border-border px-2 py-1.5 text-base hover:border-danger disabled:opacity-40"
              >
                Cancelar job
              </button>
            ) : null}

            {job.status === "failed" ? (
              <div className="flex flex-col gap-1.5 pt-1">
                <p className="text-base text-danger">
                  {failedStep
                    ? `Falló «${failedStep.key}»: ${job.error ?? failedStep.log ?? ""}`
                    : job.error}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRetry("step")}
                  className="rounded border border-border px-2 py-1.5 text-base disabled:opacity-40"
                >
                  Reintentar paso
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onRetry("pipeline")}
                  className="rounded border border-border px-2 py-1.5 text-base disabled:opacity-40"
                >
                  Reintentar pipeline
                </button>
              </div>
            ) : null}

            {job.status === "awaiting_review" && job.result?.highlights ? (
              <div className="space-y-2 border-t border-border pt-2">
                <p className="text-xs font-medium">Revisar clips detectados</p>
                <ul className="space-y-1.5">
                  {job.result.highlights.map((h, i) => (
                    <li
                      key={`${h.start}-${h.end}`}
                      className="flex items-start gap-2 rounded border border-border px-2 py-1.5 text-base"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(selection[i])}
                        onChange={(e) =>
                          setSelected((prev) => {
                            const base =
                              prev ??
                              Object.fromEntries(
                                highlights.map((_, idx) => [idx, true]),
                              );
                            return { ...base, [i]: e.target.checked };
                          })
                        }
                      />
                      <div>
                        <p className="font-mono text-base text-muted">
                          {h.start.toFixed(1)}s – {h.end.toFixed(1)}s ·{" "}
                          {h.score.toFixed(2)}
                        </p>
                        <p>{h.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onResume()}
                  className="w-full rounded bg-accent px-2 py-1.5 text-base font-semibold text-white disabled:opacity-40"
                >
                  Exportar seleccionados
                </button>
              </div>
            ) : null}

            {job.error && job.status !== "failed" ? (
              <p className="text-base text-danger">{job.error}</p>
            ) : null}

            {job.status === "completed" ? (
              <div className="flex flex-col gap-1 pt-1">
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={exportApiUrl(job.id, "output.mp4")}
                >
                  Descargar MP4
                </a>
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={exportApiUrl(job.id, "captions.srt")}
                >
                  SRT
                </a>
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={exportApiUrl(job.id, "cover.jpg")}
                >
                  Miniatura
                </a>
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={exportApiUrl(job.id, "copy.json")}
                >
                  Copy JSON
                </a>
                {showClipsZip ? (
                  <a
                    className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                    href={exportApiUrl(job.id, "clips.zip")}
                  >
                    Pack clips (ZIP)
                  </a>
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onOpenInEditor()}
                  className="mt-1 w-full rounded-lg bg-accent px-2 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
                >
                  Abrir en editor
                </button>
              </div>
            ) : null}

            {artifacts.length > 0 ? (
              <p className="text-base text-muted">
                Artefactos: {artifacts.map((a) => a.label).join(", ")}
              </p>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => openProjectsModal(projectId)}
          className="block w-full pt-2 text-center text-base text-accent hover:underline"
        >
          Ver proyectos
        </button>
      </div>
    </div>
  );
}
