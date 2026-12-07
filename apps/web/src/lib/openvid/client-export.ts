import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from "mediabunny";
import type {
  AssetKind,
  Clip,
  Project,
  StudioExtras,
} from "@video-studio/core";
import {
  clipFilterCss,
  clipSpeedRate,
  compositionDuration,
  flattenVideoSegments,
  resolveClipVisualAt,
  resolvePlaybackAt,
  transitionGeometry,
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
  /** Inclusive timeline start for range export (seconds). */
  rangeStartSec?: number;
  /** Exclusive timeline end for range export (seconds). */
  rangeEndSec?: number;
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
  // Same-origin static files from /public — avoid toBlobURL: module workers
  // (esp. Firefox) throw NetworkError on `import(blob:…)`.
  // classWorkerURL must also be absolute HTTP so Turbopack doesn't bundle worker.js.
  const base = `${window.location.origin}/openvid/ffmpeg`;
  try {
    await ffmpeg.load({
      classWorkerURL: `${base}/worker.js`,
      coreURL: `${base}/ffmpeg-core.js`,
      wasmURL: `${base}/ffmpeg-core.wasm`,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `No se pudo cargar el encoder interno (ffmpeg): ${detail}`,
    );
  }
  ffmpegSingleton = ffmpeg;
  return ffmpeg;
}

function even(n: number) {
  return Math.round(n / 2) * 2;
}

/** H.264 encoders often require dimensions divisible by 16. */
function alignDim(n: number): number {
  return Math.max(16, Math.round(n / 16) * 16);
}

/** Longest-edge pixels for each quality tier (matches CapCut-style export). */
function qualityLongEdge(q: (typeof EXPORT_QUALITIES)[number]): number {
  return Math.max(q.w, q.h);
}

/**
 * Export canvas size from the project composition, scaled so the longest
 * edge matches the quality tier (preserves portrait 9:16, etc.).
 */
export function resolveExportCanvasSize(
  project: Pick<Project, "width" | "height">,
  quality: ExportQualityId,
): { w: number; h: number; fps: number; bitrate: number } {
  const q =
    EXPORT_QUALITIES.find((x) => x.id === quality) ?? EXPORT_QUALITIES[0]!;
  const pw = Math.max(16, project.width || q.w);
  const ph = Math.max(16, project.height || q.h);
  const longEdge = qualityLongEdge(q);
  const projectLong = Math.max(pw, ph);
  const scale = longEdge / projectLong;
  return {
    w: alignDim(even(pw * scale)),
    h: alignDim(even(ph * scale)),
    fps: q.fps,
    bitrate: q.bitrate,
  };
}

/** AVC profiles commonly encodable via WebCodecs. */
const AVC_CODEC_CANDIDATES = [
  "avc1.42E01E", // Baseline @ L3.0 — most portable (Linux OpenH264)
  "avc1.42001E",
  "avc1.4D401E", // Main @ L3.0
  "avc1.4D401F", // Main @ L3.1
  "avc1.64001F", // High @ L3.1
  "avc1.640028", // High @ L4.0
] as const;

const VP9_CODEC_CANDIDATES = [
  "vp09.00.10.08",
  "vp09.00.20.08",
  "vp09.00.41.08",
] as const;

type EncoderPick = {
  codec: "avc" | "vp9";
  fullCodecString?: string;
  container: "mp4" | "webm";
  hardwareAcceleration: "no-preference" | "prefer-software" | "prefer-hardware";
};

async function probeCodec(
  codec: string,
  width: number,
  height: number,
  bitrate: number,
  framerate: number,
  hardwareAcceleration: EncoderPick["hardwareAcceleration"],
): Promise<boolean> {
  if (typeof VideoEncoder === "undefined" || !VideoEncoder.isConfigSupported) {
    return false;
  }
  try {
    const { supported } = await VideoEncoder.isConfigSupported({
      codec,
      width,
      height,
      bitrate,
      framerate,
      hardwareAcceleration,
    });
    return Boolean(supported);
  } catch {
    return false;
  }
}

async function pickVideoEncoder(
  width: number,
  height: number,
  bitrate: number,
  framerate: number,
): Promise<EncoderPick> {
  const hwModes: EncoderPick["hardwareAcceleration"][] = [
    "prefer-software",
    "no-preference",
    "prefer-hardware",
  ];

  for (const hw of hwModes) {
    for (const codec of AVC_CODEC_CANDIDATES) {
      if (await probeCodec(codec, width, height, bitrate, framerate, hw)) {
        return {
          codec: "avc",
          fullCodecString: codec,
          container: "mp4",
          hardwareAcceleration: hw,
        };
      }
    }
  }

  for (const hw of hwModes) {
    for (const codec of VP9_CODEC_CANDIDATES) {
      if (await probeCodec(codec, width, height, bitrate, framerate, hw)) {
        return {
          codec: "vp9",
          fullCodecString: codec,
          container: "webm",
          hardwareAcceleration: hw,
        };
      }
    }
  }

  // Last resort on Linux Chrome: VP9 software encode is usually available even
  // when proprietary H.264 encode is missing.
  return {
    codec: "vp9",
    container: "webm",
    hardwareAcceleration: "prefer-software",
  };
}

/** Transcode any video blob to H.264 MP4 via ffmpeg.wasm (fallback path). */
async function transcodeToMp4WithFfmpeg(
  videoBlob: Blob,
  onProgress?: (pct: number, message: string) => void,
): Promise<Blob> {
  onProgress?.(91, "Convirtiendo a MP4 (ffmpeg)…");
  const ffmpeg = await getFFmpeg((p) =>
    onProgress?.(91 + Math.round(p * 0.07), "Convirtiendo a MP4…"),
  );
  const input = new Uint8Array(await videoBlob.arrayBuffer());
  const ext = videoBlob.type.includes("webm") ? "webm" : "mp4";
  await ffmpeg.writeFile(`in.${ext}`, input);
  await ffmpeg.exec([
    "-i",
    `in.${ext}`,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-y",
    "x264.mp4",
  ]);
  const data = await ffmpeg.readFile("x264.mp4");
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(0);
  try {
    await ffmpeg.deleteFile(`in.${ext}`);
    await ffmpeg.deleteFile("x264.mp4");
  } catch {
    /* ignore */
  }
  if (bytes.byteLength < 32) {
    throw new Error("FFmpeg no pudo convertir el vídeo a MP4");
  }
  return new Blob([bytes.buffer as ArrayBuffer], { type: "video/mp4" });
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
  rangeStartSec?: number;
  rangeEndSec?: number;
  onProgress?: (pct: number, message: string) => void;
}): Promise<Blob> {
  const jobs = collectAudioJobs(
    opts.project,
    opts.assets,
    opts.muteOriginal,
  );
  if (jobs.length === 0) return opts.videoBlob;

  const rangeStart = Math.max(0, opts.rangeStartSec ?? 0);
  const rangeEnd =
    opts.rangeEndSec != null
      ? Math.max(rangeStart + 0.05, opts.rangeEndSec)
      : rangeStart + opts.durationSec;

  opts.onProgress?.(92, "Mezclando audio…");
  const ffmpeg = await getFFmpeg((p) =>
    opts.onProgress?.(92 + Math.round(p * 0.06), "Mezclando audio…"),
  );

  const silent = new Uint8Array(await opts.videoBlob.arrayBuffer());
  await ffmpeg.writeFile("silent.mp4", silent);

  const uniqueAssets = [...new Set(jobs.map((j) => j.assetId))];
  const assetIndex = new Map<string, number>();
  for (let i = 0; i < uniqueAssets.length; i++) {
    assetIndex.set(uniqueAssets[i]!, i + 1); // input 0 is silent video
  }
  await Promise.all(
    uniqueAssets.map(async (id, i) => {
      const src = await fetchFile(opts.resolveMediaUrl(id));
      await ffmpeg.writeFile(`src${i}.bin`, src);
    }),
  );

  const master = Math.max(0, Math.min(2, opts.masterVolume));
  const filterParts: string[] = [];
  const mixLabels: string[] = [];

  for (let ji = 0; ji < jobs.length; ji++) {
    const job = jobs[ji]!;
    const { start: clipStart, duration, in: clipIn, out: clipOut } = job.clip;
    const clipEnd = clipStart + duration;
    const overlapStart = Math.max(clipStart, rangeStart);
    const overlapEnd = Math.min(clipEnd, rangeEnd);
    if (overlapEnd - overlapStart < 0.05) continue;

    const inputIdx = assetIndex.get(job.assetId)!;
    const visual = resolveClipVisualAt(job.clip, overlapStart);
    const vol = Math.max(0, visual.gain * master);
    const rate = clipSpeedRate(job.clip);
    const localIn = Math.max(
      0,
      clipIn + (overlapStart - clipStart) * rate,
    );
    const localOut = Math.min(
      clipOut,
      Math.max(
        localIn + 0.05,
        clipIn + (overlapEnd - clipStart) * rate,
      ),
    );
    const delayMs = Math.max(0, Math.round((overlapStart - rangeStart) * 1000));
    const label = `a${ji}`;
    filterParts.push(
      `[${inputIdx}:a]atrim=${localIn}:${localOut},asetpts=PTS-STARTPTS,adelay=${delayMs}|${delayMs},volume=${vol.toFixed(4)}[${label}]`,
    );
    mixLabels.push(`[${label}]`);
  }

  if (filterParts.length === 0) {
    try {
      await ffmpeg.deleteFile("silent.mp4");
      await Promise.all(
        uniqueAssets.map((_, i) =>
          ffmpeg.deleteFile(`src${i}.bin`).catch(() => undefined),
        ),
      );
    } catch {
      /* ignore */
    }
    return opts.videoBlob;
  }

  const filterFinal =
    filterParts.length === 1
      ? filterParts[0]!.replace(/\[a\d+\]$/, "[aout]")
      : filterParts.join(";") +
        ";" +
        `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0[aout]`;

  const args: string[] = ["-i", "silent.mp4"];
  for (let i = 0; i < uniqueAssets.length; i++) {
    args.push("-i", `src${i}.bin`);
  }
  args.push(
    "-filter_complex",
    filterFinal,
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
    try {
      await ffmpeg.deleteFile("silent.mp4");
      await Promise.all(
        uniqueAssets.map((_, i) =>
          ffmpeg.deleteFile(`src${i}.bin`).catch(() => undefined),
        ),
      );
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
    await Promise.all(
      uniqueAssets.map((_, i) =>
        ffmpeg.deleteFile(`src${i}.bin`).catch(() => undefined),
      ),
    );
  } catch {
    /* ignore */
  }
  return new Blob([bytes.buffer as ArrayBuffer], { type: "video/mp4" });
}

/** In-flight loads, so clips sharing one asset await the same metadata event. */
const pendingVideoLoads = new WeakMap<
  HTMLVideoElement,
  { url: string; promise: Promise<void> }
>();

async function ensureVideoSource(
  video: HTMLVideoElement,
  url: string,
): Promise<void> {
  if (video.dataset.srcUrl === url && video.readyState >= 1) return;
  const pending = pendingVideoLoads.get(video);
  if (pending?.url === url) return pending.promise;
  video.dataset.srcUrl = url;
  video.src = url;
  const promise = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timeout cargando vídeo")),
      30000,
    );
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      clearTimeout(timer);
      reject(new Error("No se pudo cargar el vídeo"));
    };
  }).finally(() => {
    if (pendingVideoLoads.get(video)?.promise === promise) {
      pendingVideoLoads.delete(video);
    }
  });
  pendingVideoLoads.set(video, { url, promise });
  return promise;
}

/** Seek then wait for a decoded frame (avoids torn half-frames on export). */
async function seekVideoTo(
  video: HTMLVideoElement,
  timeSec: number,
): Promise<void> {
  const target = Math.max(0, timeSec);
  if (Math.abs(video.currentTime - target) <= 0.04) {
    await waitForVideoFrame(video);
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const onSeeked = () => {
      video.removeEventListener("seeked", onSeeked);
      if ("requestVideoFrameCallback" in HTMLVideoElement.prototype) {
        (
          video as HTMLVideoElement & {
            requestVideoFrameCallback: (cb: () => void) => number;
          }
        ).requestVideoFrameCallback(() => finish());
        window.setTimeout(finish, 400);
      } else {
        finish();
      }
    };
    video.addEventListener("seeked", onSeeked);
    try {
      video.currentTime = target;
    } catch {
      finish();
      return;
    }
    window.setTimeout(onSeeked, 1200);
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
  const report = (pct: number, message: string) =>
    opts.onProgress?.(pct, message);

  const fullDuration =
    opts.durationSec ?? compositionDuration(opts.project);
  if (fullDuration <= 0) throw new Error("Duración de timeline inválida");

  const rangeStart = Math.max(0, opts.rangeStartSec ?? 0);
  const rangeEnd = Math.min(
    fullDuration,
    Math.max(rangeStart + 0.05, opts.rangeEndSec ?? fullDuration),
  );
  const duration = Math.max(0.05, rangeEnd - rangeStart);

  const segs = flattenVideoSegments(opts.project);
  // Empty timeline is allowed: export background + canvas elements / look.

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

  // Prefetch first segment media when present (may start after t=0).
  const firstSeg = segs[0];
  if (firstSeg) {
    const firstKind = kindOf.get(firstSeg.clip.assetId) ?? "video";
    if (firstKind === "image") {
      await getImage(firstSeg.clip.assetId);
    } else {
      await getVideo(firstSeg.clip.assetId);
    }
  }

  if (opts.signal?.aborted) throw new Error("Export cancelado");

  report(5, "Precargando recursos…");
  const images = await preloadStudioImages(opts.studio);

  // Prefetch all timeline media used by segments.
  let hasAnyVideo = false;
  const uniqueSegAssets = [...new Set(segs.map((s) => s.clip.assetId))];
  await Promise.all(
    uniqueSegAssets.map(async (assetId) => {
      const kind = kindOf.get(assetId) ?? "video";
      if (kind === "image") await getImage(assetId);
      else {
        hasAnyVideo = true;
        await getVideo(assetId);
      }
    }),
  );

  // Dedicated element for 3D bake so pool seeks stay independent.
  const bakerVideo = hasAnyVideo ? makeVideoEl() : null;
  let baker: Mockup3DBaker | null = null;
  const deviceId = opts.studio.mockup.mockup3dDevice;
  if (deviceId && bakerVideo && firstSeg) {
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
      customModelUrl: opts.studio.mockup.customModelUrl,
    });
  }

  const exportSize = resolveExportCanvasSize(opts.project, opts.quality);
  let targetW = exportSize.w;
  let targetH = exportSize.h;
  targetW = alignDim(targetW);
  targetH = alignDim(targetH);

  if (baker) baker.setSize(targetW, targetH);

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctxOrNull = canvas.getContext("2d");
  if (!ctxOrNull) throw new Error("Canvas 2D no disponible");
  const ctx: CanvasRenderingContext2D = ctxOrNull;

  const fps = exportSize.fps;
  const bitrate = exportSize.bitrate;
  const totalFrames = Math.ceil(duration * fps);
  const frameDuration = 1 / fps;

  async function composeFrameAt(timelineT: number): Promise<void> {
    const t = timelineT;
    const frame = resolvePlaybackAt(opts.project, t);
    const layers: DrawMediaLayer[] = [];
    for (const layer of frame.videoLayers) {
      const assetId = layer.clip.assetId;
      const kind = kindOf.get(assetId) ?? "video";
      const visual = resolveClipVisualAt(layer.clip, t);
      if (kind === "image") {
        const img = await getImage(assetId);
        layers.push({
          source: img,
          naturalW: img.naturalWidth || 16,
          naturalH: img.naturalHeight || 9,
          clipVisual: visual,
          clip: layer.clip,
          clipFilter: clipFilterCss(layer.clip),
          opacityMul: layer.opacityMul,
          transitionGeo: layer.transition
            ? transitionGeometry(
                layer.transition.type,
                layer.transition.direction,
                layer.transition.progress,
                layer.transition.role,
              )
            : undefined,
        });
      } else {
        const video = await getVideo(assetId);
        const mediaT = layer.mediaTime;
        if (Math.abs(video.currentTime - mediaT) > 0.04) {
          await seekVideoTo(video, mediaT);
        } else {
          await waitForVideoFrame(video);
        }
        const nw = video.videoWidth || 16;
        const nh = video.videoHeight || 9;
        layers.push({
          source: video,
          naturalW: nw,
          naturalH: nh,
          clipVisual: visual,
          clip: layer.clip,
          clipFilter: clipFilterCss(layer.clip),
          opacityMul: layer.opacityMul,
          transitionGeo: layer.transition
            ? transitionGeometry(
                layer.transition.type,
                layer.transition.direction,
                layer.transition.progress,
                layer.transition.role,
              )
            : undefined,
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
        if (Math.abs(bakerVideo.currentTime - mediaT) > 0.04) {
          await seekVideoTo(bakerVideo, mediaT);
        } else {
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
      compositionDurationSec: fullDuration,
    });
  }

  for (const v of videoPool.values()) v.pause();

  async function composeExportFrame(localT: number): Promise<void> {
    await composeFrameAt(rangeStart + localT);
  }

  let blob: Blob;
  try {
    blob = await encodeWithWebCodecs({
      canvas,
      composeFrameAt: composeExportFrame,
      totalFrames,
      fps,
      frameDuration,
      duration,
      bitrate,
      signal: opts.signal,
      onProgress: report,
    });
  } catch (webCodecsErr) {
    if (
      webCodecsErr instanceof Error &&
      webCodecsErr.message === "Export cancelado"
    ) {
      throw webCodecsErr;
    }
    // CapCut-style: bundled encoder (ffmpeg.wasm) — no browser H.264 needed.
    console.warn("[export] WebCodecs failed, using ffmpeg.wasm", webCodecsErr);
    report(8, "Encoder interno (ffmpeg)…");
    blob = await encodeWithFfmpegFrames({
      canvas,
      composeFrameAt: composeExportFrame,
      totalFrames,
      fps,
      duration,
      signal: opts.signal,
      onProgress: report,
    });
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

  blob = await muxTimelineAudio({
    videoBlob: blob,
    project: opts.project,
    assets: opts.assets,
    resolveMediaUrl: opts.resolveMediaUrl,
    muteOriginal: opts.studio.look.muteOriginalAudio,
    masterVolume: opts.studio.look.masterVolume,
    durationSec: duration,
    rangeStartSec: rangeStart,
    rangeEndSec: rangeEnd,
    onProgress: report,
  });

  report(100, "Listo");
  const tag =
    rangeStart > 0.01 || rangeEnd < fullDuration - 0.01
      ? `clip-${rangeStart.toFixed(1)}-${rangeEnd.toFixed(1)}`
      : opts.quality;
  downloadBlob(blob, `studio-export-${tag}.mp4`);
}

function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality = 0.85,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("No se pudo capturar el frame"));
          return;
        }
        void blob.arrayBuffer().then(
          (buf) => resolve(new Uint8Array(buf)),
          reject,
        );
      },
      "image/jpeg",
      quality,
    );
  });
}

/** WebCodecs / mediabunny path (fast when browser has encoders). */
async function encodeWithWebCodecs(opts: {
  canvas: HTMLCanvasElement;
  composeFrameAt: (t: number) => Promise<void>;
  totalFrames: number;
  fps: number;
  frameDuration: number;
  duration: number;
  bitrate: number;
  signal?: AbortSignal;
  onProgress: (pct: number, message: string) => void;
}): Promise<Blob> {
  if (typeof VideoEncoder === "undefined") {
    throw new Error("VideoEncoder no disponible");
  }

  const pick = await pickVideoEncoder(
    opts.canvas.width,
    opts.canvas.height,
    opts.bitrate,
    opts.fps,
  );

  opts.onProgress(
    8,
    `Codificando ${opts.totalFrames} frames (${pick.codec.toUpperCase()})…`,
  );

  const output = new Output({
    format:
      pick.container === "webm"
        ? new WebMOutputFormat()
        : new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });

  const videoSource = new CanvasSource(opts.canvas, {
    codec: pick.codec,
    bitrate: opts.bitrate,
    bitrateMode: "variable",
    latencyMode: "quality",
    hardwareAcceleration: pick.hardwareAcceleration,
    ...(pick.fullCodecString
      ? { fullCodecString: pick.fullCodecString }
      : {}),
  });
  output.addVideoTrack(videoSource, { frameRate: opts.fps });
  await output.start();

  for (let i = 0; i < opts.totalFrames; i++) {
    if (opts.signal?.aborted) throw new Error("Export cancelado");
    const t = Math.min(opts.duration - 0.001, i / opts.fps);
    await opts.composeFrameAt(t);
    await videoSource.add(i / opts.fps, opts.frameDuration);
    if (i % 8 === 0 || i === opts.totalFrames - 1) {
      opts.onProgress(
        8 + Math.round((i / opts.totalFrames) * 80),
        `Frame ${i + 1}/${opts.totalFrames}`,
      );
    }
  }

  opts.onProgress(90, "Finalizando vídeo…");
  await output.finalize();

  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new Error("Mediabunny no generó buffer");

  let blob = new Blob([buffer], {
    type: pick.container === "webm" ? "video/webm" : "video/mp4",
  });
  if (pick.container === "webm") {
    blob = await transcodeToMp4WithFfmpeg(blob, opts.onProgress);
  }
  return blob;
}

/**
 * Bundled encoder path (like CapCut Web): render JPEG frames → libx264 in ffmpeg.wasm.
 * Works without browser proprietary H.264 / WebCodecs support.
 */
async function encodeWithFfmpegFrames(opts: {
  canvas: HTMLCanvasElement;
  composeFrameAt: (t: number) => Promise<void>;
  totalFrames: number;
  fps: number;
  duration: number;
  signal?: AbortSignal;
  onProgress: (pct: number, message: string) => void;
}): Promise<Blob> {
  opts.onProgress(5, "Cargando encoder interno…");
  const ffmpeg = await getFFmpeg((p) =>
    opts.onProgress(5 + Math.round(p * 0.05), "Cargando encoder interno…"),
  );

  const written: string[] = [];
  try {
    for (let i = 0; i < opts.totalFrames; i++) {
      if (opts.signal?.aborted) throw new Error("Export cancelado");
      const t = Math.min(opts.duration - 0.001, i / opts.fps);
      await opts.composeFrameAt(t);
      const name = `frame_${String(i).padStart(5, "0")}.jpg`;
      const bytes = await canvasToJpegBytes(opts.canvas);
      await ffmpeg.writeFile(name, bytes);
      written.push(name);
      if (i % 4 === 0 || i === opts.totalFrames - 1) {
        opts.onProgress(
          10 + Math.round((i / opts.totalFrames) * 70),
          `Frame ${i + 1}/${opts.totalFrames}`,
        );
      }
    }

    opts.onProgress(82, "Codificando H.264 (ffmpeg)…");
    await ffmpeg.exec([
      "-framerate",
      String(opts.fps),
      "-start_number",
      "0",
      "-i",
      "frame_%05d.jpg",
      "-frames:v",
      String(opts.totalFrames),
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      "-y",
      "silent.mp4",
    ]);

    const data = await ffmpeg.readFile("silent.mp4");
    const out = data instanceof Uint8Array ? data : new Uint8Array(0);
    if (out.byteLength < 32) {
      throw new Error("El encoder interno no generó un MP4 válido");
    }
    opts.onProgress(90, "Vídeo listo…");
    return new Blob([out.buffer as ArrayBuffer], { type: "video/mp4" });
  } finally {
    await Promise.all(
      written.map((name) =>
        ffmpeg.deleteFile(name).catch(() => undefined),
      ),
    );
    try {
      await ffmpeg.deleteFile("silent.mp4");
    } catch {
      /* ignore */
    }
  }
}
