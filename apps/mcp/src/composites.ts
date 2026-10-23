import type { ResumeHighlight, StudioHttpClient } from "./client";
import { TALKING_HEAD_ARTIFACTS } from "./exports";

const DEFAULT_MAESTROS_TEMPLATE = "tpl_user_maestros_day4";

function idOf(value: unknown, ...keys: string[]): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  let cur: unknown = value;
  for (const key of keys) {
    if (!cur || typeof cur !== "object" || !(key in cur)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return typeof cur === "string" && cur.length > 0 ? cur : undefined;
}

function artifactsFromJob(job: unknown): string[] {
  const listed: string[] = [];
  const result =
    job && typeof job === "object"
      ? (job as { result?: { artifacts?: unknown } }).result
      : undefined;
  const arts = result?.artifacts;
  if (Array.isArray(arts)) {
    for (const item of arts) {
      if (item && typeof item === "object" && "path" in item) {
        const p = (item as { path?: unknown }).path;
        if (typeof p === "string" && p.length > 0) {
          listed.push(p.split(/[/\\]/).pop() ?? p);
        }
      } else if (typeof item === "string") {
        listed.push(item.split(/[/\\]/).pop() ?? item);
      }
    }
  }
  if (listed.length > 0) return [...new Set(listed)];
  return [...TALKING_HEAD_ARTIFACTS];
}

function highlightsFromJob(job: unknown): ResumeHighlight[] {
  const result =
    job && typeof job === "object"
      ? (job as { result?: { highlights?: unknown } }).result
      : undefined;
  const raw = result?.highlights;
  if (!Array.isArray(raw)) return [];
  const out: ResumeHighlight[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const h = item as Record<string, unknown>;
    if (typeof h.start !== "number" || typeof h.end !== "number") continue;
    if (!(h.end > h.start + 0.4)) continue;
    out.push({
      start: h.start,
      end: h.end,
      score: typeof h.score === "number" ? h.score : undefined,
      reason: typeof h.reason === "string" ? h.reason : undefined,
    });
  }
  return out;
}

function jobStatus(data: unknown): string | undefined {
  const job =
    data && typeof data === "object" && "job" in data
      ? (data as { job?: unknown }).job
      : data;
  if (job && typeof job === "object" && "status" in job) {
    const s = (job as { status?: unknown }).status;
    return typeof s === "string" ? s : undefined;
  }
  return undefined;
}

export type TalkingHeadResult = {
  projectId: string;
  assetId: string;
  jobId: string;
  job: unknown;
  artifacts: string[];
};

export async function runTalkingHead(
  client: StudioHttpClient,
  opts: {
    filePath: string;
    presetId?: string;
    bedMusicEnabled?: boolean;
    transcribeLanguage?: "es" | "en" | "auto";
    timeoutMs?: number;
    intervalMs?: number;
  },
): Promise<TalkingHeadResult> {
  const upload = await client.uploadAsset(opts.filePath);
  const assetId = idOf(upload, "asset", "id");
  const projectId =
    idOf(upload, "project", "id") ?? idOf(upload, "projectId");
  if (!assetId || !projectId) {
    throw new Error("upload did not return asset/project ids");
  }
  const created = await client.createJob({
    projectId,
    presetId: opts.presetId ?? "talking-head-short",
    type: "pipeline",
    bedMusicEnabled: opts.bedMusicEnabled,
    transcribeLanguage: opts.transcribeLanguage,
  });
  const jobId = idOf(created, "job", "id");
  if (!jobId) throw new Error("createJob did not return job id");
  const waited = await client.waitForJob(jobId, {
    timeoutMs: opts.timeoutMs,
    intervalMs: opts.intervalMs,
  });
  const job = (waited as { job?: unknown }).job ?? waited;
  return {
    projectId,
    assetId,
    jobId,
    job,
    artifacts: artifactsFromJob(job),
  };
}

export type LongClipsResult = {
  projectId: string;
  assetId: string;
  jobId: string;
  job: unknown;
  selectedHighlights: ResumeHighlight[];
  artifacts: string[];
};

/**
 * Automate C: upload → long-highlights (or podcast-clips) → review gate →
 * auto-select highlights → resume → wait for clip packs.
 */
export async function runLongClips(
  client: StudioHttpClient,
  opts: {
    filePath: string;
    presetId?: "long-highlights" | "podcast-clips";
    maxClips?: number;
    selectedHighlights?: ResumeHighlight[];
    transcribeLanguage?: "es" | "en" | "auto";
    timeoutMs?: number;
    intervalMs?: number;
  },
): Promise<LongClipsResult> {
  const upload = await client.uploadAsset(opts.filePath);
  const assetId = idOf(upload, "asset", "id");
  const projectId =
    idOf(upload, "project", "id") ?? idOf(upload, "projectId");
  if (!assetId || !projectId) {
    throw new Error("upload did not return asset/project ids");
  }

  const created = await client.createJob({
    projectId,
    presetId: opts.presetId ?? "long-highlights",
    type: "pipeline",
    transcribeLanguage: opts.transcribeLanguage,
  });
  const jobId = idOf(created, "job", "id");
  if (!jobId) throw new Error("createJob did not return job id");

  const paused = await client.waitForJob(jobId, {
    timeoutMs: opts.timeoutMs,
    intervalMs: opts.intervalMs,
  });
  const pausedStatus = jobStatus(paused);
  if (pausedStatus !== "awaiting_review") {
    throw new Error(
      `expected awaiting_review after highlight-detect, got ${pausedStatus ?? "unknown"}`,
    );
  }
  const pausedJob = (paused as { job?: unknown }).job ?? paused;
  const detected = highlightsFromJob(pausedJob);
  const maxClips = Math.max(1, Math.min(opts.maxClips ?? 2, 8));
  let selected =
    opts.selectedHighlights && opts.selectedHighlights.length > 0
      ? opts.selectedHighlights
      : detected.slice(0, maxClips);
  if (!selected.length) {
    selected = [
      { start: 0.4, end: 2.4, score: 0.9, reason: "mcp-fallback-a" },
      { start: 2.5, end: 4.6, score: 0.85, reason: "mcp-fallback-b" },
    ].slice(0, maxClips);
  }

  await client.resumeJob(jobId, selected);
  const finished = await client.waitForJob(jobId, {
    timeoutMs: opts.timeoutMs,
    intervalMs: opts.intervalMs,
  });
  const finishedStatus = jobStatus(finished);
  if (finishedStatus !== "completed") {
    throw new Error(
      `expected completed after resume, got ${finishedStatus ?? "unknown"}`,
    );
  }
  const job = (finished as { job?: unknown }).job ?? finished;
  return {
    projectId,
    assetId,
    jobId,
    job,
    selectedHighlights: selected,
    artifacts: artifactsFromJob(job),
  };
}

export type MaestrosClipResult = {
  projectId: string;
  assetId: string;
  jobId: string | null;
  job: unknown | null;
  warnings: unknown;
};

export async function runMaestrosClip(
  client: StudioHttpClient,
  opts: {
    filePath: string;
    texto: string;
    templateId?: string;
    name?: string;
    export?: boolean;
    timeoutMs?: number;
    intervalMs?: number;
  },
): Promise<MaestrosClipResult> {
  const upload = await client.uploadAsset(opts.filePath);
  const assetId = idOf(upload, "asset", "id");
  if (!assetId) throw new Error("upload did not return asset id");
  const inst = await client.createProjectFromTemplate({
    templateId: opts.templateId ?? DEFAULT_MAESTROS_TEMPLATE,
    name: opts.name ?? `Maestros — ${opts.texto}`,
    values: { texto: opts.texto, video: assetId },
  });
  const projectId = idOf(inst, "project", "id");
  if (!projectId) {
    throw new Error("from-template did not return project id");
  }
  const warnings = (inst as { warnings?: unknown }).warnings ?? [];
  if (!opts.export) {
    return { projectId, assetId, jobId: null, job: null, warnings };
  }
  const created = await client.createJob({ projectId, type: "export" });
  const jobId = idOf(created, "job", "id");
  if (!jobId) throw new Error("createJob did not return job id");
  const waited = await client.waitForJob(jobId, {
    timeoutMs: opts.timeoutMs,
    intervalMs: opts.intervalMs,
  });
  const job = (waited as { job?: unknown }).job ?? waited;
  return { projectId, assetId, jobId, job, warnings };
}
