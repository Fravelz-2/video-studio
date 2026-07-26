import type {
  Job,
  JobPayload,
  JobStep,
  PipelineStepKey,
  Project,
} from "@video-studio/core";
import {
  absoluteFromStorage,
  appendJobLog,
  exportsDir,
  prisma,
  relativeToStorage,
  tmpDir,
} from "@video-studio/db";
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

export async function claimNextJob(): Promise<string | null> {
  const running = await prisma.job.findFirst({ where: { status: "running" } });
  if (running) return null;

  const next = await prisma.job.findFirst({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
  });
  if (!next) return null;

  await prisma.job.update({
    where: { id: next.id },
    data: { status: "running", startedAt: new Date(), progress: 0 },
  });
  await appendJobLog("job.started", { jobId: next.id });
  return next.id;
}

export async function runJob(jobId: string): Promise<void> {
  const jobRow = await prisma.job.findUnique({
    where: { id: jobId },
    include: { steps: { orderBy: { sortOrder: "asc" } }, project: true },
  });
  if (!jobRow) return;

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
  const artifacts: Array<{
    kind: "video" | "audio" | "srt" | "image" | "json";
    path: string;
    label: string;
  }> = [...(priorResult.artifacts ?? [])];

  const weights = jobRow.steps.map(() => 1);
  const totalWeight = weights.reduce((a: number, b: number) => a + b, 0) || 1;

  try {
    for (let i = 0; i < jobRow.steps.length; i++) {
      const stepRow = jobRow.steps[i];
      const key = stepRow.key as PipelineStepKey;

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

    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: "completed",
        progress: 100,
        finishedAt: new Date(),
        resultJson: JSON.stringify({ artifacts }),
      },
    });
    await appendJobLog("job.completed", { jobId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Mark current running step failed
    const runningStep = await prisma.jobStep.findFirst({
      where: { jobId, status: "running" },
    });
    if (runningStep) {
      await prisma.jobStep.update({
        where: { id: runningStep.id },
        data: { status: "failed", log: message.slice(0, 4000) },
      });
    }
    await failJob(jobId, message);
  }
}

async function failJob(jobId: string, error: string): Promise<void> {
  await prisma.job.update({
    where: { id: jobId },
    data: { status: "failed", error, finishedAt: new Date() },
  });
  await appendJobLog("job.failed", { jobId, error });
}

export type { Job, JobStep };
