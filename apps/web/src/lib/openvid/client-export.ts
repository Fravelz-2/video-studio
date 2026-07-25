import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
} from "mediabunny";
import type {
  AssetKind,
  Clip,
  Project,
  StudioExtras,
} from "@video-studio/core";
import {
  compositionDuration,
  flattenVideoSegments,
  resolveClipVisualAt,
  resolvePlaybackAt,
} from "@video-studio/core";
import {
  downloadBlob,
  drawStudioFrame,
  loadImage,
  preloadStudioImages,
  waitForVideoFrame,
  type DrawMediaLayer,
} from "@/lib/openvid/draw-frame";
import { Mockup3DBaker } from "@/lib/openvid/mockup3d-baker";

export type ExportQualityId = "1080p" | "720p" | "480p";

export const EXPORT_QUALITIES: Array<{
  id: ExportQualityId;
  w: number;
  h: number;
  label: string;
  bitrate: number;
  fps: number;
}> = [
  { id: "1080p", w: 1920, h: 1080, label: "1080p", bitrate: 8_000_000, fps: 30 },
  { id: "720p", w: 1280, h: 720, label: "720p", bitrate: 4_000_000, fps: 30 },
  { id: "480p", w: 854, h: 480, label: "480p", bitrate: 2_000_000, fps: 24 },
];

export type ExportAssetInfo = {
  id: string;
  kind: AssetKind;
};

export type ClientExportOptions = {
  project: Project;
  resolveMediaUrl: (assetId: string) => string;
  studio: StudioExtras;
  quality: ExportQualityId;
  assets: ExportAssetInfo[];
  durationSec?: number;
  onProgress?: (pct: number, message: string) => void;
  signal?: AbortSignal;
};

let ffmpegSingleton: FFmpeg | null = null;

async function getFFmpeg(onProgress?: (pct: number) => void): Promise<FFmpeg> {
  if (ffmpegSingleton) return ffmpegSingleton;
  const ffmpeg = new FFmpeg();
  ffmpeg.on("progress", ({ progress }) => {
    onProgress?.(Math.round(progress * 100));
  });
  const base = "/openvid/ffmpeg";
  await ffmpeg.load({
    coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
  });
  ffmpegSingleton = ffmpeg;
  return ffmpeg;
}

function even(n: number) {
  return Math.round(n / 2) * 2;
}

type AudioClipJob = {
  assetId: string;
  clip: Clip;
  timelineT: number;
};

function collectAudioJobs(
  project: Project,
  assets: ExportAssetInfo[],
  muteOriginalAudio: boolean,
): AudioClipJob[] {
  const kindOf = new Map(assets.map((a) => [a.id, a.kind]));
  const jobs: AudioClipJob[] = [];
  for (const track of project.tracks) {
    if (track.hidden || track.muted) continue;
    for (const clip of track.clips) {
      const kind = kindOf.get(clip.assetId);
      if (track.type === "audio") {
        if (kind === "audio" || kind === "video") {
          jobs.push({ assetId: clip.assetId, clip, timelineT: clip.start });
        }
        continue;
      }
      if (track.type !== "video" && track.type !== "overlay") continue;
      if (muteOriginalAudio) continue;
      if (kind !== "video") continue;
      jobs.push({ assetId: clip.assetId, clip, timelineT: clip.start });
    }
  }
  return jobs;
}

/** Mix timeline-aligned audio (trims + delays + gain) onto a silent video blob. */
async function muxTimelineAudio(opts: {
  videoBlob: Blob;
  project: Project;
  assets: ExportAssetInfo[];
  resolveMediaUrl: (assetId: string) => string;
  muteOriginal: boolean;
  masterVolume: number;
  durationSec: number;
  onProgress?: (pct: number, message: string) => void;
}): Promise<Blob> {
  const jobs = collectAudioJobs(
    opts.project,
    opts.assets,
    opts.muteOriginal,
  );
  if (jobs.length === 0) return opts.videoBlob;

  opts.onProgress?.(92, "Mezclando audio…");
  const ffmpeg = await getFFmpeg((p) =>
    opts.onProgress?.(92 + Math.round(p * 0.06), "Mezclando audio…"),
  );

  const silent = new Uint8Array(await opts.videoBlob.arrayBuffer());
  await ffmpeg.writeFile("silent.mp4", silent);

  const uniqueAssets = [...new Set(jobs.map((j) => j.assetId))];
  const assetIndex = new Map<string, number>();
  for (let i = 0; i < uniqueAssets.length; i++) {
    const id = uniqueAssets[i]!;
    assetIndex.set(id, i + 1); // input 0 is silent video
    const src = await fetchFile(opts.resolveMediaUrl(id));
    await ffmpeg.writeFile(`src${i}.bin`, src);
  }

  const master = Math.max(0, Math.min(2, opts.masterVolume));
  const filterParts: string[] = [];
  const mixLabels: string[] = [];

  for (let ji = 0; ji < jobs.length; ji++) {
    const job = jobs[ji]!;
    const inputIdx = assetIndex.get(job.assetId)!;
    const visual = resolveClipVisualAt(job.clip, job.timelineT);
    const vol = Math.max(0, visual.gain * master);
    const trimStart = Math.max(0, job.clip.in);
    const trimEnd = Math.max(trimStart + 0.05, job.clip.out);
    const delayMs = Math.max(0, Math.round(job.clip.start * 1000));
    const label = jobs.length === 1 ? "aout" : `a${ji}`;
    filterParts.push(
      `[${inputIdx}:a]atrim=${trimStart}:${trimEnd},asetpts=PTS-STARTPTS,adelay=${delayMs}|${delayMs},volume=${vol.toFixed(4)}[${label}]`,
    );
    if (jobs.length > 1) mixLabels.push(`[${label}]`);
  }

  const filterComplex =
    jobs.length === 1
      ? filterParts[0]!
      : filterParts.join(";") +
        ";" +
        `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0[aout]`;

  const args: string[] = ["-i", "silent.mp4"];
  for (let i = 0; i < uniqueAssets.length; i++) {
    args.push("-i", `src${i}.bin`);
  }
  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "0:v:0",
    "-map",
    "[aout]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-t",
    String(Math.max(0.1, opts.durationSec)),
    "-y",
    "out.mp4",
  );

  try {
    await ffmpeg.exec(args);
  } catch {
    // Some sources lack audio streams; fall back to silent video.
    try {
      await ffmpeg.deleteFile("silent.mp4");
      for (let i = 0; i < uniqueAssets.length; i++) {
        await ffmpeg.deleteFile(`src${i}.bin`);
      }
    } catch {
      /* ignore */
    }
    return opts.videoBlob;
  }

  const data = await ffmpeg.readFile("out.mp4");
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(0);
  try {
    await ffmpeg.deleteFile("silent.mp4");
    await ffmpeg.deleteFile("out.mp4");
    for (let i = 0; i < uniqueAssets.length; i++) {
      await ffmpeg.deleteFile(`src${i}.bin`);
    }
  } catch {
    /* ignore */
  }
  return new Blob([bytes.buffer as ArrayBuffer], { type: "video/mp4" });
}

async function ensureVideoSource(
  video: HTMLVideoElement,
  url: string,
): Promise<void> {
  if (video.dataset.srcUrl === url && video.readyState >= 1) return;
  video.dataset.srcUrl = url;
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("No se pudo cargar el vídeo"));
    setTimeout(() => reject(new Error("Timeout cargando vídeo")), 30000);
  });
}

function makeVideoEl(): HTMLVideoElement {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  return video;
}

/** Frame-accurate client export driven by timeline composition. */
export async function exportStudioMp4(opts: ClientExportOptions): Promise<void> {
  const q =
    EXPORT_QUALITIES.find((x) => x.id === opts.quality) ?? EXPORT_QUALITIES[0]!;
  const report = (pct: number, message: string) =>
    opts.onProgress?.(pct, message);

  const duration =
    opts.durationSec ?? compositionDuration(opts.project);
  if (duration <= 0) throw new Error("Duración de timeline inválida");

  const segs = flattenVideoSegments(opts.project);
  if (segs.length === 0) {
    throw new Error("Añade un clip de vídeo o imagen a la timeline");
  }

  const kindOf = new Map(opts.assets.map((a) => [a.id, a.kind]));

  report(2, "Preparando…");
  const videoPool = new Map<string, HTMLVideoElement>();
  const imagePool = new Map<string, HTMLImageElement>();

  async function getVideo(assetId: string): Promise<HTMLVideoElement> {
    let v = videoPool.get(assetId);
    if (!v) {
      v = makeVideoEl();
      videoPool.set(assetId, v);
    }
    await ensureVideoSource(v, opts.resolveMediaUrl(assetId));
    return v;
  }

  async function getImage(assetId: string): Promise<HTMLImageElement> {
    let img = imagePool.get(assetId);
    if (!img) {
      img = await loadImage(opts.resolveMediaUrl(assetId));
      imagePool.set(assetId, img);
    }
    return img;
  }

  // Prefetch first segment media (may start after t=0).
  const firstSeg = segs[0]!;
  const firstKind = kindOf.get(firstSeg.clip.assetId) ?? "video";
  if (firstKind === "image") {
    await getImage(firstSeg.clip.assetId);
  } else {
    await getVideo(firstSeg.clip.assetId);
  }

  if (opts.signal?.aborted) throw new Error("Export cancelado");

  report(5, "Precargando recursos…");
  const images = await preloadStudioImages(opts.studio);

  // Prefetch all timeline media used by segments.
  let hasAnyVideo = false;
  for (const seg of segs) {
    const kind = kindOf.get(seg.clip.assetId) ?? "video";
    if (kind === "image") await getImage(seg.clip.assetId);
    else {
      hasAnyVideo = true;
      await getVideo(seg.clip.assetId);
    }
  }

  // Dedicated element for 3D bake so pool seeks stay independent.
  const bakerVideo = hasAnyVideo ? makeVideoEl() : null;
  let baker: Mockup3DBaker | null = null;
  const deviceId = opts.studio.mockup.mockup3dDevice;
  if (deviceId && bakerVideo) {
    report(6, "Cargando mockup 3D…");
    const seedVideoId =
      segs.find((s) => (kindOf.get(s.clip.assetId) ?? "video") === "video")
        ?.clip.assetId ?? firstSeg.clip.assetId;
    await ensureVideoSource(bakerVideo, opts.resolveMediaUrl(seedVideoId));
    baker = await Mockup3DBaker.create({
      width: 1280,
      height: 720,
      deviceId,
      video: bakerVideo,
      pose: opts.studio.mockup.pose,
      hdriUrl: "/openvid/hdri/lebombo_1k.hdr",
    });
  }

  let targetW = q.w;
  let targetH = q.h;
  const [arW, arH] = opts.studio.look.aspectRatio.split(":").map(Number);
  if (arW && arH) {
    const aspect = arW / arH;
    const qAspect = q.w / q.h;
    if (aspect > qAspect) {
      targetW = q.w;
      targetH = even(q.w / aspect);
    } else {
      targetH = q.h;
      targetW = even(q.h * aspect);
    }
  }
  targetW = even(targetW);
  targetH = even(targetH);

  if (baker) baker.setSize(targetW, targetH);

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");

  const fps = q.fps;
  const totalFrames = Math.ceil(duration * fps);
  const frameDuration = 1 / fps;

  report(8, `Codificando ${totalFrames} frames…`);

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });

  const videoSource = new CanvasSource(canvas, {
    codec: "avc",
    bitrate: q.bitrate,
    bitrateMode: "variable",
    latencyMode: "quality",
    fullCodecString: "avc1.640033",
  });
  output.addVideoTrack(videoSource, { frameRate: fps });
  await output.start();

  for (const v of videoPool.values()) v.pause();

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (opts.signal?.aborted) throw new Error("Export cancelado");
      const t = Math.min(duration - 0.001, i / fps);
      const frame = resolvePlaybackAt(opts.project, t);

      const layers: DrawMediaLayer[] = [];
      for (const layer of frame.videoLayers) {
        const kind = kindOf.get(layer.clip.assetId) ?? "video";
        const visual = resolveClipVisualAt(layer.clip, t);
        if (kind === "image") {
          const img = await getImage(layer.clip.assetId);
          layers.push({
            source: img,
            naturalW: img.naturalWidth || 16,
            naturalH: img.naturalHeight || 9,
            clipVisual: visual,
          });
        } else {
          const video = await getVideo(layer.clip.assetId);
          const mediaT = layer.mediaTime;
          if (Math.abs(video.currentTime - mediaT) > 0.01) {
            video.currentTime = mediaT;
            await waitForVideoFrame(video);
          }
          layers.push({
            source: video,
            naturalW: video.videoWidth || 16,
            naturalH: video.videoHeight || 9,
            clipVisual: visual,
          });
        }
      }

      if (baker && bakerVideo && frame.primary) {
        const primaryKind = kindOf.get(frame.primary.clip.assetId) ?? "video";
        if (primaryKind === "video") {
          await ensureVideoSource(
            bakerVideo,
            opts.resolveMediaUrl(frame.primary.clip.assetId),
          );
          const mediaT = frame.primary.mediaTime;
          if (Math.abs(bakerVideo.currentTime - mediaT) > 0.01) {
            bakerVideo.currentTime = mediaT;
            await waitForVideoFrame(bakerVideo);
          }
          baker.applyPose(opts.studio.mockup.pose);
          baker.renderFrame();
        }
      }

      drawStudioFrame({
        ctx,
        width: targetW,
        height: targetH,
        studio: opts.studio,
        timeSec: t,
        images,
        mockup3dCanvas: baker?.canvas ?? null,
        layers,
        compositionDurationSec: duration,
      });
      await videoSource.add(i / fps, frameDuration);
      if (i % 8 === 0 || i === totalFrames - 1) {
        report(
          8 + Math.round((i / totalFrames) * 80),
          `Frame ${i + 1}/${totalFrames}`,
        );
      }
    }

    report(90, "Finalizando vídeo…");
    await output.finalize();
  } finally {
    baker?.dispose();
    if (bakerVideo) {
      bakerVideo.removeAttribute("src");
      bakerVideo.load();
    }
    for (const v of videoPool.values()) {
      v.removeAttribute("src");
      v.load();
    }
  }

  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new Error("Mediabunny no generó buffer");

  let blob = new Blob([buffer], { type: "video/mp4" });
  blob = await muxTimelineAudio({
    videoBlob: blob,
    project: opts.project,
    assets: opts.assets,
    resolveMediaUrl: opts.resolveMediaUrl,
    muteOriginal: opts.studio.look.muteOriginalAudio,
    masterVolume: opts.studio.look.masterVolume,
    durationSec: duration,
    onProgress: report,
  });

  report(100, "Listo");
  downloadBlob(blob, `studio-export-${opts.quality}.mp4`);
}

/**
 * Fast path: same Studio composition (look, layers, audio) at the chosen quality.
 * Prefer 480p/720p for speed.
 */
export async function exportFastFfmpeg(
  opts: ClientExportOptions,
): Promise<void> {
  await exportStudioMp4(opts);
}
