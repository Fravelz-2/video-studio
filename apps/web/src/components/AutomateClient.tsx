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
  resultJson?: string | null;
  result?: {
    artifacts?: Array<{ kind: string; path: string; label: string }>;
    highlights?: Highlight[];
  } | null;
  steps: JobStep[];
  error?: string | null;
};

type Mode = "upload" | "prompt";

const UPLOAD_PRESETS = PRESETS.filter((p) => p.id !== "prompt-to-video");

export function AutomateClient() {
  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState("");
  const [presetId, setPresetId] = useState("talking-head-short");
  const [bedMusic, setBedMusic] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selected, setSelected] = useState<Record<number, boolean> | null>(null);

  const presets = useMemo(
    () => (mode === "prompt" ? PRESETS.filter((p) => p.id === "prompt-to-video") : UPLOAD_PRESETS),
    [mode],
  );

  const highlights = job?.result?.highlights ?? [];
  const selection = selected ?? Object.fromEntries(highlights.map((_, i) => [i, true]));

  function chooseMode(next: Mode) {
    setMode(next);
    if (next === "prompt") setPresetId("prompt-to-video");
    else setPresetId((id) => (id === "prompt-to-video" ? "talking-head-short" : id));
  }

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

  async function onProcessUpload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setJob(null);
    setSelected(null);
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

  async function onProcessPrompt() {
    if (!prompt.trim()) return;
    setBusy(true);
    setError(null);
    setJob(null);
    setSelected(null);
    try {
      const created = await fetch("/api/projects/from-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      if (!created.ok) throw new Error(await created.text());
      const data = await created.json();
      setProjectId(data.project.id);
      setAssetId(data.asset.id);

      const jobRes = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: data.project.id,
          presetId: "prompt-to-video",
          type: "pipeline",
          prompt: prompt.trim(),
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

  async function onRetry(modeRetry: "step" | "pipeline") {
    if (!job) return;
    setBusy(true);
    setError(null);
    try {
      const failed = job.steps.find((s) => s.status === "failed");
      const res = await fetch(`/api/jobs/${job.id}/retry`, {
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
      const res = await fetch(`/api/jobs/${job.id}/resume`, {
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

  const artifacts = job?.result?.artifacts ?? [];
  const failedStep = job?.steps?.find((s) => s.status === "failed");
  const cloudHint =
    typeof process !== "undefined" &&
    Boolean(
      // client-safe hint only via NEXT_PUBLIC_
      process.env.NEXT_PUBLIC_CLOUD_AI === "1",
    );

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="font-mono text-xs tracking-[0.2em] text-accent uppercase">
          Video Studio
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Automatizar
        </h1>
        <p className="max-w-xl text-base text-muted">
          Sube un video o escribe un prompt. El worker local procesa el preset
          (`pnpm worker`).
        </p>
        {cloudHint ? (
          <p className="rounded-md border border-border bg-panel px-3 py-2 text-sm text-muted">
            Hay APIs cloud configuradas: algunos pasos pueden enviar datos fuera
            de esta máquina.
          </p>
        ) : null}
      </header>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => chooseMode("upload")}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            mode === "upload"
              ? "bg-accent text-background"
              : "border border-border text-muted"
          }`}
        >
          Subir
        </button>
        <button
          type="button"
          onClick={() => chooseMode("prompt")}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            mode === "prompt"
              ? "bg-accent text-background"
              : "border border-border text-muted"
          }`}
        >
          Desde prompt
        </button>
      </div>

      {mode === "upload" ? (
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
      ) : (
        <section className="space-y-3">
          <label className="block text-sm font-medium text-muted" htmlFor="prompt">
            Brief / prompt
          </label>
          <textarea
            id="prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={5}
            placeholder="Explica en un párrafo el video que quieres generar…"
            className="w-full rounded-xl border border-border bg-panel px-4 py-3 text-sm outline-none focus:border-accent"
          />
        </section>
      )}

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

        {mode === "upload" && presetId.startsWith("talking-head") ? (
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={bedMusic}
              onChange={(e) => setBedMusic(e.target.checked)}
            />
            Música de fondo (requiere archivos en storage/music/)
          </label>
        ) : null}

        <button
          type="button"
          disabled={
            busy ||
            (mode === "upload" ? !file : !prompt.trim())
          }
          onClick={() =>
            void (mode === "upload" ? onProcessUpload() : onProcessPrompt())
          }
          className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-background disabled:opacity-40"
        >
          {busy ? "Procesando…" : "Procesar"}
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
              <Link className="text-sm text-accent" href={`/edit/${projectId}`}>
                Abrir editor
              </Link>
            ) : null}
          </div>
          <ul className="space-y-2 text-sm">
            {job.steps?.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-0.5 font-mono text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {s.key} · {s.status}
                  </span>
                  <span className="text-muted">{Math.round(s.progress)}%</span>
                </div>
                {s.log && (s.status === "failed" || s.status === "running") ? (
                  <span className="text-muted">{s.log}</span>
                ) : null}
              </li>
            ))}
          </ul>

          {job.status === "failed" ? (
            <div className="flex flex-wrap gap-2 pt-2">
              <p className="w-full text-sm text-red-400">
                {failedStep
                  ? `Falló el paso «${failedStep.key}»: ${job.error ?? failedStep.log ?? ""}`
                  : job.error}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRetry("step")}
                className="rounded-md border border-border px-3 py-1.5 text-sm"
              >
                Reintentar paso
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRetry("pipeline")}
                className="rounded-md border border-border px-3 py-1.5 text-sm"
              >
                Reintentar pipeline
              </button>
            </div>
          ) : null}

          {job.status === "awaiting_review" && job.result?.highlights ? (
            <div className="space-y-3 border-t border-border pt-3">
              <h3 className="text-sm font-medium">Revisar clips detectados</h3>
              <ul className="space-y-2">
                {job.result.highlights.map((h, i) => (
                  <li
                    key={`${h.start}-${h.end}`}
                    className="flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm"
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
                      <p className="font-mono text-xs text-muted">
                        {h.start.toFixed(1)}s – {h.end.toFixed(1)}s · score{" "}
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
                className="rounded-md bg-accent px-3 py-1.5 text-sm text-background"
              >
                Exportar seleccionados
              </button>
            </div>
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
              <a
                className="rounded-md border border-border px-3 py-1.5 text-sm"
                href={`/api/exports/${job.id}/copy.json`}
              >
                Copy JSON
              </a>
              {artifacts.some((a) => a.label === "clips-zip") ||
              artifacts.some((a) => a.label.startsWith("clip-")) ? (
                <a
                  className="rounded-md border border-border px-3 py-1.5 text-sm"
                  href={`/api/exports/${job.id}/clips.zip`}
                >
                  Pack clips (ZIP)
                </a>
              ) : null}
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
          Inicio
        </Link>
        <span>Worker local requerido para jobs</span>
      </footer>
    </main>
  );
}
