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

export interface RunnerContext {
  jobId: string;
  workingPath: string;
  project: Project;
  sourcePath: string;
}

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

  const assetLink = await prisma.projectAsset.findFirst({
    where: { projectId: jobRow.projectId },
    include: { asset: true },
  });
  if (!assetLink) {
    await failJob(jobId, "No asset linked to project");
    return;
  }

  const sourcePath = absoluteFromStorage(assetLink.asset.storagePath);
  const workDir = tmpDir(jobId);
  const outDir = exportsDir(jobId);
  await mkdir(workDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  let workingPath = sourcePath;
  let currentProject = project;
  const artifacts: Array<{
    kind: "video" | "audio" | "srt" | "image" | "json";
    path: string;
    label: string;
  }> = [];

  const weights = jobRow.steps.map(() => 1);
  const totalWeight = weights.reduce((a: number, b: number) => a + b, 0) || 1;

  try {
    for (let i = 0; i < jobRow.steps.length; i++) {
      const stepRow = jobRow.steps[i];
      const key = stepRow.key as PipelineStepKey;
      await prisma.jobStep.update({
        where: { id: stepRow.id },
        data: { status: "running", progress: 0 },
      });
      await appendJobLog("step.started", { jobId, key });

      const handler = stepHandlers[key];
      const stepOptions =
        payload.steps.find((s) => s.key === key)?.options ?? {};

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
        assetId: assetLink.asset.id,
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

      await prisma.jobStep.update({
        where: { id: stepRow.id },
        data: {
          status: "completed",
          progress: 100,
          resultJson: result.result ? JSON.stringify(result.result) : null,
        },
      });
      await appendJobLog("step.completed", { jobId, key });
    }

    await prisma.project.update({
      where: { id: jobRow.projectId },
      data: {
        timelineJson: JSON.stringify(currentProject),
        width: currentProject.width,
        height: currentProject.height,
      },
    });

    // Ensure final video artifact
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
