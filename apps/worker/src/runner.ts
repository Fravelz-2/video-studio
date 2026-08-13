import type {
  Job,
  JobPayload,
  JobStep,
  PipelineStepKey,
  Project,
} from "@video-studio/core";
import {
  artifactsFromCompletedSteps,
  assertDurationWithinPlan,
  formatPipelineStepError,
  getPlanLimits,
  safeJsonParse,
} from "@video-studio/core";
import {
  absoluteFromStorage,
  appendJobLog,
  exportsDir,
  prisma,
  relativeToStorage,
  tmpDir,
} from "@video-studio/db";
import {
  CommandAbortedError,
  commandAbortContext,
  defaultCommandTimeoutMs,
} from "@video-studio/media";
import { hydrateAssetFromR2, uploadJobArtifactsToR2 } from "./media-io";
import { isJobStale } from "./job-stale";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { stepHandlers } from "./steps/index";

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function jobIsCancelled(jobId: string): Promise<boolean> {
  const row = await prisma.job.findUnique({
    where: { id: jobId },
    select: { status: true },
  });
  return row?.status === "cancelled";
}

/** Max age for a `running` job before it is failed as stale (default 2h). */
function staleRunningMs(): number {
  const raw = Number(process.env.JOB_STALE_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 2 * 60 * 60 * 1000;
}

/**
 * After a worker crash, re-queue jobs left in `running` so the queue is not
 * permanently blocked (single-worker claim assumes at most one running job).
 */
export async function reclaimCrashedJobs(): Promise<number> {
  const stuck = await prisma.job.findMany({
    where: { status: "running" },
    select: { id: true, startedAt: true },
  });
  const staleMs = staleRunningMs();
  const now = Date.now();
  let reclaimed = 0;
  for (const job of stuck) {
    if (!isJobStale(job.startedAt, now, staleMs)) continue;
    await prisma.jobStep.updateMany({
      where: { jobId: job.id, status: "running" },
      data: { status: "queued", progress: 0 },
    });
    await prisma.job.update({
      where: { id: job.id },
      data: {
        status: "queued",
        startedAt: null,
        finishedAt: null,
        error: null,
      },
    });
    await appendJobLog("job.reclaimed", {
      jobId: job.id,
      reason: "worker-startup-stale",
    });
    reclaimed += 1;
  }
  return reclaimed;
}

export async function claimNextJob(): Promise<string | null> {
  const stale = await prisma.job.findMany({ where: { status: "running" } });
  const staleMs = staleRunningMs();
  const now = Date.now();
  for (const running of stale) {
    if (!isJobStale(running.startedAt ?? running.createdAt, now, staleMs)) {
      continue;
    }
    await prisma.jobStep.updateMany({
      where: { jobId: running.id, status: "running" },
      data: {
        status: "failed",
        log: "Paso cancelado: job stale (timeout). Reintenta o cancela.",
      },
    });
    await failJob(
      running.id,
      `Job stale: running > ${Math.round(staleRunningMs() / 60000)} min without finish (set JOB_STALE_MS to tune).`,
      null,
    );
  }

  const queued = await prisma.job.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: 40,
  });

  for (const next of queued) {
    const owner = await prisma.user.findUnique({
      where: { id: next.ownerId },
      select: { plan: true },
    });
    const limits = getPlanLimits(owner?.plan ?? "free");
    const runningCount = await prisma.job.count({
      where: { ownerId: next.ownerId, status: "running" },
    });
    if (runningCount >= limits.concurrentRenders) continue;

    const claimed = await prisma.job.updateMany({
      where: { id: next.id, status: "queued" },
      data: {
        status: "running",
        startedAt: new Date(),
        progress: 0,
        error: null,
      },
    });
    if (claimed.count === 0) continue;
    await appendJobLog("job.started", { jobId: next.id });
    return next.id;
  }
  return null;
}

export async function runJob(jobId: string): Promise<void> {
  const jobRow = await prisma.job.findUnique({
    where: { id: jobId },
    include: { steps: { orderBy: { sortOrder: "asc" } }, project: true },
  });
  if (!jobRow) {
    await failJob(jobId, "Job not found after claim");
    return;
  }

  const payload = parseJson<JobPayload>(jobRow.payloadJson, { steps: [] });
  const project = parseJson<Project>(jobRow.project.timelineJson, {
    id: jobRow.project.id,
    name: jobRow.project.name,
    fps: jobRow.project.fps,
    width: jobRow.project.width,
    height: jobRow.project.height,
    tracks: [],
    assetIds: [],
    markers: [],
    createdAt: jobRow.project.createdAt.toISOString(),
    updatedAt: jobRow.project.updatedAt.toISOString(),
  });

  const assetLink = payload.assetId
    ? await prisma.projectAsset.findFirst({
        where: { projectId: jobRow.projectId, assetId: payload.assetId },
        include: { asset: true },
      })
    : await prisma.projectAsset.findFirst({
        where: { projectId: jobRow.projectId },
        include: { asset: true },
      });

  // Preview jobs may target an asset by id even if link lookup failed naming —
  // still allow direct asset fetch when payload.assetId is set.
  const asset =
    assetLink?.asset ??
    (payload.assetId
      ? await prisma.asset.findUnique({ where: { id: payload.assetId } })
      : null);

  if (!asset) {
    await failJob(jobId, "No asset linked to project");
    return;
  }

  const probe = safeJsonParse<{ durationSec?: number | null }>(asset.probeJson);
  const durationSec =
    probe.ok && typeof probe.value.durationSec === "number"
      ? probe.value.durationSec
      : null;
  if (durationSec != null) {
    const owner = await prisma.user.findUnique({
      where: { id: jobRow.ownerId },
      select: { plan: true },
    });
    const dur = assertDurationWithinPlan(
      durationSec,
      getPlanLimits(owner?.plan ?? "free"),
    );
    if (!dur.ok) {
      await failJob(jobId, dur.message);
      return;
    }
  }

  const abortCtl = new AbortController();
  await commandAbortContext.run(
    {
      signal: abortCtl.signal,
      timeoutMs: defaultCommandTimeoutMs(),
      shouldAbort: async () => {
        const cancelled = await jobIsCancelled(jobId);
        if (cancelled && !abortCtl.signal.aborted) abortCtl.abort();
        return cancelled;
      },
    },
    async () => {
  try {
  await hydrateAssetFromR2(asset);
  const sourcePath = absoluteFromStorage(asset.storagePath);
  const workDir = tmpDir(jobId);
  const outDir = exportsDir(jobId);
  await mkdir(workDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  let workingPath =
    payload.workingPath != null
      ? absoluteFromStorage(payload.workingPath)
      : sourcePath;
  let currentProject = project;
  const priorResult = parseJson<{
    artifacts?: Array<{
      kind: "video" | "audio" | "srt" | "image" | "json";
      path: string;
      label: string;
    }>;
    highlights?: unknown;
  }>(jobRow.resultJson, {});
  const fromSteps = artifactsFromCompletedSteps(jobRow.steps);
  const artifacts: Array<{
    kind: "video" | "audio" | "srt" | "image" | "json";
    path: string;
    label: string;
  }> = fromSteps.length ? [...fromSteps] : [...(priorResult.artifacts ?? [])];

  const weights = jobRow.steps.map(() => 1);
  const totalWeight = weights.reduce((a: number, b: number) => a + b, 0) || 1;
    for (let i = 0; i < jobRow.steps.length; i++) {
      const stepRow = jobRow.steps[i];
      const key = stepRow.key as PipelineStepKey;

      if (await jobIsCancelled(jobId)) {
        if (!abortCtl.signal.aborted) abortCtl.abort();
        await prisma.jobStep.updateMany({
          where: { jobId, status: { in: ["queued", "running"] } },
          data: { status: "cancelled" },
        });
        return;
      }

      if (stepRow.status === "completed") {
        const stepResult = parseJson<{ workingPath?: string }>(
          stepRow.resultJson,
          {},
        );
        if (stepResult.workingPath) {
          try {
            workingPath = absoluteFromStorage(stepResult.workingPath);
          } catch {
            /* keep */
          }
        }
        continue;
      }

      await prisma.jobStep.update({
        where: { id: stepRow.id },
        data: { status: "running", progress: 0 },
      });
      await appendJobLog("step.started", { jobId, key });

      const handler = stepHandlers[key];
      let stepOptions =
        payload.steps.find((s) => s.key === key)?.options ?? {};

      if (key === "clip-batch" && payload.selectedHighlights?.length) {
        stepOptions = {
          ...stepOptions,
          selectedHighlights: payload.selectedHighlights,
        };
      }
      if (key === "script" && payload.prompt) {
        stepOptions = { ...stepOptions, prompt: payload.prompt };
      }

      if (!handler) {
        await prisma.jobStep.update({
          where: { id: stepRow.id },
          data: {
            status: "completed",
            progress: 100,
            log: "skipped:not-implemented",
          },
        });
        continue;
      }

      const result = await handler({
        jobId,
        ownerId: jobRow.ownerId,
        key,
        options: stepOptions,
        project: currentProject,
        sourcePath,
        workingPath,
        workDir,
        outDir,
        assetId: asset.id,
        exportProfile: payload.exportProfile,
        updateProgress: async (n) => {
          await prisma.jobStep.update({
            where: { id: stepRow.id },
            data: { progress: n },
          });
          const done = weights
            .slice(0, i)
            .reduce((a: number, b: number) => a + b, 0);
          const overall = ((done + (n / 100) * weights[i]) / totalWeight) * 100;
          await prisma.job.update({
            where: { id: jobId },
            data: { progress: overall },
          });
        },
        log: async (line) => {
          await prisma.jobStep.update({
            where: { id: stepRow.id },
            data: { log: line.slice(0, 4000) },
          });
        },
      });

      currentProject = result.project;
      if (result.workingPath) workingPath = result.workingPath;
      if (result.artifacts) artifacts.push(...result.artifacts);

      const stepResultPayload = {
        ...(result.result ?? {}),
        ...(result.workingPath
          ? { workingPath: relativeToStorage(result.workingPath) }
          : {}),
        ...(result.artifacts?.length ? { artifacts: result.artifacts } : {}),
      };

      await prisma.jobStep.update({
        where: { id: stepRow.id },
        data: {
          status: "completed",
          progress: 100,
          resultJson: JSON.stringify(stepResultPayload),
        },
      });
      await appendJobLog("step.completed", { jobId, key });

      // Review gate after highlight-detect
      if (
        key === "highlight-detect" &&
        result.result?.awaitReview !== false &&
        !(payload.selectedHighlights && payload.selectedHighlights.length)
      ) {
        const nextPayload: JobPayload = {
          ...payload,
          workingPath: relativeToStorage(workingPath),
        };
        await prisma.job.update({
          where: { id: jobId },
          data: {
            status: "awaiting_review",
            progress: ((i + 1) / jobRow.steps.length) * 100,
            payloadJson: JSON.stringify(nextPayload),
            resultJson: JSON.stringify({
              artifacts,
              highlights: result.result?.highlights ?? [],
              workingPath: relativeToStorage(workingPath),
            }),
          },
        });
        await prisma.project.update({
          where: { id: jobRow.projectId },
          data: {
            timelineJson: JSON.stringify(currentProject),
            width: currentProject.width,
            height: currentProject.height,
          },
        });
        await appendJobLog("job.awaiting_review", { jobId });
        return;
      }
    }

    await prisma.project.update({
      where: { id: jobRow.projectId },
      data: {
        timelineJson: JSON.stringify(currentProject),
        width: currentProject.width,
        height: currentProject.height,
      },
    });

    if (!artifacts.some((a) => a.kind === "video")) {
      const finalOut = path.join(outDir, "output.mp4");
      const { runCommand, getFfmpegPath } = await import("@video-studio/media");
      await runCommand(getFfmpegPath(), [
        "-y",
        "-i",
        workingPath,
        "-c",
        "copy",
        finalOut,
      ]);
      artifacts.push({
        kind: "video",
        path: relativeToStorage(finalOut),
        label: "output",
      });
    }

    try {
      await uploadJobArtifactsToR2({
        ownerId: jobRow.ownerId,
        jobId,
        artifacts,
      });
    } catch (err) {
      console.warn(
        "[worker] R2 artifact upload failed",
        err instanceof Error ? err.message : err,
      );
    }

    if (await jobIsCancelled(jobId)) {
      await prisma.jobStep.updateMany({
        where: { jobId, status: { in: ["queued", "running"] } },
        data: { status: "cancelled" },
      });
      return;
    }

    const finishedAt = new Date();
    const startedMs = jobRow.startedAt?.getTime() ?? finishedAt.getTime();
    const ttfpsSec = Math.max(0, (finishedAt.getTime() - startedMs) / 1000);
    const completed = await prisma.job.updateMany({
      where: { id: jobId, status: "running" },
      data: {
        status: "completed",
        progress: 100,
        finishedAt,
        resultJson: JSON.stringify({
          artifacts,
          stats: { ttfpsSec: Number(ttfpsSec.toFixed(1)) },
        }),
      },
    });
    if (completed.count === 0) {
      await appendJobLog("job.cancelled", {
        jobId,
        reason: "skipped-complete",
      });
      return;
    }
    await appendJobLog("job.completed", {
      jobId,
      presetId: payload.presetId ?? null,
      ttfpsSec: Number(ttfpsSec.toFixed(1)),
      steps: jobRow.steps.length,
    });
  } catch (err) {
    if (
      err instanceof CommandAbortedError &&
      (err.reason === "cancelled" || err.reason === "signal")
    ) {
      await prisma.jobStep.updateMany({
        where: { jobId, status: { in: ["queued", "running"] } },
        data: { status: "cancelled" },
      });
      if (!(await jobIsCancelled(jobId))) {
        await prisma.job.updateMany({
          where: { id: jobId, status: { notIn: ["cancelled", "completed"] } },
          data: {
            status: "cancelled",
            finishedAt: new Date(),
            error: "cancelled",
          },
        });
      }
      await appendJobLog("job.cancelled", {
        jobId,
        reason: err.reason,
      });
      return;
    }
    const raw = err instanceof Error ? err.message : String(err);
    const runningStep = await prisma.jobStep.findFirst({
      where: { jobId, status: "running" },
    });
    const stepKey = runningStep?.key ?? null;
    const message = formatPipelineStepError(stepKey, raw);
    if (runningStep) {
      await prisma.jobStep.update({
        where: { id: runningStep.id },
        data: { status: "failed", log: message.slice(0, 4000) },
      });
    }
    await failJob(jobId, message, stepKey);
  }
    },
  );
}

async function failJob(
  jobId: string,
  error: string,
  stepKey?: string | null,
): Promise<void> {
  const updated = await prisma.job.updateMany({
    where: { id: jobId, status: { notIn: ["cancelled", "completed"] } },
    data: { status: "failed", error, finishedAt: new Date() },
  });
  if (updated.count === 0) return;
  await appendJobLog("job.failed", {
    jobId,
    error,
    stepKey: stepKey ?? null,
  });
}

export type { Job, JobStep };
