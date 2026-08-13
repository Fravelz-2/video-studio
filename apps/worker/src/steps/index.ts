import {
  applySilenceCuts,
  buildCopyFromTranscript,
  createId,
  createKeyframe,
  scoreHighlightWindows,
  sliceWordsToWindow,
  type ScriptScene,
} from "@video-studio/core";
import { absoluteFromStorage, prisma, relativeToStorage, timelinePreviewRelPaths } from "@video-studio/db";
import {
  buildAutoZoomScaleKeyframes,
  detectKeepRanges,
  drawtextFilterFromFile,
  estimateFaceCenterX,
  exportMedia,
  exportWithScaleKeyframes,
  extractThumbnail,
  fitVerticalSmart,
  mixBedMusic,
  noiseReduce,
  pickSpeechDensityPeaks,
  probeFile,
  trimSegment,
  wordsToCues,
  writeDrawtextFile,
  writeSrtFile,
  generateTimelinePoster,
  generateTimelineWaveform,
  getFfmpegPath,
  getPythonBin,
  runCommand,
} from "@video-studio/media";
import { spawn } from "node:child_process";
import { access, copyFile, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { StepHandler } from "./types";

type Word = { id?: string; start: number; end: number; text: string };

function parseTranscriptWords(wordsJson: string | null | undefined): Word[] {
  if (!wordsJson) return [];
  try {
    const parsed = JSON.parse(wordsJson) as unknown;
    return Array.isArray(parsed) ? (parsed as Word[]) : [];
  } catch {
    return [];
  }
}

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
    if (ctx.options.burn !== false) {
      const { readFile } = await import("node:fs/promises");
      const body = (await readFile(srtPath, "utf8")).trim();
      if (body) subtitleFile = srtPath;
    }
  } catch {
    /* no srt */
  }

  const videoTrack = ctx.project.tracks.find((t) => t.type === "video");
  const clip = videoTrack?.clips[0];
  const scaleTrack = clip?.animation?.find((tr) => tr.property === "scaleX");
  const faceX =
    typeof (ctx.project as { _faceX?: number })._faceX === "number"
      ? (ctx.project as { _faceX?: number })._faceX
      : 0.5;
  const hasScaleKf =
    scaleTrack &&
    scaleTrack.keyframes.length >= 2 &&
    scaleTrack.keyframes.some((k) => Math.abs(k.value - 1) > 0.02);

  if (hasScaleKf && scaleTrack) {
    await ctx.log(
      `export with scale keyframes n=${scaleTrack.keyframes.length}`,
    );
    await exportWithScaleKeyframes({
      input: ctx.workingPath,
      output: out,
      scaleKeyframes: scaleTrack.keyframes,
      faceX,
      profile,
      subtitleFile,
    });
  } else {
    await exportMedia({
      input: ctx.workingPath,
      output: out,
      profile,
      subtitleFile,
    });
  }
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
      ownerId: ctx.ownerId,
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

  const script = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../python/transcribe.py",
  );
  try {
    await access(script);
    const py = getPythonBin();
    const langArgs =
      language === "auto" || language === "detect"
        ? []
        : ["--language", language];
    const raw = await new Promise<string>((resolve, reject) => {
      const child = spawn(py, [script, mediaPath, ...langArgs], {
        env: process.env,
      });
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
    if (!parsed.words?.length) {
      throw new Error(
        "Whisper returned no words — check audio or install faster-whisper",
      );
    }
    return parsed.words.map((w) => ({
      id: createId(),
      start: w.start,
      end: w.end,
      text: w.text,
    }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `ASR failed (${msg}). Install: pip install -r apps/worker/python/requirements.txt then retry. Set WHISPER_MODE=off only for empty-transcript tests.`,
    );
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
  const { readFile } = await import("node:fs/promises");
  const body = (await readFile(srtPath, "utf8")).trim();
  if (!body) {
    await ctx.log("captions.srt empty — skip burn");
    await ctx.updateProgress(100);
    return { project: ctx.project };
  }
  const out = path.join(ctx.workDir, "burned.mp4");
  // Prefer step/export/job profile; after fit-vertical the frame is already 9:16 —
  // defaulting to youtube-1080 would destroy the Short crop when ASR produced SRT.
  const profile =
    (ctx.options.profile as string) ||
    ctx.exportProfile ||
    (ctx.project.width <= ctx.project.height ? "shorts-1080" : "youtube-1080");
  await exportMedia({
    input: ctx.workingPath,
    output: out,
    profile,
    subtitleFile: srtPath,
  });
  await ctx.updateProgress(100);
  return { project: ctx.project, workingPath: out };
};

const fitVertical: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const out = path.join(ctx.workDir, "vertical.mp4");
  const estimate = await estimateFaceCenterX(ctx.workingPath);
  const mode = await fitVerticalSmart(ctx.workingPath, out, estimate);
  await ctx.log(
    `fit-vertical mode=${mode} faceX=${estimate.faceX.toFixed(2)} detected=${estimate.detected}`,
  );
  await ctx.updateProgress(100);
  return {
    project: {
      ...ctx.project,
      width: 1080,
      height: 1920,
      // Shared with auto-zoom / export (stripped on next client save is fine).
      _faceX: estimate.faceX,
      _faceDetected: estimate.detected,
    } as typeof ctx.project & { _faceX: number; _faceDetected: boolean },
    workingPath: out,
    result: { mode, faceX: estimate.faceX, detected: estimate.detected },
  };
};

const thumbnail: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const { thumbsDir } = await import("@video-studio/db");
  const dir = thumbsDir(ctx.jobId);
  const out = path.join(dir, "cover.jpg");
  const peaks = (ctx.project as { _zoomPeaks?: number[] })._zoomPeaks;
  let atSec = peaks?.[0];
  if (!(typeof atSec === "number" && Number.isFinite(atSec) && atSec > 0)) {
    try {
      const probe = await probeFile(ctx.workingPath);
      const dur = probe.durationSec ?? 3;
      atSec = Math.max(0.4, Math.min(dur * 0.35, Math.max(0.5, dur - 0.3)));
    } catch {
      atSec = 1;
    }
  }
  await extractThumbnail(ctx.workingPath, out, atSec);
  await ctx.log(`thumbnail atSec=${atSec.toFixed(2)}`);
  await ctx.updateProgress(100);
  return {
    project: ctx.project,
    artifacts: [
      { kind: "image", path: relativeToStorage(out), label: "thumbnail" },
    ],
  };
};

const timelinePreview: StepHandler = async (ctx) => {
  await ctx.updateProgress(10);
  const asset = await prisma.asset.findUnique({ where: { id: ctx.assetId } });
  if (!asset) throw new Error("asset not found for timeline-preview");

  const rel = timelinePreviewRelPaths(ctx.assetId);
  const waveformAbs = absoluteFromStorage(rel.waveform);
  const filmstripAbs = absoluteFromStorage(rel.filmstrip);
  const kind = asset.kind;
  let probeDuration: number | null = null;
  try {
    const probe = JSON.parse(asset.probeJson || "{}") as {
      durationSec?: number | null;
    };
    probeDuration = probe.durationSec ?? null;
  } catch {
    /* ignore */
  }

  const artifacts: Array<{
    kind: "image" | "json";
    path: string;
    label: string;
  }> = [];

  if (kind === "audio") {
    await ctx.updateProgress(40);
    await generateTimelineWaveform(ctx.sourcePath, waveformAbs);
    artifacts.push({
      kind: "image",
      path: relativeToStorage(waveformAbs),
      label: "timeline-waveform",
    });
  } else if (kind === "video") {
    await ctx.updateProgress(30);
    await generateTimelinePoster(ctx.sourcePath, filmstripAbs, {
      atSec:
        probeDuration != null &&
        Number.isFinite(probeDuration) &&
        probeDuration > 0
          ? Math.min(1, Math.max(0, probeDuration * 0.1))
          : 1,
    });
    artifacts.push({
      kind: "image",
      path: relativeToStorage(filmstripAbs),
      label: "timeline-filmstrip",
    });
    // Waveform for audio tracks that share this video asset.
    try {
      await ctx.updateProgress(70);
      await generateTimelineWaveform(ctx.sourcePath, waveformAbs);
      artifacts.push({
        kind: "image",
        path: relativeToStorage(waveformAbs),
        label: "timeline-waveform",
      });
    } catch {
      await ctx.log("timeline waveform skipped (no audio or ffmpeg error)");
    }
  } else if (kind === "image") {
    await ctx.updateProgress(40);
    await generateTimelinePoster(ctx.sourcePath, filmstripAbs, {
      isImage: true,
    });
    artifacts.push({
      kind: "image",
      path: relativeToStorage(filmstripAbs),
      label: "timeline-filmstrip",
    });
  } else {
    await ctx.log(`timeline-preview skipped for kind=${kind}`);
  }

  await ctx.updateProgress(100);
  return { project: ctx.project, artifacts };
};

const noiseReduceStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const out = path.join(ctx.workDir, "denoised.mp4");
  await noiseReduce(ctx.workingPath, out);
  await ctx.updateProgress(100);
  return { project: ctx.project, workingPath: out };
};

const autoZoom: StepHandler = async (ctx) => {
  await ctx.updateProgress(30);
  const tr = await prisma.transcript.findFirst({
    where: { projectId: ctx.project.id, ownerId: ctx.ownerId },
    orderBy: { createdAt: "desc" },
  });
  const words = parseTranscriptWords(tr?.wordsJson);

  let peaks = pickSpeechDensityPeaks(words, {
    windowSec: 2.5,
    minWords: 6,
    maxPeaks: 4,
  });
  if (!peaks.length) {
    // Fallback: mid-clip punch so export still shows a mild zoom
    peaks = [1.5];
  }

  let faceX =
    typeof (ctx.project as { _faceX?: number })._faceX === "number"
      ? ((ctx.project as { _faceX?: number })._faceX as number)
      : NaN;
  if (!Number.isFinite(faceX)) {
    const estimate = await estimateFaceCenterX(ctx.workingPath);
    faceX = estimate.faceX;
    await ctx.log(
      `auto-zoom face detect faceX=${faceX.toFixed(2)} detected=${estimate.detected}`,
    );
  }
  // Bias position X toward face when zooming (normalized -0.5..0.5 → transform.x)
  const panX = (faceX - 0.5) * 0.35;

  const tracks = ctx.project.tracks.map((t) => {
    if (t.type !== "video") return t;
    return {
      ...t,
      clips: t.clips.map((c, idx) => {
        if (idx !== 0) return c;
        const scaleKfs = buildAutoZoomScaleKeyframes(peaks, c.duration, 1.12);
        const xKfs = scaleKfs.map((k) =>
          createKeyframe(
            k.t,
            Math.abs(k.value - 1) > 0.02 ? panX : 0,
            k.easingOut,
          ),
        );
        const animation = [
          ...(c.animation ?? []).filter(
            (tr) =>
              tr.property !== "scaleX" &&
              tr.property !== "scaleY" &&
              tr.property !== "x",
          ),
          { property: "scaleX" as const, keyframes: scaleKfs },
          {
            property: "scaleY" as const,
            keyframes: scaleKfs.map((k) => ({
              ...k,
              id: `${k.id}y`,
            })),
          },
          { property: "x" as const, keyframes: xKfs },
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
  await ctx.log(
    `auto-zoom peaks=${peaks.length} faceX=${faceX.toFixed(2)} panX=${panX.toFixed(3)}`,
  );
  return {
    project: {
      ...ctx.project,
      tracks,
      _faceX: faceX,
      _zoomPeaks: peaks,
    } as typeof ctx.project & { _faceX: number; _zoomPeaks: number[] },
  };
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
    await ctx.log(
      "no music in storage/music — skip (add .mp3/.wav/.m4a/.aac and re-enable)",
    );
    await ctx.updateProgress(100);
    return { project: ctx.project };
  }
  const out = path.join(ctx.workDir, "with-music.mp4");
  try {
    await mixBedMusic({
      input: ctx.workingPath,
      music: musicFile,
      output: out,
      musicVolume: 0.14,
      duck: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/requires an audio stream/i.test(msg)) {
      await ctx.log("bed-music skipped — program has no audio stream");
      await ctx.updateProgress(100);
      return { project: ctx.project };
    }
    throw err;
  }
  await ctx.log(`bed-music mixed with ducking from ${path.basename(musicFile)}`);
  await ctx.updateProgress(100);
  return { project: ctx.project, workingPath: out };
};

const copywriting: StepHandler = async (ctx) => {
  await ctx.updateProgress(30);
  const tr = await prisma.transcript.findFirst({
    where: { projectId: ctx.project.id, ownerId: ctx.ownerId },
    orderBy: { createdAt: "desc" },
  });
  const text = tr?.fullText ?? ctx.project.name;
  const payload = buildCopyFromTranscript(
    text,
    ctx.project.name,
    String(ctx.options.platform ?? "youtube_shorts"),
  );
  const jsonPath = path.join(ctx.outDir, "copy.json");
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
    where: { projectId: ctx.project.id, ownerId: ctx.ownerId },
    orderBy: { createdAt: "desc" },
  });
  const words = parseTranscriptWords(tr?.wordsJson);
  if (!words.length) {
    throw new Error(
      "No transcript words — run transcribe with Whisper first (or seed words for tests)",
    );
  }
  const max = Number(ctx.options.maxHighlights ?? 5);
  const windowSec = Number(ctx.options.windowSec ?? 35);
  const highlights = scoreHighlightWindows(words, {
    maxHighlights: max,
    windowSec: Number.isFinite(windowSec) ? windowSec : 35,
  });
  if (!highlights.length) {
    throw new Error(
      "No highlight windows scored — need denser speech or a longer transcript",
    );
  }
  const markers = highlights.map((h) => ({
    id: createId(),
    time: h.start,
    label: h.reason.slice(0, 40) || "Highlight",
    color: "#3d9cfd",
    kind: "highlight" as const,
  }));
  await ctx.updateProgress(100);
  await ctx.log(`highlights=${highlights.length}`);
  return {
    project: {
      ...ctx.project,
      markers: [...ctx.project.markers, ...markers],
    },
    result: {
      highlights,
      awaitReview: ctx.options.awaitReview !== false,
    },
  };
};

const clipBatch: StepHandler = async (ctx) => {
  await ctx.updateProgress(5);
  const selected = (ctx.options.selectedHighlights as
    | Array<{ start: number; end: number; score?: number; reason?: string }>
    | undefined) ?? [];
  if (!selected.length) {
    throw new Error("clip-batch requires selectedHighlights (resume after review)");
  }

  const clipsRoot = path.join(ctx.outDir, "clips");
  await mkdir(clipsRoot, { recursive: true });
  const profile = String(ctx.options.profile ?? "shorts-1080");
  const artifacts: Array<{
    kind: "video" | "audio" | "srt" | "image" | "json";
    path: string;
    label: string;
  }> = [];

  const tr = await prisma.transcript.findFirst({
    where: { projectId: ctx.project.id, ownerId: ctx.ownerId },
    orderBy: { createdAt: "desc" },
  });
  const words = parseTranscriptWords(tr?.wordsJson);

  for (let i = 0; i < selected.length; i++) {
    const h = selected[i];
    const dir = path.join(clipsRoot, String(i + 1));
    await mkdir(dir, { recursive: true });
    const trimmed = path.join(dir, "trim.mp4");
    await trimSegment(ctx.workingPath, trimmed, h.start, h.end);

    const vertical = path.join(dir, "vertical.mp4");
    const estimate = await estimateFaceCenterX(trimmed);
    await fitVerticalSmart(trimmed, vertical, estimate);
    await ctx.log(
      `clip-batch ${i + 1} faceX=${estimate.faceX.toFixed(2)} detected=${estimate.detected}`,
    );

    // Overlap-based slice so words straddling highlight edges are kept.
    const sliceWords = sliceWordsToWindow(words, h.start, h.end);
    const srtPath = path.join(dir, "captions.srt");
    const cues = wordsToCues(sliceWords);
    await writeSrtFile(srtPath, cues);

    const out = path.join(dir, "output.mp4");
    await exportMedia({
      input: vertical,
      output: out,
      profile,
      // Skip burn when SRT is empty — avoids fragile FFmpeg subtitle filter.
      subtitleFile: cues.length ? srtPath : undefined,
    });

    const thumb = path.join(dir, "cover.jpg");
    await extractThumbnail(out, thumb, 0.5);

    const copy = buildCopyFromTranscript(
      sliceWords.map((w) => w.text).join(" ") || h.reason || "Clip",
      `${ctx.project.name} · clip ${i + 1}`,
    );
    const copyPath = path.join(dir, "copy.json");
    await writeFile(copyPath, JSON.stringify(copy, null, 2), "utf8");

    // Flat aliases for authenticated download API (basename-only).
    const n = i + 1;
    const flatMp4 = path.join(ctx.outDir, `clip-${n}.mp4`);
    const flatSrt = path.join(ctx.outDir, `clip-${n}.srt`);
    const flatJpg = path.join(ctx.outDir, `clip-${n}.jpg`);
    const flatJson = path.join(ctx.outDir, `clip-${n}.json`);
    await copyFile(out, flatMp4);
    await copyFile(srtPath, flatSrt);
    await copyFile(thumb, flatJpg);
    await copyFile(copyPath, flatJson);

    artifacts.push(
      { kind: "video", path: relativeToStorage(flatMp4), label: `clip-${n}` },
      { kind: "srt", path: relativeToStorage(flatSrt), label: `clip-${n}-srt` },
      { kind: "image", path: relativeToStorage(flatJpg), label: `clip-${n}-thumb` },
      { kind: "json", path: relativeToStorage(flatJson), label: `clip-${n}-copy` },
    );
    await ctx.updateProgress(Math.round(((i + 1) / selected.length) * 100));
  }

  // Best-effort zip via system zip
  const zipPath = path.join(ctx.outDir, "clips.zip");
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("zip", ["-r", zipPath, "clips"], { cwd: ctx.outDir });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`zip exit ${code}`)),
      );
    });
    artifacts.push({
      kind: "json",
      path: relativeToStorage(zipPath),
      label: "clips-zip",
    });
  } catch {
    await ctx.log("zip unavailable — clips folder only");
  }

  return {
    project: ctx.project,
    artifacts,
    result: { clipCount: selected.length },
  };
};

/** Feature B: script from prompt */
const scriptStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const prompt = String(ctx.options.prompt ?? ctx.project.name ?? "").trim();
  if (!prompt) throw new Error("script step requires a prompt");

  const sentences = prompt
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks =
    sentences.length >= 2
      ? sentences.slice(0, 6)
      : prompt.match(/.{1,120}(\s|$)/g)?.map((s) => s.trim()).filter(Boolean).slice(0, 5) ?? [
          prompt,
        ];

  const scenes: ScriptScene[] = chunks.map((narration, i) => ({
    id: createId(),
    narration,
    visualHint: narration.slice(0, 48) || `scene-${i + 1}`,
    durationSec: Math.min(8, Math.max(3, narration.split(/\s+/).length * 0.45)),
  }));

  const jsonPath = path.join(ctx.outDir, "script.json");
  await writeFile(jsonPath, JSON.stringify({ prompt, scenes }, null, 2), "utf8");
  await ctx.updateProgress(100);
  return {
    project: ctx.project,
    artifacts: [
      { kind: "json", path: relativeToStorage(jsonPath), label: "script" },
    ],
    result: { scenes, prompt },
  };
};

const ttsStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(10);
  const scriptPath = path.join(ctx.outDir, "script.json");
  const raw = JSON.parse(await (await import("node:fs/promises")).readFile(scriptPath, "utf8")) as {
    scenes: ScriptScene[];
  };
  const voiceDir = path.join(ctx.workDir, "voice");
  await mkdir(voiceDir, { recursive: true });
  const parts: string[] = [];
  let t = 0;
  const cues: Array<{ start: number; end: number; text: string }> = [];

  for (let i = 0; i < raw.scenes.length; i++) {
    const scene = raw.scenes[i];
    const wav = path.join(voiceDir, `line-${i}.wav`);
    // Prefer espeak-ng; fall back to ffmpeg sine bed of matching duration
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn("espeak-ng", [
          "-w",
          wav,
          "-s",
          "155",
          scene.narration,
        ]);
        child.on("error", reject);
        child.on("close", (code) =>
          code === 0 ? resolve() : reject(new Error(`espeak ${code}`)),
        );
      });
    } catch {
      await runCommand(getFfmpegPath(), [
        "-y",
        "-f",
        "lavfi",
        "-i",
        `sine=frequency=440:duration=${scene.durationSec}`,
        wav,
      ]);
      await ctx.log(`tts fallback sine for scene ${i + 1}`);
    }
    parts.push(wav);
    cues.push({
      start: t,
      end: t + scene.durationSec,
      text: scene.narration,
    });
    t += scene.durationSec;
  }

  const listFile = path.join(voiceDir, "list.txt");
  await writeFile(
    listFile,
    parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"),
    "utf8",
  );
  const vo = path.join(ctx.workDir, "voiceover.wav");
  await runCommand(getFfmpegPath(), [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-c",
    "copy",
    vo,
  ]);

  const srtPath = path.join(ctx.outDir, "captions.srt");
  await writeSrtFile(srtPath, cues);
  const fullText = cues.map((c) => c.text).join(" ");
  const transcriptId = createId();
  await prisma.transcript.create({
    data: {
      id: transcriptId,
      ownerId: ctx.ownerId,
      projectId: ctx.project.id,
      language: "es",
      wordsJson: JSON.stringify(
        cues.flatMap((c) =>
          c.text.split(/\s+/).map((text, i, arr) => {
            const dur = (c.end - c.start) / arr.length;
            return {
              id: createId(),
              start: c.start + i * dur,
              end: c.start + (i + 1) * dur,
              text,
            };
          }),
        ),
      ),
      fullText,
    },
  });

  await ctx.updateProgress(100);
  return {
    project: { ...ctx.project, transcriptId },
    workingPath: vo,
    artifacts: [
      { kind: "audio", path: relativeToStorage(vo), label: "voiceover" },
      { kind: "srt", path: relativeToStorage(srtPath), label: "captions" },
    ],
    result: { durationSec: t },
  };
};

const visualsStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(10);
  const scriptPath = path.join(ctx.outDir, "script.json");
  const raw = JSON.parse(await (await import("node:fs/promises")).readFile(scriptPath, "utf8")) as {
    scenes: ScriptScene[];
  };
  const visDir = path.join(ctx.workDir, "visuals");
  await mkdir(visDir, { recursive: true });
  const clips: string[] = [];
  const colors = ["2a1a3a", "1a2a3a", "1a3a2a", "3a2a1a", "1a1a3a"];

  for (let i = 0; i < raw.scenes.length; i++) {
    const scene = raw.scenes[i];
    const mp4 = path.join(visDir, `scene-${i}.mp4`);
    const color = colors[i % colors.length];
    const textFile = await writeDrawtextFile(
      visDir,
      scene.visualHint.slice(0, 40),
      `drawtext-${i}.txt`,
    );
    await runCommand(getFfmpegPath(), [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=0x${color}:s=1080x1920:d=${scene.durationSec}`,
      "-vf",
      drawtextFilterFromFile(textFile),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      mp4,
    ]);
    clips.push(mp4);
    await ctx.updateProgress(Math.round(((i + 1) / raw.scenes.length) * 90));
  }

  const listFile = path.join(visDir, "list.txt");
  await writeFile(
    listFile,
    clips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"),
    "utf8",
  );
  const visuals = path.join(ctx.workDir, "visuals.mp4");
  await runCommand(getFfmpegPath(), [
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-c",
    "copy",
    visuals,
  ]);
  await ctx.updateProgress(100);
  return {
    project: { ...ctx.project, width: 1080, height: 1920 },
    workingPath: visuals,
    result: { sceneCount: clips.length },
  };
};

const assembleStep: StepHandler = async (ctx) => {
  await ctx.updateProgress(20);
  const vo = path.join(ctx.workDir, "voiceover.wav");
  const visuals = path.join(ctx.workDir, "visuals.mp4");
  const out = path.join(ctx.workDir, "assembled.mp4");
  try {
    await access(vo);
    await runCommand(getFfmpegPath(), [
      "-y",
      "-i",
      visuals,
      "-i",
      vo,
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-shortest",
      out,
    ]);
  } catch {
    await runCommand(getFfmpegPath(), ["-y", "-i", visuals, "-c", "copy", out]);
  }

  const scriptPath = path.join(ctx.outDir, "script.json");
  let scenes: ScriptScene[] = [];
  try {
    const raw = JSON.parse(
      await (await import("node:fs/promises")).readFile(scriptPath, "utf8"),
    ) as { scenes: ScriptScene[] };
    scenes = raw.scenes;
  } catch {
    /* ignore */
  }

  let t = 0;
  const videoClips = scenes.map((s) => {
    const clip = {
      id: createId(),
      assetId: ctx.assetId,
      start: t,
      duration: s.durationSec,
      in: 0,
      out: s.durationSec,
      transform: {
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
      },
      effects: [],
      label: s.visualHint.slice(0, 40),
    };
    t += s.durationSec;
    return clip;
  });

  const project = {
    ...ctx.project,
    width: 1080,
    height: 1920,
    tracks: [
      {
        id: "v1",
        type: "video" as const,
        name: "Video",
        clips: videoClips,
        muted: false,
        locked: false,
        hidden: false,
      },
      {
        id: "a1",
        type: "audio" as const,
        name: "VO",
        clips: [
          {
            id: createId(),
            assetId: ctx.assetId,
            start: 0,
            duration: t || 1,
            in: 0,
            out: t || 1,
            transform: {
              x: 0,
              y: 0,
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
            },
            effects: [],
            label: "Voiceover",
          },
        ],
        muted: false,
        locked: false,
        hidden: false,
      },
    ],
  };

  await ctx.updateProgress(100);
  return { project, workingPath: out, result: { durationSec: t } };
};

export const stepHandlers: Partial<Record<string, StepHandler>> = {
  probe,
  "silence-cut": silenceCut,
  export: exportStep,
  transcribe,
  "burn-captions": burnCaptions,
  "fit-vertical": fitVertical,
  thumbnail,
  "timeline-preview": timelinePreview,
  "noise-reduce": noiseReduceStep,
  "auto-zoom": autoZoom,
  "bed-music": bedMusic,
  copywriting,
  "highlight-detect": highlightDetect,
  "clip-batch": clipBatch,
  script: scriptStep,
  tts: ttsStep,
  visuals: visualsStep,
  assemble: assembleStep,
};
