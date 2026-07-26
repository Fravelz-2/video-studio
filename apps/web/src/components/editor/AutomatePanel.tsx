"use client";

import { PRESETS } from "@video-studio/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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

type Artifact = { kind: string; path: string; label: string };

type Job = {
  id: string;
  status: string;
  progress: number;
  steps: JobStep[];
  error?: string | null;
  result?: {
    artifacts?: Artifact[];
    highlights?: Highlight[];
  } | null;
};

type Props = { projectId: string; homeMode?: boolean };

function clipDownloadLabels(artifacts: Artifact[]): Array<{
  label: string;
  file: string;
}> {
  const out: Array<{ label: string; file: string }> = [];
  for (const a of artifacts) {
    const m = /^clip-(\d+)$/.exec(a.label);
    if (m) {
      out.push({
        label: `Clip ${m[1]} · MP4`,
        file: `clip-${m[1]}.mp4`,
      });
    }
  }
  return out;
}

export function AutomatePanel({ projectId, homeMode = false }: Props) {
  const router = useRouter();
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
  const [editedHighlights, setEditedHighlights] = useState<Highlight[] | null>(
    null,
  );
  const reviewSeedJobId = useRef<string | null>(null);

  function adoptJob(next: Job) {
    setJob(next);
    if (
      next.status === "awaiting_review" &&
      next.result?.highlights?.length &&
      reviewSeedJobId.current !== next.id
    ) {
      reviewSeedJobId.current = next.id;
      setEditedHighlights(next.result.highlights.map((h) => ({ ...h })));
      setSelected(null);
    }
    if (next.status !== "awaiting_review") {
      reviewSeedJobId.current = null;
    }
  }

  const highlights =
    editedHighlights ?? job?.result?.highlights ?? [];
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
  const clipLinks = clipDownloadLabels(artifacts);

  const pollJob = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/jobs/${id}`);
    if (!res.ok) throw new Error(`job poll failed: ${res.status}`);
    const data = await res.json();
    const next = data.job as Job;
    adoptJob(next);
    return next;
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
      setError(
        homeMode
          ? "Suelta un vídeo en la zona de carga primero."
          : "Importa un medio en Biblioteca primero.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    setSelected(null);
    setEditedHighlights(null);
    reviewSeedJobId.current = null;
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
      adoptJob(jobData.job);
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
      adoptJob(data.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onResume() {
    if (!highlights.length) return;
    const selectedHighlights = highlights.filter((_, i) => selection[i]);
    if (!selectedHighlights.length) {
      setError("Selecciona al menos un clip");
      return;
    }
    for (const h of selectedHighlights) {
      if (!(h.end > h.start + 0.4)) {
        setError("Cada clip necesita fin > inicio (+0.4s)");
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/jobs/${job!.id}/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedHighlights }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      adoptJob(data.job);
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
      if (homeMode) {
        router.push(`/edit/${projectId}`);
        return;
      }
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

  const primaryPresets = PRESETS.filter((p) => p.id !== "prompt-to-video");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">
              {homeMode ? "Procesar" : "Ajustes / Automatizar"}
            </h2>
            <p className="text-base text-muted">
              Preset + worker local (`pnpm worker`)
            </p>
          </div>
          {!homeMode ? (
            <a
              href="/docs"
              className="shrink-0 text-base text-accent hover:underline"
            >
              Docs agentes
            </a>
          ) : (
            <Link
              href={`/edit/${projectId}`}
              className="shrink-0 text-base text-accent hover:underline"
            >
              Ir al editor
            </Link>
          )}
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
          {primaryPresets.map((preset) => (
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
          onKeyDown={(e) => {
            if (e.key === "Enter" && !busy && assets.length > 0) {
              e.preventDefault();
              void runPipeline();
            }
          }}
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

            {job.status === "awaiting_review" && highlights.length ? (
              <div className="space-y-2 border-t border-border pt-2">
                <p className="text-xs font-medium">Revisar clips detectados</p>
                <p className="text-base text-muted">
                  Marca los que quieras exportar y ajusta inicio/fin si hace
                  falta.
                </p>
                <ul className="space-y-1.5">
                  {highlights.map((h, i) => (
                    <li
                      key={`${h.start}-${h.end}-${i}`}
                      className="flex flex-col gap-1.5 rounded border border-border px-2 py-1.5 text-base"
                    >
                      <div className="flex items-start gap-2">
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
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-base text-muted">
                            score {h.score.toFixed(2)}
                          </p>
                          <p className="line-clamp-2">{h.reason}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pl-6">
                        <label className="text-base text-muted">
                          Inicio (s)
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            value={Number(h.start.toFixed(1))}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setEditedHighlights((prev) => {
                                const base =
                                  prev ??
                                  highlights.map((x) => ({ ...x }));
                                const next = [...base];
                                next[i] = {
                                  ...next[i],
                                  start: Number.isFinite(v) ? v : next[i].start,
                                };
                                return next;
                              });
                            }}
                            className="mt-0.5 w-full rounded border border-border bg-panel px-2 py-1 font-mono text-base"
                          />
                        </label>
                        <label className="text-base text-muted">
                          Fin (s)
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            value={Number(h.end.toFixed(1))}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setEditedHighlights((prev) => {
                                const base =
                                  prev ??
                                  highlights.map((x) => ({ ...x }));
                                const next = [...base];
                                next[i] = {
                                  ...next[i],
                                  end: Number.isFinite(v) ? v : next[i].end,
                                };
                                return next;
                              });
                            }}
                            className="mt-0.5 w-full rounded border border-border bg-panel px-2 py-1 font-mono text-base"
                          />
                        </label>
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
                <p className="text-xs font-medium">Pack de descarga</p>
                {clipLinks.length === 0 ? (
                  <>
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
                  </>
                ) : null}
                {clipLinks.map((c) => (
                  <a
                    key={c.file}
                    className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                    href={exportApiUrl(job.id, c.file)}
                  >
                    {c.label}
                  </a>
                ))}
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

        {!homeMode ? (
          <button
            type="button"
            onClick={() => openProjectsModal(projectId)}
            className="block w-full pt-2 text-center text-base text-accent hover:underline"
          >
            Ver proyectos
          </button>
        ) : null}
      </div>
    </div>
  );
}
