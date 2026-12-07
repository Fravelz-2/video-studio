import { apiFetch } from "@/lib/api-fetch";
import { transcribeInBrowser } from "@/lib/asr/browser-asr";
import { JOB_POLL_BASE_MS } from "@/lib/job-poll";
import { ensureProjectPersisted } from "@/lib/projects/ensure-persisted";

export type TranscribeLanguage = "es" | "en" | "auto";

type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

/** Server Whisper needs the worker and faster-whisper; otherwise use the browser. */
async function serverTranscriptionReady(signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await apiFetch("/api/env-status", { signal });
    if (!res.ok) return false;
    const env = (await res.json()) as {
      workerOnline?: boolean;
      whisperReady?: boolean;
      whisperMode?: string;
    };
    return Boolean(
      env.workerOnline && env.whisperReady && env.whisperMode !== "off",
    );
  } catch {
    return false;
  }
}

/**
 * Transcribe an asset and return its words: through a worker job when the
 * local stack is up, or with Whisper in the browser (e.g. the Vercel demo).
 */
export async function runAutoCaptions(opts: {
  assetId: string;
  language: TranscribeLanguage;
  signal?: AbortSignal;
  onProgress?: (msg: string) => void;
}): Promise<Array<{ start: number; end: number; text: string }>> {
  if (!(await serverTranscriptionReady(opts.signal))) {
    return transcribeInBrowser(opts);
  }

  const projectId = await ensureProjectPersisted();
  if (!projectId) {
    throw new Error("No se pudo guardar el proyecto antes de transcribir");
  }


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
        ? "En cola…"
        : `Transcribiendo… ${Math.round(progress)}%`,
    );
    await sleep(JOB_POLL_BASE_MS);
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
