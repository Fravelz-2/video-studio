"use client";

import {
  CLIENT_ONLY_VISUALS_WARNING_ES,
  PIPELINE_STEP_LABELS,
  PRESETS,
  describePipelineStepFailure,
  timelineUsesClientOnlyVisuals,
} from "@video-studio/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { handleNumberArrowKey } from "@/components/editor/nudgeNumber";
import { ProgressBar, Spinner } from "@/components/loading";
import { apiFetch } from "@/lib/api-fetch";
import { editorPathWithModule } from "@/lib/editor-module";
import {
  applyCaptionCuesToProject,
  applyTranscriptWordsToProject,
  parseSrt,
} from "@/lib/hydrate-captions";
import { JOB_POLL_BASE_MS } from "@/lib/job-poll";
import { exportApiUrl } from "@/lib/media-url";
import { ensureProjectPersisted } from "@/lib/projects/ensure-persisted";
import { uploadProjectAsset } from "@/lib/upload-asset";
import { useProjectStore } from "@/stores/project-store";
import type { EditorAsset } from "@/stores/project-store";
import type { Project } from "@video-studio/core";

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
  startedAt?: string | null;
  finishedAt?: string | null;
  result?: {
    artifacts?: Artifact[];
    highlights?: Highlight[];
    stats?: { ttfpsSec?: number };
  } | null;
};

/** Presets shown in the UI; the rest stay available to the API / MCP. */
const PRESET_COPY: Record<string, { name: string; summary: string }> = {
  "talking-head-short": {
    name: "Short vertical",
    summary: "Quita silencios, añade subtítulos y zoom, y crea miniatura y título.",
  },
  "captions-only": {
    name: "Solo subtítulos",
    summary: "Transcribe y exporta en 1080p con subtítulos.",
  },
  "silence-only": {
    name: "Quitar silencios",
    summary: "Recorta las pausas y exporta en 1080p.",
  },
  "podcast-clips": {
    name: "Podcast a clips",
    summary: "Detecta hasta 5 momentos para revisar y exportar como shorts.",
  },
  "long-highlights": {
    name: "Vídeo largo a highlights",
    summary: "Detecta hasta 8 momentos para revisar y exportar.",
  },
};

const JOB_STATUS_LABELS: Record<string, string> = {
  queued: "En cola",
  running: "Procesando",
  completed: "Listo",
  failed: "Error",
  cancelled: "Cancelado",
  awaiting_review: "Pendiente de revisión",
  skipped: "Omitido",
};

/** Last-mile editor module after Automate: captions if present, else IA. */
function lastMileModule(job: Job): "texto" | "ia" {
  const hasCaptions = (job.result?.artifacts ?? []).some(
    (a) => a.kind === "srt" || a.label === "captions",
  );
  const burnedOrSrt = job.steps.some(
    (s) =>
      (s.key === "burn-captions" || s.key === "transcribe") &&
      s.status === "completed",
  );
  return hasCaptions || burnedOrSrt ? "texto" : "ia";
}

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
  const project = useProjectStore((s) => s.project);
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
  const [transcribeLanguage, setTranscribeLanguage] = useState<
    "es" | "en" | "auto"
  >("es");
  const [showAllPresets, setShowAllPresets] = useState(!homeMode);
  const bedMusicReadyRef = useRef<boolean | null>(null);
  const [bedMusicFile, setBedMusicFile] = useState<string | null>(null);
  const [copyPreview, setCopyPreview] = useState<{
    title: string;
    hashtags: string[];
  } | null>(null);
  const [selected, setSelected] = useState<Record<number, boolean> | null>(
    null,
  );
  const [editedHighlights, setEditedHighlights] = useState<Highlight[] | null>(
    null,
  );
  const [mediaBackend, setMediaBackend] = useState<"local" | "r2">("local");
  const [worker, setWorker] = useState<{
    online: boolean;
    hosted: boolean;
  } | null>(null);
  const [homeImporting, setHomeImporting] = useState(false);
  const homeFileRef = useRef<HTMLInputElement>(null);
  const reviewSeedJobId = useRef<string | null>(null);

  function adoptJob(next: Job) {
    setJob(next);
    if (next.status !== "completed") {
      setCopyPreview(null);
    }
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
    let cancelled = false;
    void (async () => {
      try {
        // Drafts on `/` are not in the DB yet; there are no jobs to restore.
        const [projRes, envRes] = await Promise.all([
          homeMode ? null : apiFetch(`/api/projects/${projectId}`),
          apiFetch("/api/env-status"),
        ]);
        if (cancelled) return;
        if (envRes.ok) {
          const env = (await envRes.json()) as {
            bedMusicReady?: boolean;
            bedMusicFile?: string | null;
            mediaBackend?: string;
            workerOnline?: boolean;
            hosted?: boolean;
          };
          if (cancelled) return;
          setWorker({
            online: Boolean(env.workerOnline),
            hosted: Boolean(env.hosted),
          });
          bedMusicReadyRef.current = Boolean(env.bedMusicReady);
          setBedMusicFile(env.bedMusicFile ?? null);
          if (env.mediaBackend === "r2") setMediaBackend("r2");
        }
        if (!projRes?.ok) return;
        const data = await projRes.json();
        if (cancelled) return;
        const jobs = (data.jobs ?? []) as Array<{ id: string; status: string }>;
        const interesting = jobs.find((j) =>
          ["running", "queued", "awaiting_review", "completed", "failed"].includes(
            j.status,
          ),
        );
        if (interesting) await pollJob(interesting.id);
      } catch {
        /* ignore hydrate errors */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, pollJob, homeMode]);

  useEffect(() => {
    if (job?.status !== "completed") return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(exportApiUrl(job.id, "copy.json"));
        if (!res.ok) return;
        const data = (await res.json()) as {
          title?: string;
          hashtags?: string[];
        };
        if (cancelled) return;
        if (data.title) {
          setCopyPreview({
            title: data.title,
            hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
          });
        }
      } catch {
        /* ignore preview errors */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [job?.id, job?.status]);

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
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const jobId = job.id;

    async function tick() {
      await pollJob(jobId);
      if (cancelled) return;
      timer = setTimeout(() => {
        void tick();
      }, JOB_POLL_BASE_MS);
    }

    timer = setTimeout(() => {
      void tick();
    }, JOB_POLL_BASE_MS);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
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
    if (bedMusic && bedMusicReadyRef.current === false) {
      setError(
        "No hay música de fondo disponible. Desactiva la opción para continuar.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    setSelected(null);
    setEditedHighlights(null);
    setCopyPreview(null);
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
          transcribeLanguage,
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
      let timeline = { ...data.project, id: projectId } as Project;
      const captionTrack = timeline.tracks?.find((t) => t.type === "caption");
      const hasCaptionClips = Boolean(captionTrack?.clips?.length);
      if (!hasCaptionClips) {
        const words = (data.transcript?.words ?? []) as Array<{
          start: number;
          end: number;
          text: string;
        }>;
        if (words.length) {
          timeline = applyTranscriptWordsToProject(timeline, words);
        } else if (job?.id) {
          try {
            const srtRes = await fetch(exportApiUrl(job.id, "captions.srt"));
            if (srtRes.ok) {
              const srt = await srtRes.text();
              const cues = parseSrt(srt);
              if (cues.length) {
                timeline = applyCaptionCuesToProject(timeline, cues);
              }
            }
          } catch {
            /* optional SRT hydrate */
          }
        }
      }
      load(timeline, nextAssets);
      const editorModule = job ? lastMileModule(job) : "texto";
      if (homeMode) {
        router.push(editorPathWithModule(projectId, editorModule));
        return;
      }
      setActiveModule(editorModule);
      setCatalogOpen(true);
      // Keep URL shareable for Subs/IA deep links after Abrir en editor.
      router.replace(editorPathWithModule(projectId, editorModule));
      setEditorNotice(
        editorModule === "texto"
          ? "Automate listo — revisa subtítulos y ajusta solo lo necesario"
          : "Automate listo — revisa el resultado en IA / timeline",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onHomeImport(file: File) {
    setHomeImporting(true);
    setError(null);
    try {
      const resolvedId = await ensureProjectPersisted();
      if (!resolvedId) throw new Error("No se pudo crear el proyecto");
      if (resolvedId !== projectId) {
        router.replace(editorPathWithModule(resolvedId, "ia"));
      }
      const uploaded = await uploadProjectAsset({
        file,
        projectId: resolvedId,
        mediaBackend,
      });
      const next: EditorAsset = {
        id: uploaded.id,
        kind: uploaded.kind,
        originalName: uploaded.originalName,
        mimeType: uploaded.mimeType,
        bytes: uploaded.bytes,
        probe: uploaded.probe ?? {
          durationSec: null,
          width: null,
          height: null,
          fps: null,
          videoCodec: null,
          audioCodec: null,
        },
      };
      const store = useProjectStore.getState();
      const current = store.assets;
      store.setAssets([next, ...current.filter((a) => a.id !== next.id)]);
      store.placeAssetOnTimeline(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHomeImporting(false);
    }
  }

  const jobRunning =
    job &&
    job.status !== "completed" &&
    job.status !== "failed" &&
    job.status !== "cancelled" &&
    job.status !== "awaiting_review";

  const primaryPresets = PRESETS.filter((p) => {
    if (!PRESET_COPY[p.id]) return false;
    if (homeMode && !showAllPresets) return p.id === "talking-head-short";
    return true;
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">
              {homeMode ? "Procesar" : "Automatizar"}
            </h2>
            {worker ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-base text-muted">
                <span
                  aria-hidden
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    worker.online ? "bg-ok" : "bg-muted/60"
                  }`}
                />
                {worker.online ? "Procesador listo" : "Procesador apagado"}
              </p>
            ) : null}
          </div>
          {homeMode ? (
            <Link
              href={`/edit/${projectId}`}
              className="shrink-0 text-base text-accent hover:underline"
            >
              Ir al editor
            </Link>
          ) : null}
        </div>
        {worker && !worker.online ? (
          <p className="mt-2 text-base text-muted">
            {worker.hosted
              ? "Los presets se ejecutan en la versión local. Aquí puedes editar, subtitular y exportar."
              : "Los presets quedan en cola hasta que arranques el procesador (pnpm worker)."}
          </p>
        ) : null}
        {cloudHint ? (
          <p className="mt-2 rounded-md border border-border bg-panel-elevated px-3 py-2 text-base text-muted">
            Hay APIs cloud configuradas: algunos pasos pueden enviar datos fuera
            de esta máquina.
          </p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-3">
        {homeMode ? (
          <div
            className="border border-dashed border-border/70 bg-panel-elevated/40 px-3 py-5 text-center"
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void onHomeImport(f);
            }}
          >
            <p className="text-sm font-medium">Suelta un vídeo aquí</p>
            <p className="mt-1 text-base text-muted">
              Luego elige un preset y procésalo
            </p>
            <input
              ref={homeFileRef}
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void onHomeImport(f);
              }}
            />
            <button
              type="button"
              disabled={homeImporting}
              onClick={() => homeFileRef.current?.click()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs hover:border-accent disabled:opacity-40"
            >
              {homeImporting ? (
                <>
                  <Spinner size="sm" />
                  Subiendo…
                </>
              ) : (
                "Elegir archivo"
              )}
            </button>
            {assets.length > 0 ? (
              <p className="mt-2 truncate text-base text-muted">
                Listo: {assets[0]?.originalName}
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="text-base font-medium tracking-wide text-muted uppercase">
          Presets
        </p>
        <ul className="space-y-2.5">
          {primaryPresets.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                onClick={() => setPresetId(preset.id)}
                className={`w-full px-3 py-2.5 text-left ${
                  presetId === preset.id
                    ? "bg-accent-soft"
                    : "hover:bg-panel-elevated"
                }`}
              >
                <p className="text-xs font-medium">
                  {PRESET_COPY[preset.id]!.name}
                </p>
                <p className="mt-0.5 text-base leading-snug text-muted">
                  {PRESET_COPY[preset.id]!.summary}
                </p>
              </button>
            </li>
          ))}
        </ul>
        {homeMode ? (
          <button
            type="button"
            onClick={() => setShowAllPresets((v) => !v)}
            className="text-base text-accent hover:underline"
          >
            {showAllPresets ? "Menos presets" : "Más presets"}
          </button>
        ) : null}

        <label className="block text-base text-muted">
          Idioma del audio
          <select
            value={transcribeLanguage}
            onChange={(e) =>
              setTranscribeLanguage(e.target.value as "es" | "en" | "auto")
            }
            className="mt-1 w-full rounded-lg border border-border bg-panel-elevated px-3 py-2 text-foreground"
          >
            <option value="es">Español</option>
            <option value="en">English</option>
            <option value="auto">Detectar</option>
          </select>
        </label>

        {presetId.startsWith("talking-head") && bedMusicFile ? (
          <label className="flex flex-col gap-1 text-base text-muted">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={bedMusic}
                onChange={(e) => setBedMusic(e.target.checked)}
              />
              Música de fondo
            </span>
            <span className="truncate pl-6 text-muted">{bedMusicFile}</span>
          </label>
        ) : null}

        {project && timelineUsesClientOnlyVisuals(project) ? (
          <p className="rounded-md border border-border bg-panel-elevated px-3 py-2 text-base text-muted">
            {CLIENT_ONLY_VISUALS_WARNING_ES}
          </p>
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
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40"
        >
          {busy ? <Spinner size="sm" className="border-white border-r-transparent" /> : null}
          {busy ? "Enviando…" : "Procesar"}
        </button>
        {error ? <p className="text-base text-danger">{error}</p> : null}

        {job ? (
          <div className="space-y-2 rounded-lg border border-border bg-panel-elevated p-3">
            <p className="text-xs font-medium">
              {JOB_STATUS_LABELS[job.status] ?? job.status} ·{" "}
              {Math.round(job.progress)}%
            </p>
            <ProgressBar
              value={job.progress}
              label={JOB_STATUS_LABELS[job.status] ?? job.status}
            />
            <ul className="space-y-1">
              {job.steps?.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-col gap-0.5 text-base text-muted"
                >
                  <div className="flex justify-between gap-2">
                    <span>
                      {PIPELINE_STEP_LABELS[s.key] ?? s.key} ·{" "}
                      {JOB_STATUS_LABELS[s.status] ?? s.status}
                    </span>
                    <span>{Math.round(s.progress)}%</span>
                  </div>
                  {s.status === "running" || s.status === "queued" ? (
                    <ProgressBar value={s.progress} className="mt-0.5" />
                  ) : null}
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
                Cancelar
              </button>
            ) : null}

            {job.status === "failed" ? (
              <div className="flex flex-col gap-1.5 pt-1">
                <p className="text-base text-danger">
                  {describePipelineStepFailure(
                    failedStep?.key,
                    job.error,
                    failedStep?.log,
                  )}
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
                  Reintentar todo
                </button>
              </div>
            ) : null}

            {job.status === "awaiting_review" && !highlights.length ? (
              <p className="border-t border-border pt-2 text-base text-danger">
                No se detectaron momentos: el audio tiene muy poca voz.
              </p>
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
                      key={`${h.start}-${h.end}-${h.score}-${h.reason}`}
                      className="flex flex-col gap-1.5 rounded border border-border px-2 py-1.5 text-base"
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar clip (${h.start.toFixed(1)}s–${h.end.toFixed(1)}s)`}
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
                          <p className="text-base text-muted">
                            Puntuación {Math.round(h.score * 100)}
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
                              const raw = e.target.value;
                              if (!raw) return;
                              const v = Number(raw);
                              if (!Number.isFinite(v)) return;
                              setEditedHighlights((prev) => {
                                const base =
                                  prev ??
                                  highlights.map((x) => ({ ...x }));
                                const next = [...base];
                                next[i] = {
                                  ...next[i],
                                  start: v,
                                };
                                return next;
                              });
                            }}
                            onKeyDown={(e) => {
                              const nextVal = handleNumberArrowKey(e, {
                                value: h.start,
                                step: 0.1,
                                min: 0,
                              });
                              if (nextVal == null) return;
                              setEditedHighlights((prev) => {
                                const base =
                                  prev ??
                                  highlights.map((x) => ({ ...x }));
                                const next = [...base];
                                next[i] = {
                                  ...next[i],
                                  start: nextVal,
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
                              const raw = e.target.value;
                              if (!raw) return;
                              const v = Number(raw);
                              if (!Number.isFinite(v)) return;
                              setEditedHighlights((prev) => {
                                const base =
                                  prev ??
                                  highlights.map((x) => ({ ...x }));
                                const next = [...base];
                                next[i] = {
                                  ...next[i],
                                  end: v,
                                };
                                return next;
                              });
                            }}
                            onKeyDown={(e) => {
                              const nextVal = handleNumberArrowKey(e, {
                                value: h.end,
                                step: 0.1,
                                min: 0,
                              });
                              if (nextVal == null) return;
                              setEditedHighlights((prev) => {
                                const base =
                                  prev ??
                                  highlights.map((x) => ({ ...x }));
                                const next = [...base];
                                next[i] = {
                                  ...next[i],
                                  end: nextVal,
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
                <p className="text-xs font-medium">Descargas</p>
                {copyPreview ? (
                  <div className="mb-1 rounded border border-border bg-panel px-2 py-1.5 text-base">
                    <p className="font-medium text-foreground">
                      {copyPreview.title}
                    </p>
                    {copyPreview.hashtags.length ? (
                      <p className="mt-0.5 text-muted">
                        {copyPreview.hashtags.join(" ")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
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
                      Título y hashtags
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
                    Todos los clips (ZIP)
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
