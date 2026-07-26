/**
 * Smoke Talking Head → Short (Automate A).
 * Default: WHISPER_MODE=off so it runs without faster-whisper; still exercises
 * fit-vertical, auto-zoom, copywriting, thumbnail, export.
 *
 * With SMOKE_ASR=1: keeps WHISPER_MODE=local (or env) and requires a real transcript.
 *
 * Usage:
 *   pnpm smoke:talking-head
 *   SMOKE_ASR=1 pnpm smoke:talking-head:asr
 */
import { createId, getPreset } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import {
  REPO_ROOT,
  prisma,
  relativeToStorage,
  uploadsDir,
} from "@video-studio/db";
import { access, copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runJob } from "../apps/worker/src/runner";

async function ensureFixture(): Promise<string> {
  const fixture = path.join(REPO_ROOT, "storage/fixtures/sample.mp4");
  try {
    await access(fixture);
    return fixture;
  } catch {
    /* generate via root fixture script expectation */
  }
  await mkdir(path.dirname(fixture), { recursive: true });
  const { spawn } = await import("node:child_process");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      "ffmpeg",
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=3",
        "-f",
        "lavfi",
        "-i",
        "color=c=gray:s=1280x720:d=5",
        "-shortest",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        fixture,
      ],
      { stdio: "inherit" },
    );
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`)),
    );
  });
  return fixture;
}

async function main() {
  const smokeAsr = process.env.SMOKE_ASR === "1";
  if (smokeAsr) {
    if ((process.env.WHISPER_MODE ?? "local") === "off") {
      console.error(
        "SMOKE_ASR=1 requires WHISPER_MODE=local (not off). Install faster-whisper first.",
      );
      process.exit(1);
    }
    process.env.WHISPER_MODE = process.env.WHISPER_MODE ?? "local";
    console.log("SMOKE_ASR=1 — running with live Whisper");
  } else {
    // Force off so default smoke is hermetic even if .env sets WHISPER_MODE=local
    process.env.WHISPER_MODE = "off";
  }

  const fixture = await ensureFixture();
  const assetId = createId();
  const projectId = createId();
  const dir = uploadsDir(assetId);
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, "source.mp4");
  await copyFile(fixture, dest);

  await prisma.asset.create({
    data: {
      id: assetId,
      kind: "video",
      originalName: "sample.mp4",
      storagePath: relativeToStorage(dest),
      mimeType: "video/mp4",
      bytes: 1,
      probeJson: "{}",
    },
  });

  const now = new Date().toISOString();
  const trackId = createId();
  const timeline: Project = {
    id: projectId,
    name: "smoke-talking-head",
    fps: 30,
    width: 1280,
    height: 720,
    tracks: [
      {
        id: trackId,
        type: "video",
        name: "V1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [
          {
            id: createId(),
            assetId,
            start: 0,
            duration: 5,
            in: 0,
            out: 5,
            transform: {
              x: 0,
              y: 0,
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
            },
            effects: [],
          },
        ],
      },
    ],
    assetIds: [assetId],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };

  await prisma.project.create({
    data: {
      id: projectId,
      name: "smoke-talking-head",
      timelineJson: JSON.stringify(timeline),
      width: 1280,
      height: 720,
    },
  });
  await prisma.projectAsset.create({ data: { projectId, assetId } });

  const preset = getPreset("talking-head-short")!;
  const jobId = createId();
  await prisma.job.create({
    data: {
      id: jobId,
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
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { steps: true },
  });
  const outDir = path.join(REPO_ROOT, "storage/exports", jobId);
  const thumbs = path.join(REPO_ROOT, "storage/thumbs", jobId);
  const required = [
    path.join(outDir, "output.mp4"),
    path.join(outDir, "copy.json"),
    path.join(outDir, "captions.srt"),
  ];
  const optionalOrAlt = [
    path.join(thumbs, "cover.jpg"),
    path.join(outDir, "cover.jpg"),
  ];
  const missing: string[] = [];
  for (const f of required) {
    try {
      await access(f);
    } catch {
      missing.push(path.basename(f));
    }
  }
  let hasCover = false;
  for (const f of optionalOrAlt) {
    try {
      await access(f);
      hasCover = true;
      break;
    } catch {
      /* next */
    }
  }
  if (!hasCover) missing.push("cover.jpg");

  if (smokeAsr) {
    const tr = job?.steps.find((s) => s.key === "transcribe");
    if (tr?.status !== "completed") {
      missing.push("transcribe-step");
    }
  }

  let ttfpsSec: number | null = null;
  if (job?.resultJson) {
    try {
      const result = JSON.parse(job.resultJson) as {
        stats?: { ttfpsSec?: number };
      };
      ttfpsSec = result.stats?.ttfpsSec ?? null;
    } catch {
      /* ignore */
    }
  }

  const summary = {
    status: job?.status,
    error: job?.error,
    smokeAsr,
    whisperMode: process.env.WHISPER_MODE,
    ttfpsSec,
    missing,
    steps: job?.steps.map((s) => ({
      key: s.key,
      status: s.status,
      log: s.log?.slice(0, 120),
    })),
  };
  console.log(JSON.stringify(summary, null, 2));
  await writeFile(
    path.join(outDir, "smoke-summary.json"),
    JSON.stringify(summary, null, 2),
  ).catch(() => undefined);

  if (job?.status !== "completed" || missing.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
