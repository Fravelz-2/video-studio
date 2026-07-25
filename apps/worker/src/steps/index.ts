import { applySilenceCuts, createId } from "@video-studio/core";
import { prisma, relativeToStorage } from "@video-studio/db";
import {
  detectKeepRanges,
  exportMedia,
  extractThumbnail,
  fitVerticalCenter,
  mixBedMusic,
  noiseReduce,
  probeFile,
  wordsToCues,
  writeSrtFile,
} from "@video-studio/media";
import { spawn } from "node:child_process";
import { access, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StepHandler } from "./types";

const probe: StepHandler = async (ctx) => {
  await ctx.updateProgress(10);
  const probeData = await probeFile(ctx.workingPath);
  await prisma.asset.update({
    where: { id: ctx.assetId },
    data: { probeJson: JSON.stringify(probeData) },
  });
  await ctx.updateProgress(100);
  await ctx.log(`probed duration=${probeData.durationSec}`);
  return {
    project: {
      ...ctx.project,
      width: probeData.width ?? ctx.project.width,
      height: probeData.height ?? ctx.project.height,
      fps: probeData.fps ?? ctx.project.fps,
      assetIds: ctx.project.assetIds.includes(ctx.assetId)
        ? ctx.project.assetIds
        : [...ctx.project.assetIds, ctx.assetId],
    },
    result: probeData as unknown as Record<string, unknown>,
  };
};

const silenceCut: StepHandler = async (ctx) => {
  await ctx.updateProgress(5);
  const keep = await detectKeepRanges(ctx.workingPath, {
    thresholdDb: Number(ctx.options.thresholdDb ?? -35),
    minSilenceMs: Number(ctx.options.minSilenceMs ?? 400),
    padMs: Number(ctx.options.padMs ?? 120),
  });
  await ctx.updateProgress(40);
  const out = path.join(ctx.workDir, "silence-cut.mp4");
  const { renderSilenceCut } = await import("@video-studio/media");
  await renderSilenceCut(ctx.workingPath, out, keep);
  await ctx.updateProgress(90);
  const project = applySilenceCuts(ctx.project, ctx.assetId, keep);
  await ctx.log(`keep ranges=${keep.length}`);
  await ctx.updateProgress(100);
  return {
    project,
    workingPath: out,
    result: { keep },
  };
};

const exportStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(10);
  const profile =
    (ctx.options.profile as string) ||
    ctx.exportProfile ||
    "youtube-1080";
  const out = path.join(ctx.outDir, "output.mp4");
  const srtPath = path.join(ctx.outDir, "captions.srt");
  let subtitleFile: string | undefined;
  try {
    await access(srtPath);
    if (ctx.options.burn !== false) subtitleFile = srtPath;
  } catch {
    /* no srt */
  }
  // If already correct container from prior step and profile youtube, copy
  await exportMedia({
    input: ctx.workingPath,
    output: out,
    profile,
    subtitleFile,
  });
  await ctx.updateProgress(100);
  return {
    project: ctx.project,
    workingPath: out,
    artifacts: [
      {
        kind: "video",
        path: relativeToStorage(out),
        label: "output",
      },
    ],
  };
};

const transcribe: StepHandler = async (ctx) => {
  await ctx.updateProgress(5);
  const language = String(ctx.options.language ?? "es");
  const words = await runWhisper(ctx.workingPath, language, ctx.log);
  await ctx.updateProgress(70);
  const cues = wordsToCues(words);
  const srtPath = path.join(ctx.outDir, "captions.srt");
  await writeSrtFile(srtPath, cues);
  const fullText = words.map((w) => w.text).join(" ");
  const transcriptId = createId();
  await prisma.transcript.create({
    data: {
      id: transcriptId,
      projectId: ctx.project.id,
      language,
      wordsJson: JSON.stringify(words),
      fullText,
    },
  });
  await prisma.project.update({
    where: { id: ctx.project.id },
    data: { transcriptId },
  });
  await ctx.updateProgress(100);
  await ctx.log(`words=${words.length}`);
  return {
    project: { ...ctx.project, transcriptId },
    artifacts: [
      { kind: "srt", path: relativeToStorage(srtPath), label: "captions" },
    ],
    result: { wordCount: words.length },
  };
};

async function runWhisper(
  mediaPath: string,
  language: string,
  log: (s: string) => Promise<void>,
): Promise<Array<{ id: string; start: number; end: number; text: string }>> {
  const mode = process.env.WHISPER_MODE ?? "local";
  if (mode === "off") {
    await log("whisper off — empty transcript");
    return [];
  }

  // Prefer python faster-whisper sidecar; fall back to stub segments from duration
  const script = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    "../../python/transcribe.py",
  );
  try {
    await access(script);
    const raw = await new Promise<string>((resolve, reject) => {
      const child = spawn(
        "python3",
        [script, mediaPath, "--language", language],
        { env: process.env },
      );
      let out = "";
      let err = "";
      child.stdout.on("data", (d: Buffer) => {
        out += d.toString("utf8");
      });
      child.stderr.on("data", (d: Buffer) => {
        err += d.toString("utf8");
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(out);
        else reject(new Error(err || `whisper exit ${code}`));
      });
    });
    const parsed = JSON.parse(raw) as {
      words: Array<{ start: number; end: number; text: string }>;
    };
    return parsed.words.map((w) => ({
      id: createId(),
      start: w.start,
      end: w.end,
      text: w.text,
    }));
  } catch (err) {
    await log(
      `whisper sidecar unavailable (${err instanceof Error ? err.message : err}); using placeholder cues`,
    );
    const { probeFile } = await import("@video-studio/media");
    const p = await probeFile(mediaPath);
    const dur = p.durationSec ?? 10;
    return [
      {
        id: createId(),
        start: 0,
        end: Math.min(3, dur),
        text: "Transcripción pendiente — instala faster-whisper",
      },
    ];
  }
}

const burnCaptions: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const srtPath = path.join(ctx.outDir, "captions.srt");
  try {
    await access(srtPath);
  } catch {
    await ctx.log("no captions.srt — skip burn");
    await ctx.updateProgress(100);
    return { project: ctx.project };
  }
  const out = path.join(ctx.workDir, "burned.mp4");
  await exportMedia({
    input: ctx.workingPath,
    output: out,
    profile: (ctx.exportProfile as string) || "youtube-1080",
    subtitleFile: srtPath,
  });
  await ctx.updateProgress(100);
  return { project: ctx.project, workingPath: out };
};

const fitVertical: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const out = path.join(ctx.workDir, "vertical.mp4");
  await fitVerticalCenter(ctx.workingPath, out);
  await ctx.updateProgress(100);
  return {
    project: { ...ctx.project, width: 1080, height: 1920 },
    workingPath: out,
  };
};

const thumbnail: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const { thumbsDir } = await import("@video-studio/db");
  const dir = thumbsDir(ctx.jobId);
  const out = path.join(dir, "cover.jpg");
  await extractThumbnail(ctx.workingPath, out, 1);
  await ctx.updateProgress(100);
  return {
    project: ctx.project,
    artifacts: [
      { kind: "image", path: relativeToStorage(out), label: "thumbnail" },
    ],
  };
};

const noiseReduceStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const out = path.join(ctx.workDir, "denoised.mp4");
  await noiseReduce(ctx.workingPath, out);
  await ctx.updateProgress(100);
  return { project: ctx.project, workingPath: out };
};

const autoZoom: StepHandler = async (ctx) => {
  await ctx.updateProgress(50);
  const { createKeyframe } = await import("@video-studio/core");
  // Write generic animation tracks on first video clip (mild punch-in).
  const tracks = ctx.project.tracks.map((t) => {
    if (t.type !== "video") return t;
    return {
      ...t,
      clips: t.clips.map((c, idx) => {
        if (idx !== 0) return c;
        const scaleKfs = [
          createKeyframe(0, 1, "easeOutQuart"),
          createKeyframe(c.duration * 0.3, 1.08, "easeInOutQuart"),
          createKeyframe(c.duration * 0.7, 1.05, "easeInOut"),
          createKeyframe(c.duration, 1, "linear"),
        ];
        const animation = [
          ...(c.animation ?? []).filter(
            (tr) => tr.property !== "scaleX" && tr.property !== "scaleY",
          ),
          { property: "scaleX" as const, keyframes: scaleKfs },
          {
            property: "scaleY" as const,
            keyframes: scaleKfs.map((k) => ({
              ...k,
              id: `${k.id}y`,
            })),
          },
        ];
        return {
          ...c,
          animation,
          effects: c.effects.filter((e) => e.type !== "zoom"),
        };
      }),
    };
  });
  await ctx.updateProgress(100);
  await ctx.log("auto-zoom keyframes applied to project");
  return { project: { ...ctx.project, tracks } };
};

const bedMusic: StepHandler = async (ctx) => {
  if (ctx.options.enabled === false) {
    await ctx.log("bed-music disabled");
    await ctx.updateProgress(100);
    return { project: ctx.project };
  }
  const { musicDir } = await import("@video-studio/db");
  const dir = musicDir();
  let musicFile: string | null = null;
  try {
    const files = await readdir(dir);
    const hit = files.find((f) => /\.(mp3|wav|m4a|aac)$/i.test(f));
    if (hit) musicFile = path.join(dir, hit);
  } catch {
    /* no music dir */
  }
  if (!musicFile) {
    await ctx.log("no music in storage/music — skip");
    await ctx.updateProgress(100);
    return { project: ctx.project };
  }
  const out = path.join(ctx.workDir, "with-music.mp4");
  await mixBedMusic({
    input: ctx.workingPath,
    music: musicFile,
    output: out,
  });
  await ctx.updateProgress(100);
  return { project: ctx.project, workingPath: out };
};

const copywriting: StepHandler = async (ctx) => {
  await ctx.updateProgress(30);
  const tr = await prisma.transcript.findFirst({
    where: { projectId: ctx.project.id },
    orderBy: { createdAt: "desc" },
  });
  const text = tr?.fullText ?? ctx.project.name;
  const first = text.split(/[.!?]/)[0]?.trim() || ctx.project.name;
  const title = first.slice(0, 80);
  const description = text.slice(0, 500);
  const hashtags = ["#shorts", "#video", "#edicion", "#ia"];
  const jsonPath = path.join(ctx.outDir, "copy.json");
  const payload = { title, description, hashtags };
  await writeFile(jsonPath, JSON.stringify(payload, null, 2), "utf8");
  await ctx.updateProgress(100);
  return {
    project: ctx.project,
    artifacts: [
      { kind: "json", path: relativeToStorage(jsonPath), label: "copy" },
    ],
    result: payload,
  };
};

const highlightDetect: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const tr = await prisma.transcript.findFirst({
    where: { projectId: ctx.project.id },
    orderBy: { createdAt: "desc" },
  });
  const words = tr
    ? (JSON.parse(tr.wordsJson) as Array<{
        start: number;
        end: number;
        text: string;
      }>)
    : [];
  const max = Number(ctx.options.maxHighlights ?? 5);
  const windowSec = 45;
  const highlights: Array<{
    start: number;
    end: number;
    score: number;
    reason: string;
  }> = [];
  if (words.length) {
    const duration = words[words.length - 1].end;
    for (let t = 0; t < duration && highlights.length < max; t += windowSec) {
      const slice = words.filter((w) => w.start >= t && w.start < t + windowSec);
      const score = Math.min(1, slice.length / 40);
      if (score > 0.2) {
        highlights.push({
          start: t,
          end: Math.min(duration, t + windowSec),
          score,
          reason: slice
            .slice(0, 8)
            .map((w) => w.text)
            .join(" "),
        });
      }
    }
  }
  const markers = highlights.map((h) => ({
    id: createId(),
    time: h.start,
    label: h.reason.slice(0, 40) || "Highlight",
    color: "#3d9cfd",
    kind: "highlight" as const,
  }));
  await ctx.updateProgress(100);
  return {
    project: {
      ...ctx.project,
      markers: [...ctx.project.markers, ...markers],
    },
    result: { highlights },
  };
};

export const stepHandlers: Partial<Record<string, StepHandler>> = {
  probe,
  "silence-cut": silenceCut,
  export: exportStep,
  transcribe,
  "burn-captions": burnCaptions,
  "fit-vertical": fitVertical,
  thumbnail,
  "noise-reduce": noiseReduceStep,
  "auto-zoom": autoZoom,
  "bed-music": bedMusic,
  copywriting,
  "highlight-detect": highlightDetect,
};
