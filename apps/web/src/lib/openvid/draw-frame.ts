import type {
  CanvasElement,
  ResolvedClipVisual,
  StudioExtras,
} from "@video-studio/core";
import {
  computeTextBackgroundRect,
  hexWithOpacity,
  linearGradientEndpoints,
  mockupChromeKind,
  pathRoundedRect,
  resolveCanvasElementAt,
  resolveLookAt,
  resolveMockupMetrics,
  resolveTextBackgroundFit,
  resolveTextCornerRadii,
  resolveTextFontPx,
  resolveTextPadding,
  scaleDesignPx,
  scaledTextCornerRadii,
  scaledTextPadding,
} from "@video-studio/core";
import { getWallpaperByIndex } from "@/lib/openvid/wallpaper.catalog";
import { resolveZoomVisualAt } from "@/lib/openvid/zoom";
import { withStudioMediaToken } from "@/lib/media-url";

export type DrawMediaLayer = {
  source: CanvasImageSource;
  naturalW: number;
  naturalH: number;
  clipVisual?: ResolvedClipVisual | null;
  /** Per-clip CSS filter (excluding look grade). */
  clipFilter?: string;
  opacityMul?: number;
};

export type DrawFrameInput = {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** @deprecated Prefer `layers`. Kept for single-source callers. */
  video?: HTMLVideoElement | null;
  studio: StudioExtras;
  timeSec: number;
  images: Map<string, HTMLImageElement>;
  filterCss?: string;
  /** When set, composites 3D bake instead of 2D chrome+video. */
  mockup3dCanvas?: HTMLCanvasElement | null;
  /** Resolved clip transform/opacity at timeSec (with legacy `video`). */
  clipVisual?: ResolvedClipVisual | null;
  /** Bottom→top media layers (video/image). */
  layers?: DrawMediaLayer[];
  /** Full project duration for canvas element bounds. */
  compositionDurationSec?: number;
};

function parseAspect(ratio: string): number {
  const [a, b] = ratio.split(":").map(Number);
  if (!a || !b) return 16 / 9;
  return a / b;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSvgShape(
  ctx: CanvasRenderingContext2D,
  svgId: string,
  color: string,
  w: number,
  h: number,
) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.06);
  const cx = w / 2;
  const cy = h / 2;
  switch (svgId) {
    case "circle":
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * 0.45, h * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "triangle":
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.08);
      ctx.lineTo(w * 0.92, h * 0.92);
      ctx.lineTo(w * 0.08, h * 0.92);
      ctx.closePath();
      ctx.fill();
      break;
    case "star": {
      ctx.beginPath();
      const outer = Math.min(w, h) * 0.45;
      const inner = Math.min(w, h) * 0.18;
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? outer : inner;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "heart":
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.35);
      ctx.bezierCurveTo(cx, h * 0.1, w * 0.05, h * 0.1, w * 0.05, h * 0.4);
      ctx.bezierCurveTo(w * 0.05, h * 0.65, cx, h * 0.85, cx, h * 0.95);
      ctx.bezierCurveTo(cx, h * 0.85, w * 0.95, h * 0.65, w * 0.95, h * 0.4);
      ctx.bezierCurveTo(w * 0.95, h * 0.1, cx, h * 0.1, cx, h * 0.35);
      ctx.fill();
      break;
    case "hexagon":
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const x = cx + Math.cos(a) * w * 0.42;
        const y = cy + Math.sin(a) * h * 0.42;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case "arrow-right":
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.35);
      ctx.lineTo(w * 0.55, h * 0.35);
      ctx.lineTo(w * 0.55, h * 0.15);
      ctx.lineTo(w * 0.9, h * 0.5);
      ctx.lineTo(w * 0.55, h * 0.85);
      ctx.lineTo(w * 0.55, h * 0.65);
      ctx.lineTo(w * 0.1, h * 0.65);
      ctx.closePath();
      ctx.fill();
      break;
    case "arrow-left":
      ctx.beginPath();
      ctx.moveTo(w * 0.9, h * 0.35);
      ctx.lineTo(w * 0.45, h * 0.35);
      ctx.lineTo(w * 0.45, h * 0.15);
      ctx.lineTo(w * 0.1, h * 0.5);
      ctx.lineTo(w * 0.45, h * 0.85);
      ctx.lineTo(w * 0.45, h * 0.65);
      ctx.lineTo(w * 0.9, h * 0.65);
      ctx.closePath();
      ctx.fill();
      break;
    case "arrow-double":
      ctx.fillRect(w * 0.2, h * 0.42, w * 0.6, h * 0.16);
      ctx.beginPath();
      ctx.moveTo(w * 0.05, cy);
      ctx.lineTo(w * 0.25, h * 0.25);
      ctx.lineTo(w * 0.25, h * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.95, cy);
      ctx.lineTo(w * 0.75, h * 0.25);
      ctx.lineTo(w * 0.75, h * 0.75);
      ctx.closePath();
      ctx.fill();
      break;
    default:
      ctx.fillRect(0, 0, w, h);
  }
}

function drawChromeBar(
  ctx: CanvasRenderingContext2D,
  mockupId: string,
  x: number,
  y: number,
  w: number,
  barH: number,
) {
  if (mockupId === "macos") {
    ctx.fillStyle = "#e8e8e8";
    ctx.fillRect(x, y, w, barH);
    const colors = ["#ff5f57", "#febc2e", "#28c840"];
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x + 14 + i * 14, y + barH / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (mockupId === "chrome") {
    ctx.fillStyle = "#35363a";
    ctx.fillRect(x, y, w, barH);
    ctx.fillStyle = "#202124";
    roundRectPath(ctx, x + 40, y + 6, w - 56, barH - 12, 10);
    ctx.fill();
  } else if (mockupId === "vscode") {
    ctx.fillStyle = "#323233";
    ctx.fillRect(x, y, w, barH);
    ctx.fillStyle = "#cccccc";
    ctx.font = `${Math.max(10, barH * 0.45)}px sans-serif`;
    ctx.fillText("editor.tsx", x + 12, y + barH * 0.7);
  }
}

function drawElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  frameX: number,
  frameY: number,
  frameW: number,
  frameH: number,
  images: Map<string, HTMLImageElement>,
) {
  const x = frameX + (el.x / 100) * frameW;
  const y = frameY + (el.y / 100) * frameH;
  const w = (el.width / 100) * frameW;
  const h = (el.height / 100) * frameH;
  ctx.save();
  ctx.globalAlpha = el.opacity;
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((el.rotation * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);
  if (el.type === "image") {
    const img = images.get(el.imagePath);
    if (img) ctx.drawImage(img, 0, 0, w, h);
  } else if (el.type === "svg") {
    drawSvgShape(ctx, el.svgId, el.color ?? "#fff", w, h);
  } else {
    const fontPx = resolveTextFontPx(el.fontSize, frameH);
    const weight =
      el.fontWeight === "bold"
        ? "700"
        : el.fontWeight === "medium"
          ? "500"
          : "400";
    ctx.font = `${weight} ${fontPx}px ${el.fontFamily}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    const lines = String(el.content ?? "").split("\n");
    const lineH = fontPx * 1.15;
    let contentW = 0;
    for (const line of lines) {
      contentW = Math.max(contentW, ctx.measureText(line).width);
    }
    const contentH = Math.max(lineH, lines.length * lineH);

    const pad = resolveTextPadding(el.padding);
    const fit = resolveTextBackgroundFit(el.backgroundFit);
    const bgRect = computeTextBackgroundRect({
      boxW: w,
      boxH: h,
      contentW,
      contentH,
      padding: pad,
      fit,
      frameHeightPx: frameH,
    });

    if (el.background) {
      const radii = scaledTextCornerRadii(
        resolveTextCornerRadii(el.borderRadius),
        frameH,
      );
      pathRoundedRect(
        ctx,
        bgRect.x,
        bgRect.y,
        bgRect.w,
        bgRect.h,
        radii,
      );
      if (el.background.kind === "solid") {
        ctx.fillStyle = hexWithOpacity(
          el.background.color,
          el.background.opacity,
        );
      } else {
        const ep = linearGradientEndpoints(
          bgRect.x,
          bgRect.y,
          bgRect.w,
          bgRect.h,
          el.background.angleDeg,
        );
        const g = ctx.createLinearGradient(ep.x0, ep.y0, ep.x1, ep.y1);
        g.addColorStop(
          0,
          hexWithOpacity(el.background.colorA, el.background.opacity),
        );
        g.addColorStop(
          1,
          hexWithOpacity(el.background.colorB, el.background.opacity),
        );
        ctx.fillStyle = g;
      }
      ctx.fill();
    }

    const padPx = scaledTextPadding(pad, frameH);
    const textX = fit === "fill" ? padPx.left : padPx.left;
    const textY = fit === "fill" ? padPx.top : padPx.top;
    const maxTextW =
      fit === "fill"
        ? Math.max(0, w - padPx.left - padPx.right)
        : Math.max(0, bgRect.w - padPx.left - padPx.right);

    ctx.fillStyle = el.color;
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
    lines.forEach((line, i) => {
      ctx.fillText(line, textX, textY + i * lineH, maxTextW || undefined);
    });
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }
  ctx.restore();
}

/** Composites look + video layers + mockup chrome + zoom + canvas elements onto ctx. */
export function drawStudioFrame(input: DrawFrameInput): void {
  const {
    ctx,
    width,
    height,
    video,
    studio,
    timeSec,
    images,
    filterCss,
    mockup3dCanvas,
    clipVisual,
  } = input;
  const look = resolveLookAt(studio, timeSec);
  const pad = Math.max(0, scaleDesignPx(look.padding, height));
  // Prefer the actual canvas aspect (export/preview size). Fall back to look
  // aspect only when the canvas is square-ish garbage (shouldn't happen).
  const canvasAspect = width / Math.max(1, height);
  const lookAspect = parseAspect(look.aspectRatio);
  const aspect =
    Number.isFinite(canvasAspect) && canvasAspect > 0.05
      ? canvasAspect
      : lookAspect;
  let contentW = width - pad * 2;
  let contentH = contentW / aspect;
  if (contentH > height - pad * 2) {
    contentH = height - pad * 2;
    contentW = contentH * aspect;
  }
  const contentX = (width - contentW) / 2;
  const contentY = (height - contentH) / 2;

  ctx.clearRect(0, 0, width, height);

  // Background
  if (look.backgroundKind === "wallpaper" && look.wallpaperIndex != null) {
    const wall = getWallpaperByIndex(look.wallpaperIndex);
    const img = wall ? images.get(wall.fullUrl) : undefined;
    if (img) {
      const scale = Math.max(width / img.width, height / img.height);
      const iw = img.width * scale;
      const ih = img.height * scale;
      ctx.drawImage(img, (width - iw) / 2, (height - ih) / 2, iw, ih);
    } else {
      ctx.fillStyle = look.backgroundColor || "#111";
      ctx.fillRect(0, 0, width, height);
    }
  } else if (look.backgroundKind === "color") {
    ctx.fillStyle = look.backgroundColor || "#111";
    ctx.fillRect(0, 0, width, height);
  } else if (look.backgroundKind === "image" && look.backgroundImageUrl) {
    const img = images.get(look.backgroundImageUrl);
    if (img) ctx.drawImage(img, 0, 0, width, height);
    else {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
  }

  if (look.blur > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(0.35, look.blur / 100)})`;
    ctx.fillRect(0, 0, width, height);
  }

  const use3d = Boolean(mockup3dCanvas && studio.mockup.mockup3dDevice);
  const mockupId = use3d ? "none" : studio.mockup.mockup2dId;
  const kind = mockupChromeKind(mockupId);
  const isPhone = kind === "phone";
  const has2d = kind !== "none";
  const metrics = resolveMockupMetrics(contentW, contentH, kind);
  const bezel = metrics.bezel;
  const bodyX = contentX;
  const bodyY = contentY;
  const bodyW = contentW;
  const bodyH = contentH;
  const screenX = contentX + bezel;
  const screenY = contentY + bezel;
  const screenW = contentW - bezel * 2;
  const screenH = contentH - bezel * 2;

  const chromeH = metrics.chromeH;
  const videoAreaY = screenY + chromeH;
  const videoAreaH = screenH - chromeH;

  const zoom = resolveZoomVisualAt(studio, timeSec, true);

  const mediaLayers: DrawMediaLayer[] =
    input.layers ??
    (video
      ? [
          {
            source: video,
            naturalW: video.videoWidth || 16,
            naturalH: video.videoHeight || 9,
            clipVisual: clipVisual ?? null,
          },
        ]
      : []);

  ctx.save();
  const shadowDesign = look.shadow || (has2d ? 28 : 0);
  const shadowScaled = scaleDesignPx(shadowDesign, contentH);
  if (look.shadow > 0 || has2d) {
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = shadowScaled;
    ctx.shadowOffsetY = shadowScaled / 2;
  }

  const bodyRadius = has2d
    ? metrics.radius
    : scaleDesignPx(look.cornerRadius || 10, contentH);

  if (has2d && !use3d) {
    roundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, bodyRadius);
    ctx.fillStyle =
      mockupId === "macos"
        ? "#e8e8e8"
        : mockupId === "chrome"
          ? "#202124"
          : mockupId === "outline"
            ? "#f5f5f5"
            : mockupId === "vscode"
              ? "#1e1e1e"
              : "#0a0a0a";
    ctx.fill();
    ctx.shadowColor = "transparent";
  } else {
    roundRectPath(
      ctx,
      contentX,
      contentY,
      contentW,
      contentH,
      scaleDesignPx(look.cornerRadius || 8, contentH),
    );
    ctx.fillStyle = use3d ? "transparent" : "#111";
    if (!use3d) ctx.fill();
    ctx.shadowColor = "transparent";
  }

  // Clip to screen area (inside bezel)
  const screenRadius = Math.max(0, bodyRadius - bezel * 0.5);
  if (has2d && !use3d) {
    roundRectPath(ctx, screenX, screenY, screenW, screenH, screenRadius);
    ctx.clip();
  } else {
    roundRectPath(
      ctx,
      contentX,
      contentY,
      contentW,
      contentH,
      scaleDesignPx(look.cornerRadius || 8, contentH),
    );
    ctx.clip();
  }

  if (use3d && mockup3dCanvas) {
    ctx.save();
    if (zoom) {
      const ox = contentX + (zoom.focusX / 100) * contentW;
      const oy = contentY + (zoom.focusY / 100) * contentH;
      ctx.translate(ox, oy);
      ctx.scale(zoom.scale, zoom.scale);
      ctx.translate(-ox, -oy);
    }
    const sw = mockup3dCanvas.width;
    const sh = mockup3dCanvas.height;
    const scale = Math.min(contentW / sw, contentH / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = contentX + (contentW - dw) / 2;
    const dy = contentY + (contentH - dh) / 2;
    ctx.drawImage(mockup3dCanvas, dx, dy, dw, dh);
    drawCanvasElements(
      ctx,
      studio,
      timeSec,
      input.compositionDurationSec,
      contentX,
      contentY,
      contentW,
      contentH,
      images,
    );
    ctx.restore();
  } else {
    if (chromeH > 0) {
      drawChromeBar(ctx, mockupId, screenX, screenY, screenW, chromeH);
    }

    if (isPhone) {
      ctx.fillStyle = "#000";
      roundRectPath(
        ctx,
        screenX + (screenW - metrics.notchW) / 2,
        screenY + Math.max(metrics.notchH * 0.35, bezel * 0.25),
        metrics.notchW,
        metrics.notchH,
        metrics.notchH / 2,
      );
      ctx.fill();
    }

    ctx.save();
    if (zoom) {
      const ox = contentX + (zoom.focusX / 100) * contentW;
      const oy = contentY + (zoom.focusY / 100) * contentH;
      ctx.translate(ox, oy);
      ctx.scale(zoom.scale, zoom.scale);
      if (zoom.rotateX || zoom.rotateY) {
        const skewX = (zoom.rotateY / 45) * 0.15;
        const skewY = (zoom.rotateX / 45) * 0.15;
        ctx.transform(1, skewY, skewX, 1, 0, 0);
      }
      ctx.translate(-ox, -oy);
    }

    const gradeFilter =
      filterCss ??
      `brightness(${1 + look.colorGrade.brightness}) contrast(${look.colorGrade.contrast}) saturate(${look.colorGrade.saturation})`;

    for (const layer of mediaLayers) {
      drawMediaLayer(
        ctx,
        layer,
        screenX,
        videoAreaY,
        screenW,
        videoAreaH,
        gradeFilter,
      );
    }

    drawCanvasElements(
      ctx,
      studio,
      timeSec,
      input.compositionDurationSec,
      contentX,
      contentY,
      contentW,
      contentH,
      images,
    );
    ctx.restore();
  }

  ctx.restore();
}

function drawCanvasElements(
  ctx: CanvasRenderingContext2D,
  studio: StudioExtras,
  timeSec: number,
  compositionDurationSec: number | undefined,
  frameX: number,
  frameY: number,
  frameW: number,
  frameH: number,
  images: Map<string, HTMLImageElement>,
) {
  const durationHint =
    compositionDurationSec ??
    studio.canvasElements.reduce((max, el) => {
      const start = el.start ?? 0;
      const dur = el.duration ?? 10;
      return Math.max(max, start + dur);
    }, timeSec + 1);
  const els = [...studio.canvasElements]
    .filter((e) => e.visible !== false)
    .sort((a, b) => a.zIndex - b.zIndex);
  for (const el of els) {
    const resolved = resolveCanvasElementAt(el, timeSec, durationHint);
    if (!resolved.active) continue;
    drawElement(ctx, resolved, frameX, frameY, frameW, frameH, images);
  }
}

function drawMediaLayer(
  ctx: CanvasRenderingContext2D,
  layer: DrawMediaLayer,
  contentX: number,
  videoAreaY: number,
  contentW: number,
  videoAreaH: number,
  gradeFilter: string,
) {
  const vw = Math.max(1, layer.naturalW || 16);
  const vh = Math.max(1, layer.naturalH || 9);
  const fit = Math.min(contentW / vw, videoAreaH / vh);
  const dw = vw * fit;
  const dh = vh * fit;
  const dx = contentX + (contentW - dw) / 2;
  const dy = videoAreaY + (videoAreaH - dh) / 2;
  const source = layer.source;
  const clipVisual = layer.clipVisual;

  ctx.save();
  const cx = dx + dw / 2;
  const cy = dy + dh / 2;
  if (clipVisual) {
    const { transform, opacity } = clipVisual;
    ctx.globalAlpha = Math.min(1, Math.max(0, opacity * (layer.opacityMul ?? 1)));
    ctx.translate(cx, cy);
    ctx.translate((transform.x / 100) * dw, (transform.y / 100) * dh);
    ctx.rotate((transform.rotation * Math.PI) / 180);
    ctx.scale(transform.scaleX, transform.scaleY);
    ctx.translate(-cx, -cy);
    // Match preview CSS `clip-path: inset(...)` on the fitted element —
    // clip the destination, don't reinterpret crop as a source rectangle
    // (that stretched a different framing than the editor).
    const c = transform.crop;
    if (
      c &&
      (c.x > 1e-4 ||
        c.y > 1e-4 ||
        c.w < 1 - 1e-4 ||
        c.h < 1 - 1e-4)
    ) {
      const insetL = c.x * dw;
      const insetT = c.y * dh;
      const insetR = Math.max(0, 1 - c.x - c.w) * dw;
      const insetB = Math.max(0, 1 - c.y - c.h) * dh;
      ctx.beginPath();
      ctx.rect(
        dx + insetL,
        dy + insetT,
        Math.max(1, dw - insetL - insetR),
        Math.max(1, dh - insetT - insetB),
      );
      ctx.clip();
    }
  }
  const clipFx = layer.clipFilter && layer.clipFilter !== "none" ? layer.clipFilter : "";
  ctx.filter = clipFx ? `${gradeFilter} ${clipFx}` : gradeFilter;
  ctx.drawImage(source, dx, dy, dw, dh);
  ctx.filter = "none";
  ctx.restore();
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`No se pudo cargar imagen: ${url}`));
    img.src = withStudioMediaToken(url);
  });
}

export async function preloadStudioImages(
  studio: StudioExtras,
): Promise<Map<string, HTMLImageElement>> {
  const urls = new Set<string>();
  if (studio.look.backgroundKind === "wallpaper" && studio.look.wallpaperIndex != null) {
    const wall = getWallpaperByIndex(studio.look.wallpaperIndex);
    if (wall) urls.add(wall.fullUrl);
  }
  if (studio.look.backgroundImageUrl) urls.add(studio.look.backgroundImageUrl);
  for (const el of studio.canvasElements) {
    if (el.type === "image") urls.add(el.imagePath);
  }
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    [...urls].map(async (url) => {
      try {
        map.set(url, await loadImage(url));
      } catch {
        /* skip missing */
      }
    }),
  );
  return map;
}

export function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    if ("requestVideoFrameCallback" in HTMLVideoElement.prototype) {
      (
        video as HTMLVideoElement & {
          requestVideoFrameCallback: (cb: () => void) => number;
        }
      ).requestVideoFrameCallback(finish);
      setTimeout(finish, 1500);
    } else {
      video.addEventListener("seeked", finish, { once: true });
      setTimeout(finish, 200);
    }
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
