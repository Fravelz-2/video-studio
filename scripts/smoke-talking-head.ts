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
  SYSTEM_USER_ID,
  prisma,
  relativeToStorage,
  uploadsDir,
} from "@video-studio/db";
import { access, copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runJob } from "../apps/worker/src/runner";
import {
  ensureSmokeDatabase,
  ensureSmokeFixture,
  smokeFail,
  smokePass,
} from "./lib/smoke-fixture";

async function main() {
  const smokeAsr = process.env.SMOKE_ASR === "1";
  if (smokeAsr) {
    if ((process.env.WHISPER_MODE ?? "local") === "off") {
      smokeFail(
        "SMOKE_ASR=1 requires WHISPER_MODE=local (not off). Install faster-whisper and run `pnpm doctor:env`.",
      );
    }
    process.env.WHISPER_MODE = process.env.WHISPER_MODE ?? "local";
    console.log("SMOKE_ASR=1 — running with live Whisper");
  } else {
    // Force off so default smoke is hermetic even if .env sets WHISPER_MODE=local
    process.env.WHISPER_MODE = "off";
  }

  await ensureSmokeDatabase(REPO_ROOT);
  const fixture = await ensureSmokeFixture(REPO_ROOT);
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
      ownerId: SYSTEM_USER_ID,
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
    // Non-empty SRT proves live ASR produced cues (not just an empty placeholder).
    try {
      const { readFile } = await import("node:fs/promises");
      const srt = await readFile(path.join(outDir, "captions.srt"), "utf8");
      if (!srt.trim() || !/\d{2}:\d{2}:\d{2}/.test(srt)) {
        missing.push("captions-asr-content");
      }
    } catch {
      missing.push("captions-asr-content");
    }
    const transcript = await prisma.transcript.findFirst({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
    if (!transcript?.fullText?.trim()) {
      missing.push("transcript-fullText");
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

  if (job?.status !== "completed" || missing.length) {
    smokeFail("smoke:talking-head", {
      status: job?.status,
      error: job?.error,
      missing,
    });
  }
  smokePass(
    smokeAsr
      ? "smoke:talking-head:asr (job completed, artifacts present)"
      : "smoke:talking-head (job completed, artifacts present)",
  );
}

main().catch((e) => {
  smokeFail("smoke:talking-head crashed", e);
});
