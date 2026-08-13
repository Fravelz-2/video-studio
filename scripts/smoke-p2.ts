/**
 * Local smoke: run silence-only pipeline against storage/fixtures/sample.mp4
 * Usage: pnpm exec tsx scripts/smoke-p2.ts
 */
import { createId, getPreset } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import {
  REPO_ROOT,
  SYSTEM_USER_ID,
  ensureSystemUser,
  prisma,
  relativeToStorage,
  uploadsDir,
} from "@video-studio/db";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { runJob } from "../apps/worker/src/runner";

async function main() {
  await ensureSystemUser();
  const fixture = path.join(REPO_ROOT, "storage/fixtures/sample.mp4");
  const assetId = createId();
  const projectId = createId();
  const dir = uploadsDir(assetId);
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, "source.mp4");
  await copyFile(fixture, dest);

  await prisma.asset.create({
    data: {
      id: assetId,
      ownerId: SYSTEM_USER_ID,
      kind: "video",
      originalName: "sample.mp4",
      storagePath: relativeToStorage(dest),
      mimeType: "video/mp4",
      bytes: BigInt(1),
      probeJson: "{}",
    },
  });

  const now = new Date().toISOString();
  const timeline: Project = {
    id: projectId,
    name: "smoke",
    fps: 30,
    width: 1280,
    height: 720,
    tracks: [],
    assetIds: [assetId],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
  await prisma.project.create({
    data: {
      id: projectId,
      ownerId: SYSTEM_USER_ID,
      name: "smoke",
      timelineJson: JSON.stringify(timeline),
      width: 1280,
      height: 720,
    },
  });
  await prisma.projectAsset.create({ data: { projectId, assetId } });

  const preset = getPreset("silence-only")!;
  const jobId = createId();
  await prisma.job.create({
    data: {
      id: jobId,
      ownerId: SYSTEM_USER_ID,
      projectId,
      type: "pipeline",
      status: "running",
      progress: 0,
      payloadJson: JSON.stringify({
        presetId: preset.id,
        steps: preset.steps,
      }),
      startedAt: new Date(),
      steps: {
        create: preset.steps.map((s, i) => ({
          id: createId(),
          key: s.key,
          status: "queued",
          progress: 0,
          sortOrder: i,
        })),
      },
    },
  });

  await runJob(jobId);
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  console.log(JSON.stringify({ status: job?.status, error: job?.error, result: job?.resultJson }, null, 2));
  if (job?.status !== "completed") process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
