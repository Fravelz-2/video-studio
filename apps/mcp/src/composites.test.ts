import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StudioHttpClient } from "./client";
import { runLongClips, runMaestrosClip, runTalkingHead } from "./composites";

function fakeClient(
  impl: Partial<StudioHttpClient>,
): StudioHttpClient {
  return impl as StudioHttpClient;
}

describe("runTalkingHead", () => {
  it("uploads, runs preset, waits, and lists artifacts", async () => {
    const calls: string[] = [];
    const client = fakeClient({
      async uploadAsset(filePath) {
        calls.push(`upload:${filePath}`);
        return { asset: { id: "a1" }, project: { id: "p1" } };
      },
      async createJob(body) {
        calls.push(`job:${body.presetId}:${body.projectId}`);
        return { job: { id: "j1", status: "queued" } };
      },
      async waitForJob(jobId) {
        calls.push(`wait:${jobId}`);
        return {
          job: {
            id: jobId,
            status: "completed",
            result: { artifacts: [{ kind: "video", path: "output.mp4" }] },
          },
        };
      },
    });

    const result = await runTalkingHead(client, {
      filePath: "/tmp/talk.mp4",
      bedMusicEnabled: false,
    });
    assert.deepEqual(calls, [
      "upload:/tmp/talk.mp4",
      "job:talking-head-short:p1",
      "wait:j1",
    ]);
    assert.equal(result.projectId, "p1");
    assert.equal(result.assetId, "a1");
    assert.equal(result.jobId, "j1");
    assert.ok(result.artifacts.includes("output.mp4"));
  });
});

describe("runLongClips", () => {
  it("uploads, waits for review, resumes, and completes", async () => {
    const calls: string[] = [];
    let waits = 0;
    const client = fakeClient({
      async uploadAsset(filePath) {
        calls.push(`upload:${filePath}`);
        return { asset: { id: "a2" }, project: { id: "p2" } };
      },
      async createJob(body) {
        calls.push(`job:${body.presetId}:${body.projectId}`);
        return { job: { id: "j2", status: "queued" } };
      },
      async waitForJob(jobId) {
        waits += 1;
        calls.push(`wait:${waits}:${jobId}`);
        if (waits === 1) {
          return {
            job: {
              id: jobId,
              status: "awaiting_review",
              result: {
                highlights: [
                  { start: 0.5, end: 2.0, score: 0.9, reason: "a" },
                  { start: 2.5, end: 4.0, score: 0.8, reason: "b" },
                ],
              },
            },
          };
        }
        return {
          job: {
            id: jobId,
            status: "completed",
            result: {
              artifacts: [
                { kind: "video", path: "clip-1.mp4" },
                { kind: "json", path: "clips.zip" },
              ],
            },
          },
        };
      },
      async resumeJob(jobId, selected) {
        calls.push(`resume:${jobId}:${selected.length}`);
        return { job: { id: jobId, status: "queued" } };
      },
    });

    const result = await runLongClips(client, {
      filePath: "/tmp/long.mp4",
      maxClips: 2,
    });
    assert.deepEqual(calls, [
      "upload:/tmp/long.mp4",
      "job:long-highlights:p2",
      "wait:1:j2",
      "resume:j2:2",
      "wait:2:j2",
    ]);
    assert.equal(result.jobId, "j2");
    assert.equal(result.selectedHighlights.length, 2);
    assert.ok(result.artifacts.includes("clip-1.mp4"));
  });
});

describe("runMaestrosClip", () => {
  it("uploads, instantiates template, and optionally exports", async () => {
    const calls: string[] = [];
    const client = fakeClient({
      async uploadAsset(filePath) {
        calls.push(`upload:${filePath}`);
        return { asset: { id: "a9" } };
      },
      async createProjectFromTemplate(body) {
        calls.push(
          `tpl:${body.templateId}:${body.values?.texto}:${body.values?.video}`,
        );
        return { project: { id: "p9" }, warnings: [] };
      },
      async createJob(body) {
        calls.push(`export:${body.type}:${body.projectId}`);
        return { job: { id: "j9", status: "queued" } };
      },
      async waitForJob(jobId) {
        calls.push(`wait:${jobId}`);
        return { job: { id: jobId, status: "completed" } };
      },
    });

    const result = await runMaestrosClip(client, {
      filePath: "/tmp/gol.mp4",
      texto: "Golazo",
      export: true,
    });
    assert.deepEqual(calls, [
      "upload:/tmp/gol.mp4",
      "tpl:tpl_user_maestros_day4:Golazo:a9",
      "export:export:p9",
      "wait:j9",
    ]);
    assert.equal(result.projectId, "p9");
    assert.equal(result.assetId, "a9");
    assert.equal(result.jobId, "j9");
  });
});
