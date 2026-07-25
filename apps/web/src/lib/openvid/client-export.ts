import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
} from "mediabunny";
import type { Project, StudioExtras } from "@video-studio/core";
import {
  compositionDuration,
  resolveClipVisualAt,
  resolvePlaybackAt,
} from "@video-studio/core";
import {
  downloadBlob,
  drawStudioFrame,
  preloadStudioImages,
  waitForVideoFrame,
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

export type ClientExportOptions = {
  project: Project;
  resolveMediaUrl: (assetId: string) => string;
  studio: StudioExtras;
  quality: ExportQualityId;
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

async function muxAudioWithFFmpeg(
  videoBlob: Blob,
  mediaUrl: string,
  muteOriginal: boolean,
  masterVolume: number,
  onProgress?: (pct: number, message: string) => void,
): Promise<Blob> {
  if (muteOriginal) return videoBlob;
  onProgress?.(92, "Mezclando audio…");
  const ffmpeg = await getFFmpeg((p) =>
    onProgress?.(92 + Math.round(p * 0.06), "Mezclando audio…"),
  );
  const silent = new Uint8Array(await videoBlob.arrayBuffer());
  const src = await fetchFile(mediaUrl);
  await ffmpeg.writeFile("silent.mp4", silent);
  await ffmpeg.writeFile("source.bin", src);
  const vol = Math.max(0, Math.min(2, masterVolume));
  await ffmpeg.exec([
    "-i",
    "silent.mp4",
    "-i",
    "source.bin",
    "-filter:a",
    `volume=${vol.toFixed(3)}`,
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-map",
    "0:v:0",
    "-map",
    "1:a:0?",
    "-shortest",
    "-y",
    "out.mp4",
  ]);
  const data = await ffmpeg.readFile("out.mp4");
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(0);
  try {
    await ffmpeg.deleteFile("silent.mp4");
    await ffmpeg.deleteFile("source.bin");
    await ffmpeg.deleteFile("out.mp4");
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

/** Frame-accurate client export driven by timeline composition. */
export async function exportStudioMp4(opts: ClientExportOptions): Promise<void> {
  const q =
    EXPORT_QUALITIES.find((x) => x.id === opts.quality) ?? EXPORT_QUALITIES[0]!;
  const report = (pct: number, message: string) =>
    opts.onProgress?.(pct, message);

  const duration =
    opts.durationSec ?? compositionDuration(opts.project);
  if (duration <= 0) throw new Error("Duración de timeline inválida");

  report(2, "Preparando…");
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  const first = resolvePlaybackAt(opts.project, 0).primary;
  if (!first) throw new Error("No hay clip de vídeo en la timeline");
  const firstUrl = opts.resolveMediaUrl(first.clip.assetId);
  await ensureVideoSource(video, firstUrl);

  if (opts.signal?.aborted) throw new Error("Export cancelado");

  report(5, "Precargando recursos…");
  const images = await preloadStudioImages(opts.studio);

  let baker: Mockup3DBaker | null = null;
  const deviceId = opts.studio.mockup.mockup3dDevice;
  if (deviceId) {
    report(6, "Cargando mockup 3D…");
    baker = await Mockup3DBaker.create({
      width: 1280,
      height: 720,
      deviceId,
      video,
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

  video.pause();
  let audioUrl = firstUrl;

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (opts.signal?.aborted) throw new Error("Export cancelado");
      const t = Math.min(duration - 0.001, i / fps);
      const frame = resolvePlaybackAt(opts.project, t);
      if (frame.primary) {
        const url = opts.resolveMediaUrl(frame.primary.clip.assetId);
        await ensureVideoSource(video, url);
        audioUrl = url;
        const mediaT = frame.primary.mediaTime;
        if (Math.abs(video.currentTime - mediaT) > 0.01) {
          video.currentTime = mediaT;
          await waitForVideoFrame(video);
        }
      }
      if (baker) {
        baker.applyPose(opts.studio.mockup.pose);
        baker.renderFrame();
      }
      const clipVisual = frame.primary
        ? resolveClipVisualAt(frame.primary.clip, t)
        : null;
      drawStudioFrame({
        ctx,
        width: targetW,
        height: targetH,
        video,
        studio: opts.studio,
        timeSec: t,
        images,
        mockup3dCanvas: baker?.canvas ?? null,
        clipVisual,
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
  }

  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new Error("Mediabunny no generó buffer");

  let blob = new Blob([buffer], { type: "video/mp4" });
  blob = await muxAudioWithFFmpeg(
    blob,
    audioUrl,
    opts.studio.look.muteOriginalAudio,
    opts.studio.look.masterVolume,
    report,
  );

  report(100, "Listo");
  downloadBlob(blob, `studio-export-${opts.quality}.mp4`);
  video.removeAttribute("src");
  video.load();
}

/** Fast path: scale/pad (+ optional trim) via FFmpeg WASM. */
export async function exportFastFfmpeg(opts: {
  mediaUrl: string;
  quality: ExportQualityId;
  trim?: { start: number; end: number };
  onProgress?: (pct: number, message: string) => void;
}): Promise<void> {
  const q =
    EXPORT_QUALITIES.find((x) => x.id === opts.quality) ?? EXPORT_QUALITIES[0]!;
  opts.onProgress?.(5, "Cargando FFmpeg…");
  const ffmpeg = await getFFmpeg((p) => opts.onProgress?.(p, "Codificando…"));
  const src = await fetchFile(opts.mediaUrl);
  await ffmpeg.writeFile("input.bin", src);
  opts.onProgress?.(20, "Reescalando…");
  const args: string[] = [];
  if (opts.trim) {
    args.push(
      "-ss",
      String(Math.max(0, opts.trim.start)),
      "-to",
      String(Math.max(opts.trim.start + 0.05, opts.trim.end)),
    );
  }
  args.push(
    "-i",
    "input.bin",
    "-vf",
    `scale=${q.w}:${q.h}:force_original_aspect_ratio=decrease,pad=${q.w}:${q.h}:(ow-iw)/2:(oh-ih)/2`,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-c:a",
    "aac",
    "-y",
    "out.mp4",
  );
  await ffmpeg.exec(args);
  const data = await ffmpeg.readFile("out.mp4");
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(0);
  downloadBlob(
    new Blob([bytes.buffer as ArrayBuffer], { type: "video/mp4" }),
    `studio-fast-${opts.quality}.mp4`,
  );
  opts.onProgress?.(100, "Listo");
}
