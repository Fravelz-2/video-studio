"use client";

import { PRESETS } from "@video-studio/core";
import { useCallback, useEffect, useState } from "react";
import { useProjectStore } from "@/stores/project-store";

type JobStep = {
  id: string;
  key: string;
  status: string;
  progress: number;
};

type Job = {
  id: string;
  status: string;
  progress: number;
  steps: JobStep[];
  error?: string | null;
  result?: {
    artifacts?: Array<{ kind: string; path: string; label: string }>;
  } | null;
};

type Props = { projectId: string };

export function AutomatePanel({ projectId }: Props) {
  const assets = useProjectStore((s) => s.assets);
  const presetId = useProjectStore((s) => s.presetId);
  const setPresetId = useProjectStore((s) => s.setPresetId);
  const openProjectsModal = useProjectStore((s) => s.openProjectsModal);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pollJob = useCallback(async (id: string) => {
    const res = await fetch(`/api/jobs/${id}`);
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
    try {
      const jobRes = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          presetId,
          type: "pipeline",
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Ajustes / Automatizar</h2>
        <p className="text-base text-muted">
          Preset + worker local (`pnpm worker`)
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <p className="text-base font-medium tracking-wide text-muted uppercase">
          Presets
        </p>
        <ul className="space-y-2.5">
          {PRESETS.map((preset) => (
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
                  className="flex justify-between font-mono text-base text-muted"
                >
                  <span>
                    {s.key} · {s.status}
                  </span>
                  <span>{Math.round(s.progress)}%</span>
                </li>
              ))}
            </ul>
            {job.error ? (
              <p className="text-base text-danger">{job.error}</p>
            ) : null}
            {job.status === "completed" ? (
              <div className="flex flex-col gap-1 pt-1">
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={`/api/exports/${job.id}/output.mp4`}
                >
                  Descargar MP4
                </a>
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={`/api/exports/${job.id}/captions.srt`}
                >
                  SRT
                </a>
                <a
                  className="rounded border border-border px-2 py-1 text-center text-base hover:border-accent"
                  href={`/api/exports/${job.id}/cover.jpg`}
                >
                  Miniatura
                </a>
              </div>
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
