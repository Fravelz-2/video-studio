/**
 * Smoke Long → Highlights / Podcast → Clips (Automate C).
 * Exercises the review gate: highlight-detect → awaiting_review → resume → clip-batch.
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

async function ensureFixture(): Promise<string> {
  const fixture = path.join(REPO_ROOT, "storage/fixtures/sample.mp4");
  try {
    await access(fixture);
    return fixture;
  } catch {
    /* generate */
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
        "sine=frequency=440:duration=5",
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

  const steps = [
    { key: "probe" },
    {
      key: "highlight-detect",
      options: { maxHighlights: 3, windowSec: 5, awaitReview: true },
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
  const paused = await prisma.job.findUnique({ where: { id: jobId } });
  if (paused?.status !== "awaiting_review") {
    console.log(
      JSON.stringify(
        {
          status: paused?.status,
          error: paused?.error,
          phase: "awaiting_review",
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  let highlights: Array<{
    start: number;
    end: number;
    score: number;
    reason: string;
  }> = [];
  if (paused.resultJson) {
    try {
      const result = JSON.parse(paused.resultJson) as {
        highlights?: typeof highlights;
      };
      highlights = result.highlights ?? [];
    } catch {
      /* ignore */
    }
  }
  if (!highlights.length) {
    highlights = [
      { start: 0.4, end: 2.4, score: 0.9, reason: "smoke-a" },
      { start: 2.5, end: 4.6, score: 0.85, reason: "smoke-b" },
    ];
  }

  const selectedHighlights = highlights.slice(0, 2).map((h) => ({
    start: h.start,
    end: Math.max(h.end, h.start + 0.5),
    score: h.score,
    reason: h.reason,
  }));

  const payload = JSON.parse(paused.payloadJson) as Record<string, unknown>;
  payload.selectedHighlights = selectedHighlights;
  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: "queued",
      error: null,
      finishedAt: null,
      payloadJson: JSON.stringify(payload),
    },
  });
  const clipStep = await prisma.jobStep.findFirst({
    where: { jobId, key: "clip-batch" },
  });
  if (clipStep) {
    await prisma.jobStep.update({
      where: { id: clipStep.id },
      data: { status: "queued", progress: 0, log: null },
    });
  }

  await runJob(jobId);
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { steps: true },
  });
  const outDir = path.join(REPO_ROOT, "storage/exports", jobId);
  const required = selectedHighlights.map((_, i) =>
    path.join(outDir, `clip-${i + 1}.mp4`),
  );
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
    reviewGate: "awaiting_review→resume",
    highlightCount: highlights.length,
    exported: selectedHighlights.length,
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
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
