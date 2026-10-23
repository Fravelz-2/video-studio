import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isAllowedExportName } from "./exports";

export class StudioHttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `Studio API ${status}`);
    this.name = "StudioHttpError";
    this.status = status;
    this.body = body;
  }
}

export type StudioFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export type StudioHttpClientOptions = {
  baseUrl: string;
  token: string;
  fetch?: StudioFetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type TemplateValues = {
  url?: string;
  texto?: string;
  logo?: string;
  video?: string;
  color?: string;
};

export type CreateJobBody = {
  projectId: string;
  presetId?: string;
  type?: "pipeline" | "export" | "probe" | "transcribe" | "preview";
  exportProfile?: string;
  bedMusicEnabled?: boolean;
  transcribeLanguage?: "es" | "en" | "auto";
  steps?: Array<{ key: string; options?: Record<string, unknown> }>;
  assetId?: string;
  prompt?: string;
};

export type ResumeHighlight = {
  start: number;
  end: number;
  score?: number;
  reason?: string;
};

const TERMINAL_JOB = new Set([
  "completed",
  "failed",
  "cancelled",
  "awaiting_review",
]);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class StudioHttpClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: StudioFetch;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(opts: StudioHttpClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.token = opts.token;
    this.fetchImpl = opts.fetch ?? fetch;
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? defaultSleep;
  }

  async getMe(): Promise<unknown> {
    return this.json("GET", "/api/me");
  }

  async listPresets(): Promise<unknown> {
    return this.json("GET", "/api/presets");
  }

  async listProjects(): Promise<unknown> {
    return this.json("GET", "/api/projects");
  }

  async getProject(id: string): Promise<unknown> {
    return this.json("GET", `/api/projects/${encodeURIComponent(id)}`);
  }

  async createProject(name?: string): Promise<unknown> {
    return this.json("POST", "/api/projects", name ? { name } : {});
  }

  async listTemplates(): Promise<unknown> {
    return this.json("GET", "/api/templates");
  }

  async uploadAsset(filePath: string, projectId?: string): Promise<unknown> {
    const abs = path.resolve(filePath);
    const buf = await readFile(abs);
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(buf)]), path.basename(abs));
    if (projectId) form.set("projectId", projectId);
    return this.json("POST", "/api/assets", form);
  }

  async createProjectFromTemplate(body: {
    templateId: string;
    name?: string;
    values?: TemplateValues;
  }): Promise<unknown> {
    return this.json("POST", "/api/projects/from-template", body);
  }

  async applyProjectVariables(
    projectId: string,
    values: TemplateValues,
  ): Promise<unknown> {
    return this.json(
      "POST",
      `/api/projects/${encodeURIComponent(projectId)}/apply-variables`,
      { values },
    );
  }

  async createJob(body: CreateJobBody): Promise<unknown> {
    if (
      body.presetId === "prompt-to-video" &&
      process.env.ENABLE_PROMPT_TO_VIDEO !== "1"
    ) {
      throw new Error(
        "preset prompt-to-video is frozen; set ENABLE_PROMPT_TO_VIDEO=1 to use it",
      );
    }
    return this.json("POST", "/api/jobs", body);
  }

  async getJob(id: string): Promise<unknown> {
    return this.json("GET", `/api/jobs/${encodeURIComponent(id)}`);
  }

  async waitForJob(
    jobId: string,
    opts?: { timeoutMs?: number; intervalMs?: number },
  ): Promise<unknown> {
    const timeoutMs = opts?.timeoutMs ?? 600_000;
    const intervalMs = opts?.intervalMs ?? 2_000;
    const start = this.now();
    while (true) {
      const data = (await this.getJob(jobId)) as { job?: { status?: string } };
      const status = data.job?.status;
      if (status && TERMINAL_JOB.has(status)) return data;
      if (this.now() - start >= timeoutMs) {
        throw new Error(
          `job ${jobId} timed out after ${timeoutMs}ms (status=${status ?? "unknown"})`,
        );
      }
      await this.sleep(intervalMs);
    }
  }

  async cancelJob(id: string): Promise<unknown> {
    return this.json("POST", `/api/jobs/${encodeURIComponent(id)}/cancel`, {});
  }

  async retryJob(
    id: string,
    body?: { mode?: "step" | "pipeline"; stepId?: string },
  ): Promise<unknown> {
    return this.json("POST", `/api/jobs/${encodeURIComponent(id)}/retry`, body ?? {});
  }

  async resumeJob(
    id: string,
    selectedHighlights: ResumeHighlight[],
  ): Promise<unknown> {
    return this.json("POST", `/api/jobs/${encodeURIComponent(id)}/resume`, {
      selectedHighlights,
    });
  }

  async downloadExport(
    jobId: string,
    file: string,
    destPath: string,
  ): Promise<{ path: string; bytes: number }> {
    const safe = path.basename(file);
    if (!isAllowedExportName(safe)) {
      throw new Error(`export file not allowed: ${file}`);
    }
    const res = await this.raw(
      "GET",
      `/api/exports/${encodeURIComponent(jobId)}/${encodeURIComponent(safe)}`,
    );
    if (!res.ok) {
      throw await this.errorFrom(res);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const abs = path.resolve(destPath);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, buf);
    return { path: abs, bytes: buf.length };
  }

  private headers(extra?: HeadersInit, skipJson = false): Headers {
    const headers = new Headers(extra);
    headers.set("Authorization", `Bearer ${this.token}`);
    if (!skipJson && !headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    return headers;
  }

  private async raw(
    method: string,
    pathname: string,
    body?: unknown,
  ): Promise<Response> {
    const init: RequestInit = { method };
    if (body instanceof FormData) {
      init.headers = this.headers(undefined, true);
      init.body = body;
    } else if (body !== undefined) {
      init.headers = this.headers();
      init.body = JSON.stringify(body);
    } else {
      init.headers = this.headers(undefined, true);
    }
    return this.fetchImpl(`${this.baseUrl}${pathname}`, init);
  }

  private async json(
    method: string,
    pathname: string,
    body?: unknown,
  ): Promise<unknown> {
    const res = await this.raw(method, pathname, body);
    if (!res.ok) throw await this.errorFrom(res);
    if (res.status === 204) return null;
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }

  private async errorFrom(res: Response): Promise<StudioHttpError> {
    let body: unknown = await res.text();
    try {
      body = JSON.parse(String(body));
    } catch {
      /* keep text */
    }
    const message =
      typeof body === "object" &&
      body &&
      "error" in body &&
      typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : `Studio API ${res.status}`;
    return new StudioHttpError(res.status, body, message);
  }
}
