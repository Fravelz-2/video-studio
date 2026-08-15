import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { StudioHttpClient, StudioHttpError } from "./client";

type Handler = (url: URL, init?: RequestInit) => Promise<Response> | Response;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function clientWith(
  handler: Handler,
  extra?: { now?: () => number; sleep?: (ms: number) => Promise<void> },
): StudioHttpClient {
  return new StudioHttpClient({
    baseUrl: "http://127.0.0.1:3000",
    token: "secret-token",
    fetch: async (input, init) => handler(new URL(String(input)), init),
    now: extra?.now,
    sleep: extra?.sleep,
  });
}

describe("StudioHttpClient", () => {
  const prevPrompt = process.env.ENABLE_PROMPT_TO_VIDEO;
  afterEach(() => {
    if (prevPrompt === undefined) delete process.env.ENABLE_PROMPT_TO_VIDEO;
    else process.env.ENABLE_PROMPT_TO_VIDEO = prevPrompt;
  });

  it("sends Bearer token on GET /api/me", async () => {
    let auth: string | null = null;
    const client = clientWith((url, init) => {
      auth = new Headers(init?.headers).get("authorization");
      assert.equal(url.pathname, "/api/me");
      return json({ user: { id: "u1", plan: "pro" } });
    });
    const body = await client.getMe();
    assert.equal(auth, "Bearer secret-token");
    assert.deepEqual(body, { user: { id: "u1", plan: "pro" } });
  });

  it("throws StudioHttpError on non-OK JSON", async () => {
    const client = clientWith(() => json({ error: "Unauthorized" }, 401));
    await assert.rejects(
      () => client.listProjects(),
      (err: unknown) => {
        assert.ok(err instanceof StudioHttpError);
        assert.equal(err.status, 401);
        return true;
      },
    );
  });

  it("uploads a local file as multipart", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "studio-mcp-"));
    const filePath = path.join(dir, "clip.mp4");
    await writeFile(filePath, Buffer.from("fake-mp4"));

    let method = "";
    let hasFile = false;
    let projectId: FormDataEntryValue | null = null;
    const client = clientWith(async (url, init) => {
      method = init?.method ?? "";
      assert.equal(url.pathname, "/api/assets");
      const form = init?.body as FormData;
      hasFile = form.get("file") instanceof Blob;
      projectId = form.get("projectId");
      return json({
        asset: { id: "a1" },
        project: { id: "p1" },
      });
    });

    const result = await client.uploadAsset(filePath, "proj_existing");
    assert.equal(method, "POST");
    assert.equal(hasFile, true);
    assert.equal(projectId, "proj_existing");
    assert.equal((result as { asset: { id: string } }).asset.id, "a1");
  });

  it("creates a project from template", async () => {
    const client = clientWith((url, init) => {
      assert.equal(url.pathname, "/api/projects/from-template");
      assert.equal(init?.method, "POST");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.templateId, "tpl_user_maestros_day4");
      assert.equal(body.values.texto, "Gol");
      return json({ project: { id: "p2" }, warnings: [] });
    });
    const result = await client.createProjectFromTemplate({
      templateId: "tpl_user_maestros_day4",
      values: { texto: "Gol", video: "a1" },
    });
    assert.equal((result as { project: { id: string } }).project.id, "p2");
  });

  it("creates a pipeline job", async () => {
    const client = clientWith((url, init) => {
      assert.equal(url.pathname, "/api/jobs");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.presetId, "talking-head-short");
      assert.equal(body.type, "pipeline");
      return json({ job: { id: "j1", status: "queued" } });
    });
    const result = await client.createJob({
      projectId: "p1",
      presetId: "talking-head-short",
      type: "pipeline",
    });
    assert.equal((result as { job: { id: string } }).job.id, "j1");
  });

  it("rejects prompt-to-video unless explicitly enabled", async () => {
    delete process.env.ENABLE_PROMPT_TO_VIDEO;
    const client = clientWith(() => {
      throw new Error("should not call API");
    });
    await assert.rejects(
      () =>
        client.createJob({
          projectId: "p1",
          presetId: "prompt-to-video",
        }),
      /prompt-to-video/,
    );
  });

  it("waits until job is completed", async () => {
    const statuses = ["queued", "running", "completed"];
    const client = clientWith((url) => {
      assert.match(url.pathname, /^\/api\/jobs\/j1$/);
      return json({ job: { id: "j1", status: statuses.shift() } });
    }, { sleep: async () => undefined });
    const result = await client.waitForJob("j1", { intervalMs: 1, timeoutMs: 1000 });
    assert.equal((result as { job: { status: string } }).job.status, "completed");
    assert.equal(statuses.length, 0);
  });

  it("stops wait on awaiting_review", async () => {
    const client = clientWith(
      () => json({ job: { id: "j1", status: "awaiting_review" } }),
      { sleep: async () => undefined },
    );
    const result = await client.waitForJob("j1");
    assert.equal(
      (result as { job: { status: string } }).job.status,
      "awaiting_review",
    );
  });

  it("times out wait_for_job", async () => {
    let t = 0;
    const client = clientWith(
      () => json({ job: { id: "j1", status: "running" } }),
      {
        now: () => t,
        sleep: async (ms) => {
          t += ms;
        },
      },
    );
    await assert.rejects(
      () => client.waitForJob("j1", { timeoutMs: 5, intervalMs: 2 }),
      /timed out/,
    );
  });

  it("rejects download of non-allowlisted export names", async () => {
    const client = clientWith(() => {
      throw new Error("should not call API");
    });
    await assert.rejects(
      () => client.downloadExport("j1", "../secret.txt", "/tmp/out"),
      /not allowed/,
    );
  });

  it("writes allowlisted export bytes to disk", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "studio-mcp-dl-"));
    const dest = path.join(dir, "output.mp4");
    const client = clientWith((url) => {
      assert.equal(url.pathname, "/api/exports/j1/output.mp4");
      return new Response(Buffer.from("mp4-bytes"), { status: 200 });
    });
    const result = await client.downloadExport("j1", "output.mp4", dest);
    assert.equal(result.bytes, 9);
    assert.equal(await readFile(dest, "utf8"), "mp4-bytes");
  });
});
