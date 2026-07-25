"use client";

import { PRESETS } from "@video-studio/core";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type JobStep = {
  id: string;
  key: string;
  status: string;
  progress: number;
  log?: string | null;
};

type Job = {
  id: string;
  status: string;
  progress: number;
  resultJson?: string | null;
  result?: {
    artifacts?: Array<{ kind: string; path: string; label: string }>;
  } | null;
  steps: JobStep[];
  error?: string | null;
};

export function AutomateClient() {
  const [file, setFile] = useState<File | null>(null);
  const [presetId, setPresetId] = useState("talking-head-short-mvp");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const presets = useMemo(() => PRESETS, []);

  const pollJob = useCallback(async (id: string) => {
    const res = await fetch(`/api/jobs/${id}`);
    if (!res.ok) throw new Error(`job poll failed: ${res.status}`);
    const data = await res.json();
    setJob(data.job);
    return data.job as Job;
  }, []);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed" || job.status === "cancelled") {
      return;
    }
    const t = setInterval(() => {
      void pollJob(job.id);
    }, 1200);
    return () => clearInterval(t);
  }, [job, pollJob]);

  async function onProcess() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const up = await fetch("/api/assets", { method: "POST", body: fd });
      if (!up.ok) throw new Error(await up.text());
      const upData = await up.json();
      setProjectId(upData.project.id);
      setAssetId(upData.asset.id);

      const jobRes = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: upData.project.id,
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

  const artifacts = job?.result?.artifacts ?? [];

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="font-mono text-xs tracking-[0.2em] text-accent uppercase">
          Video Studio
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Video Studio
        </h1>
        <p className="max-w-xl text-base text-muted">
          Sube un video, elige un preset y procesa en local con el worker
          (`pnpm worker`).
        </p>
      </header>

      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) setFile(f);
        }}
        className={`flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center ${
          dragOver ? "border-accent bg-accent-soft" : "border-border bg-panel"
        }`}
      >
        <p className="text-lg font-medium">
          {file ? file.name : "Arrastra un video aquí"}
        </p>
        <p className="text-sm text-muted">
          {file
            ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
            : "MP4 / MOV recomendado"}
        </p>
        <label className="mt-2 cursor-pointer rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background">
          Elegir archivo
          <input
            type="file"
            accept="video/*,audio/*"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium tracking-wide text-muted uppercase">
          Presets
        </h2>
        <ul className="grid gap-3">
          {presets.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                onClick={() => setPresetId(preset.id)}
                className={`w-full rounded-lg border px-4 py-3 text-left ${
                  presetId === preset.id
                    ? "border-accent bg-accent-soft"
                    : "border-border bg-panel"
                }`}
              >
                <p className="font-medium">{preset.name}</p>
                <p className="mt-1 font-mono text-xs text-muted">
                  {preset.steps.map((s) => s.key).join(" → ")}
                </p>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={!file || busy}
          onClick={() => void onProcess()}
          className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-background disabled:opacity-40"
        >
          {busy ? "Subiendo…" : "Procesar"}
        </button>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
      </section>

      {job ? (
        <section className="space-y-3 rounded-xl border border-border bg-panel p-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-medium">
              Job {job.status} · {Math.round(job.progress)}%
            </h2>
            {projectId ? (
              <Link
                className="text-sm text-accent"
                href={`/edit/${projectId}`}
              >
                Abrir editor
              </Link>
            ) : null}
          </div>
          <ul className="space-y-2 text-sm">
            {job.steps?.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-2 font-mono text-xs"
              >
                <span>
                  {s.key} · {s.status}
                </span>
                <span className="text-muted">{Math.round(s.progress)}%</span>
              </li>
            ))}
          </ul>
          {job.error ? (
            <p className="text-sm text-red-400">{job.error}</p>
          ) : null}
          {job.status === "completed" ? (
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                className="rounded-md border border-border px-3 py-1.5 text-sm"
                href={`/api/exports/${job.id}/output.mp4`}
              >
                Descargar MP4
              </a>
              <a
                className="rounded-md border border-border px-3 py-1.5 text-sm"
                href={`/api/exports/${job.id}/captions.srt`}
              >
                SRT
              </a>
              <a
                className="rounded-md border border-border px-3 py-1.5 text-sm"
                href={`/api/exports/${job.id}/cover.jpg`}
              >
                Miniatura
              </a>
              {projectId ? (
                <Link
                  className="rounded-md bg-accent px-3 py-1.5 text-sm text-background"
                  href={`/edit/${projectId}`}
                >
                  Abrir en editor
                </Link>
              ) : null}
            </div>
          ) : null}
          {artifacts.length > 0 ? (
            <p className="text-xs text-muted">
              Artefactos: {artifacts.map((a) => a.label).join(", ")}
            </p>
          ) : null}
          {assetId ? (
            <p className="font-mono text-base text-muted">asset {assetId}</p>
          ) : null}
        </section>
      ) : null}

      <footer className="flex flex-wrap gap-4 border-t border-border pt-6 text-sm text-muted">
        <Link className="hover:text-accent" href="/">
          Editor
        </Link>
        <span>Worker local requerido para jobs</span>
      </footer>
    </main>
  );
}
