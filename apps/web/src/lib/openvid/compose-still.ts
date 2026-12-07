/**
 * Compose a single studio still (same look path as client MP4 export).
 */
import type { AssetKind, Project, StudioExtras } from "@video-studio/core";
import {
  clipFilterCss,
  compositionDuration,
  flattenVideoSegments,
  resolveClipVisualAt,
  resolvePlaybackAt,
  transitionGeometry,
} from "@video-studio/core";
import {
  drawStudioFrame,
  loadImage,
  preloadStudioImages,
  waitForVideoFrame,
  type DrawMediaLayer,
} from "@/lib/openvid/draw-frame";
import { Mockup3DBaker } from "@/lib/openvid/mockup3d-baker";
import {
  resolveExportCanvasSize,
  type ExportAssetInfo,
  type ExportQualityId,
} from "@/lib/openvid/client-export";

export type ComposeStillOptions = {
  project: Project;
  studio: StudioExtras;
  assets: ExportAssetInfo[];
  resolveMediaUrl: (assetId: string) => string;
  timeSec: number;
  /** Default 1080p tier for canvas size. Ignored when `canvasSize` is set. */
  quality?: ExportQualityId;
  /** Exact output size (e.g. project width×height for Photo handoff). */
  canvasSize?: { w: number; h: number };
  mimeType?: "image/jpeg" | "image/png";
  /** JPEG quality 0–1 (ignored for PNG). */
  qualityJpeg?: number;
  signal?: AbortSignal;
};

function alignDim(n: number): number {
  return Math.max(16, Math.round(n / 16) * 16);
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

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/jpeg" | "image/png",
  qualityJpeg: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("No se pudo generar la imagen"));
        else resolve(blob);
      },
      mimeType,
      mimeType === "image/jpeg" ? qualityJpeg : undefined,
    );
  });
}

/**
 * Render one timeline frame with full studio look → image Blob.
 */
export async function composeStudioStill(
  opts: ComposeStillOptions,
): Promise<Blob> {
  const mimeType = opts.mimeType ?? "image/jpeg";
  const qualityJpeg = opts.qualityJpeg ?? 0.92;
  const quality = opts.quality ?? "1080p";
  const fullDuration = compositionDuration(opts.project);
  const t = Math.min(
    Math.max(0, opts.timeSec),
    Math.max(0, fullDuration - 1e-3),
  );

  const segs = flattenVideoSegments(opts.project);
  // Empty timeline is allowed: still frame of background + canvas elements.

  const kindOf = new Map<string, AssetKind>(
    opts.assets.map((a) => [a.id, a.kind]),
  );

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

  if (opts.signal?.aborted) throw new Error("Captura cancelada");

  const images = await preloadStudioImages(opts.studio);

  const hasAnyVideo = segs.some(
    (seg) => (kindOf.get(seg.clip.assetId) ?? "video") !== "image",
  );
  await Promise.all(
    segs.map(async (seg) => {
      const assetId = seg.clip.assetId;
      const kind = kindOf.get(assetId) ?? "video";
      if (kind === "image") await getImage(assetId);
      else await getVideo(assetId);
    }),
  );

  const bakerVideo = hasAnyVideo ? makeVideoEl() : null;
  let baker: Mockup3DBaker | null = null;
  const deviceId = opts.studio.mockup.mockup3dDevice;
  const firstSeg = segs[0];
  if (deviceId && bakerVideo && firstSeg) {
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

  const exportSize = opts.canvasSize
    ? { w: opts.canvasSize.w, h: opts.canvasSize.h }
    : resolveExportCanvasSize(opts.project, quality);
  const targetW = alignDim(exportSize.w);
  const targetH = alignDim(exportSize.h);
  if (baker) baker.setSize(targetW, targetH);

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");

  try {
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
        layers.push({
          source: video,
          naturalW: video.videoWidth || 16,
          naturalH: video.videoHeight || 9,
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

    if (opts.signal?.aborted) throw new Error("Captura cancelada");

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

    return await canvasToBlob(canvas, mimeType, qualityJpeg);
  } finally {
    baker?.dispose();
    for (const v of videoPool.values()) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    if (bakerVideo) {
      bakerVideo.pause();
      bakerVideo.removeAttribute("src");
      bakerVideo.load();
    }
  }
}
