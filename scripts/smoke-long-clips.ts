/**
 * Smoke Long → Highlights / Podcast → Clips (Automate C).
 * Seeds a dense synthetic transcript (WHISPER_MODE=off) and runs
 * highlight-detect → clip-batch with pre-selected windows.
 *
 * Usage: pnpm smoke:long-clips
 */
import { createId } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import {
  REPO_ROOT,
  prisma,
  relativeToStorage,
  uploadsDir,
} from "@video-studio/db";
import { access, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { runJob } from "../apps/worker/src/runner";
import {
  ensureSmokeDatabase,
  ensureSmokeFixture,
  smokeFail,
  smokePass,
} from "./lib/smoke-fixture";

function denseWords(durationSec: number, count: number) {
  const words: Array<{ id: string; start: number; end: number; text: string }> =
    [];
  const vocab = [
    "cómo",
    "mejorar",
    "tu",
    "contenido",
    "importante",
    "truco",
    "nunca",
    "olvides",
    "este",
    "secreto",
    "por",
    "qué",
    "funciona",
    "siempre",
    "aprende",
    "rápido",
  ];
  for (let i = 0; i < count; i++) {
    const start = (i / count) * durationSec;
    const end = Math.min(durationSec, start + durationSec / count / 1.2);
    words.push({
      id: createId(),
      start,
      end,
      text: vocab[i % vocab.length],
    });
  }
  return words;
}

async function main() {
  process.env.WHISPER_MODE = "off";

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
    name: "smoke-long-clips",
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
      name: "smoke-long-clips",
      timelineJson: JSON.stringify(timeline),
      width: 1280,
      height: 720,
    },
  });
  await prisma.projectAsset.create({ data: { projectId, assetId } });

  const words = denseWords(5, 40);
  const transcriptId = createId();
  await prisma.transcript.create({
    data: {
      id: transcriptId,
      projectId,
      language: "es",
      wordsJson: JSON.stringify(words),
      fullText: words.map((w) => w.text).join(" "),
    },
  });
  await prisma.project.update({
    where: { id: projectId },
    data: { transcriptId },
  });

  const selectedHighlights = [
    { start: 0.4, end: 2.4, score: 0.9, reason: "smoke-a" },
    { start: 2.5, end: 4.6, score: 0.85, reason: "smoke-b" },
  ];

  const steps = [
    { key: "probe" },
    {
      key: "highlight-detect",
      options: { maxHighlights: 3, windowSec: 5, awaitReview: false },
    },
    { key: "clip-batch", options: { profile: "shorts-1080" } },
  ];

  const jobId = createId();
  await prisma.job.create({
    data: {
      id: jobId,
      projectId,
      type: "pipeline",
      status: "running",
      progress: 0,
      payloadJson: JSON.stringify({
        presetId: "long-highlights",
        steps,
        selectedHighlights,
      }),
      startedAt: new Date(),
      steps: {
        create: steps.map((s, i) => ({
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
  const required = [
    path.join(outDir, "clip-1.mp4"),
    path.join(outDir, "clip-2.mp4"),
  ];
  const missing: string[] = [];
  for (const f of required) {
    try {
      await access(f);
    } catch {
      missing.push(path.basename(f));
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
    ttfpsSec,
    missing,
    steps: job?.steps.map((s) => ({
      key: s.key,
      status: s.status,
      log: s.log?.slice(0, 120),
    })),
  };
  console.log(JSON.stringify(summary, null, 2));
  if (job?.status !== "completed" || missing.length) {
    smokeFail("smoke:long-clips", {
      status: job?.status,
      error: job?.error,
      missing,
    });
  }
  smokePass("smoke:long-clips (job completed, clip-1/clip-2 present)");
}

main().catch((err) => {
  smokeFail("smoke:long-clips crashed", err);
});
