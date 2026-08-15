import { apiFetch } from "@/lib/api-fetch";
import { fetchEnvStatusFlags } from "@/hooks/useSoftDb";
import { nextJobPollMs } from "@/lib/job-poll";
import { ensureProjectPersisted } from "@/lib/projects/ensure-persisted";

export type TranscribeLanguage = "es" | "en" | "auto";

type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

/**
 * Queue a transcribe-only job (no burn / export), poll until done,
 * and return transcript words for the project.
 */
export async function runAutoCaptions(opts: {
  assetId: string;
  language: TranscribeLanguage;
  signal?: AbortSignal;
  onProgress?: (msg: string) => void;
}): Promise<Array<{ start: number; end: number; text: string }>> {
  const projectId = await ensureProjectPersisted();
  if (!projectId) {
    throw new Error("No se pudo guardar el proyecto antes de transcribir");
  }

  const softDb = (await fetchEnvStatusFlags(opts.signal)).softDb;

  opts.onProgress?.("Encolando transcripción…");
  const createRes = await apiFetch("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId,
      type: "transcribe",
      assetId: opts.assetId,
      transcribeLanguage: opts.language,
      steps: [{ key: "transcribe", options: { language: opts.language } }],
    }),
    signal: opts.signal,
  });
  if (!createRes.ok) {
    const err = (await createRes.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(err?.error ?? `No se pudo crear el job (${createRes.status})`);
  }

  const created = (await createRes.json()) as { job: { id: string } };
  const jobId = created.job.id;

  let attempt = 0;
  for (;;) {
    if (opts.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const jobRes = await apiFetch(`/api/jobs/${jobId}`, { signal: opts.signal });
    if (!jobRes.ok) {
      throw new Error(`No se pudo consultar el job (${jobRes.status})`);
    }
    const data = (await jobRes.json()) as {
      job: { status: JobStatus; progress: number; error?: string | null };
    };
    const { status, progress, error } = data.job;
    if (status === "completed") break;
    if (status === "failed" || status === "cancelled") {
      throw new Error(
        error ||
          "Transcripción falló. Comprueba `pnpm doctor:env` y `pip install -r apps/worker/python/requirements.txt`.",
      );
    }
    opts.onProgress?.(
      status === "queued"
        ? "En cola… (¿está el worker en marcha?)"
        : `Transcribiendo… ${Math.round(progress)}%`,
    );
    await sleep(nextJobPollMs(attempt, softDb));
    attempt += 1;
  }

  opts.onProgress?.("Cargando transcript…");
  const projRes = await apiFetch(`/api/projects/${projectId}`, {
    signal: opts.signal,
  });
  if (!projRes.ok) {
    throw new Error("No se pudo cargar el transcript del proyecto");
  }
  const proj = (await projRes.json()) as {
    transcript?: {
      words?: Array<{ start: number; end: number; text: string }>;
    } | null;
  };
  const words = proj.transcript?.words ?? [];
  if (!words.length) {
    throw new Error(
      "Whisper no devolvió palabras. Comprueba audio, WHISPER_MODE y faster-whisper (`pnpm doctor:env`).",
    );
  }
  return words;
}
