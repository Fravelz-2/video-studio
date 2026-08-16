"use client";

import type { CSSProperties, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { getWallpaperByIndex } from "@/lib/openvid/wallpaper.catalog";
import { resolveZoomVisualAt } from "@/lib/openvid/zoom";
import { useCanvasDropLayer, catalogElementToCanvas } from "@/lib/drag-and-drop";
import { CanvasElementView } from "@/components/editor/CanvasElementView";
import {
  Mockup3DPreview,
  type Mockup3dStatus,
} from "@/components/editor/Mockup3DPreview";
import { withStudioMediaToken } from "@/lib/media-url";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  clipCropStyle,
  clipCssTransform,
  clipMaskCssStyle,
  clipMaskNeedsCanvas,
  compositionDuration,
  mockupChromeKind,
  resolveCanvasElementAt,
  resolveClipFx,
  resolveClipVisualAt,
  resolveMockup3dModelUrl,
  resolveMockupMetrics,
  scaleDesignPx,
  transitionCssStyle,
  transitionGeometry,
  type Clip,
  type ClipFxOverlay,
  type PlaybackTransition,
} from "@video-studio/core";
import { applyClipFxOverlays } from "@/lib/openvid/clip-fx-draw";

type OverlayPreviewItem = {
  clip: Clip;
  src: string | null;
  opacityMul?: number;
  transition?: PlaybackTransition;
};

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>;
  previewSrc: string | null;
  /** Still image when the active timeline clip is an image asset. */
  stillImageSrc?: string | null;
  /** Branding / overlay images composited above the primary media. */
  overlayItems?: OverlayPreviewItem[];
  filterCss: string;
  lookFilter?: string;
  fxOverlays?: ClipFxOverlay[];
  activeClip?: Clip | null;
  /** Extra opacity from crossfade-in. */
  opacityMul?: number;
  transition?: PlaybackTransition;
  emptyLabel?: string | null;
  muted?: boolean;
};

type FrameSpec = {
  shell: string;
  bodyColor: string;
  chrome: "bar-top" | "notch" | "none";
};

const FRAME_SPECS: Record<string, FrameSpec> = {
  none: {
    shell: "",
    bodyColor: "transparent",
    chrome: "none",
  },
  macos: {
    shell: "shadow-2xl",
    bodyColor: "#e8e8e8",
    chrome: "bar-top",
  },
  chrome: {
    shell: "shadow-xl",
    bodyColor: "#202124",
    chrome: "bar-top",
  },
  outline: {
    shell: "shadow-lg",
    bodyColor: "#ffffff",
    chrome: "none",
  },
  "iphone-slim": {
    shell: "shadow-2xl",
    bodyColor: "#0a0a0a",
    chrome: "notch",
  },
  "s24-ultra": {
    shell: "shadow-2xl",
    bodyColor: "#121212",
    chrome: "notch",
  },
  vscode: {
    shell: "shadow-xl",
    bodyColor: "#1e1e1e",
    chrome: "bar-top",
  },
};

function FrameChrome({
  id,
  chromeH,
  notchW,
  notchH,
}: {
  id: string;
  chromeH: number;
  notchW: number;
  notchH: number;
}) {
  const dot = Math.max(4, chromeH * 0.28);
  if (id === "macos") {
    return (
      <div
        className="flex shrink-0 items-center gap-[0.35em] bg-[#e8e8e8] px-[0.6em]"
        style={{ height: chromeH, fontSize: chromeH * 0.45 }}
      >
        <span
          className="rounded-full bg-[#ff5f57]"
          style={{ width: dot, height: dot }}
        />
        <span
          className="rounded-full bg-[#febc2e]"
          style={{ width: dot, height: dot }}
        />
        <span
          className="rounded-full bg-[#28c840]"
          style={{ width: dot, height: dot }}
        />
        <span className="ml-[0.4em] flex-1 truncate rounded bg-white/70 px-[0.5em] py-[0.15em] text-center text-black/50">
          Window
        </span>
      </div>
    );
  }
  if (id === "chrome") {
    return (
      <div
        className="flex shrink-0 items-center gap-[0.4em] bg-[#35363a] px-[0.5em]"
        style={{ height: chromeH, fontSize: chromeH * 0.4 }}
      >
        <div className="flex gap-[0.25em]">
          <span
            className="rounded-full bg-[#5f6368]"
            style={{ width: dot * 0.7, height: dot * 0.7 }}
          />
          <span
            className="rounded-full bg-[#5f6368]"
            style={{ width: dot * 0.7, height: dot * 0.7 }}
          />
        </div>
        <div className="flex-1 truncate rounded-full bg-[#202124] px-[0.75em] py-[0.2em] text-[#9aa0a6]">
          https://
        </div>
      </div>
    );
  }
  if (id === "vscode") {
    return (
      <div
        className="flex shrink-0 items-center gap-[0.4em] bg-[#323233] px-[0.5em] text-[#cccccc]"
        style={{ height: chromeH, fontSize: chromeH * 0.4 }}
      >
        <span>Explorer</span>
        <span className="text-[#858585]">·</span>
        <span>editor.tsx</span>
      </div>
    );
  }
  if (id === "iphone-slim" || id === "s24-ultra") {
    return (
      <div
        className="pointer-events-none absolute inset-x-0 z-10 flex justify-center"
        style={{ top: notchH * 0.35 }}
      >
        <div
          className="rounded-full bg-black"
          style={{ width: notchW, height: notchH }}
        />
      </div>
    );
  }
  return null;
}

function projectAspectCss(
  lookAspect: string,
  width: number,
  height: number,
): string {
  if (width > 0 && height > 0) return `${width} / ${height}`;
  return lookAspect.replace(":", " / ") || "16 / 9";
}

/** Fit composition into the preview pane without breaking aspect-ratio. */
function previewFrameSize(
  width: number,
  height: number,
  lookAspect: string,
  hasMockup2d: boolean,
): CSSProperties {
  const hasPx = width > 0 && height > 0;
  const w = hasPx ? width : 16;
  const h = hasPx ? height : 9;
  const portrait = h > w;
  const aspectRatio = hasPx
    ? `${w} / ${h}`
    : projectAspectCss(lookAspect, 0, 0);

  if (portrait) {
    return {
      height: "100%",
      width: "auto",
      maxWidth: "100%",
      maxHeight: "100%",
      aspectRatio,
    };
  }

  return {
    width: hasMockup2d ? "min(100%, 96%)" : "100%",
    height: "auto",
    maxWidth: "100%",
    maxHeight: "100%",
    aspectRatio,
  };
}

export function VideoCanvas({
  videoRef,
  previewSrc,
  stillImageSrc = null,
  overlayItems = [],
  filterCss,
  lookFilter = "none",
  fxOverlays = [],
  activeClip = null,
  opacityMul = 1,
  transition,
  emptyLabel = null,
  muted = true,
}: Props) {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const addCanvasElement = useProjectStore((s) => s.addCanvasElement);
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const studio = getStudio(project);
  const look = studio.look;
  const layerRef = useRef<HTMLDivElement>(null);
  const compositionRef = useRef<HTMLDivElement>(null);
  const [compSize, setCompSize] = useState({ w: 0, h: 0 });
  const [mockup3dStatus, setMockup3dStatus] =
    useState<Mockup3dStatus>("loading");
  const [mockup3dError, setMockup3dError] = useState<string | null>(null);
  const mockup3dDevice = studio.mockup.mockup3dDevice;

  useEffect(() => {
    const el = compositionRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!cr) return;
      setCompSize({
        w: Math.max(1, Math.round(cr.width)),
        h: Math.max(1, Math.round(cr.height)),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onMockup3dStatus = useCallback(
    (status: Mockup3dStatus, message?: string) => {
      setMockup3dStatus(status);
      setMockup3dError(status === "error" ? message ?? "Error mockup 3D" : null);
    },
    [],
  );

  useCanvasDropLayer(layerRef, {
    onDragStart: (id) => {
      beginGesture();
      selectCanvasElement(id);
    },
    onMove: (id, x, y) => {
      updateCanvasElement(id, { x, y });
    },
    onDragEnd: () => {
      endGesture();
    },
    onCatalogDrop: (data, x, y) => {
      const el = catalogElementToCanvas(data, {
        start: playhead,
        x,
        y,
        zIndex: studio.canvasElements.length + 1,
      });
      addCanvasElement(el);
    },
  });

  const clipVisual = activeClip
    ? resolveClipVisualAt(activeClip, playhead)
    : null;
  const primaryGeo = transition
    ? transitionGeometry(
        transition.type,
        transition.direction,
        transition.progress,
        transition.role,
      )
    : null;
  const primaryGeoCss = primaryGeo ? transitionCssStyle(primaryGeo) : {};
  const maskCss =
    clipVisual?.mask && !clipMaskNeedsCanvas(clipVisual.mask)
      ? clipMaskCssStyle(clipVisual.mask)
      : {};
  const clipStyle: CSSProperties = clipVisual
    ? {
        transform: [clipCssTransform(clipVisual.transform), primaryGeoCss.transform]
          .filter(Boolean)
          .join(" "),
        opacity:
          clipVisual.opacity *
          opacityMul *
          (primaryGeoCss.opacity ?? primaryGeo?.opacity ?? 1),
        transformOrigin: "center center",
        ...(primaryGeoCss.clipPath
          ? { clipPath: primaryGeoCss.clipPath }
          : maskCss.clipPath
            ? { clipPath: maskCss.clipPath }
            : clipCropStyle(clipVisual.transform)),
      }
    : {};

  const wallpaper =
    look.wallpaperIndex != null
      ? getWallpaperByIndex(look.wallpaperIndex)
      : undefined;

  const zoomState = resolveZoomVisualAt(studio, playhead, true);
  const compositionDur = compositionDuration(project);

  const bgStyle: CSSProperties =
    look.backgroundKind === "wallpaper" && wallpaper
      ? {
          backgroundImage: `url(${wallpaper.fullUrl})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : look.backgroundKind === "image" && look.backgroundImageUrl
        ? {
            backgroundImage: `url(${withStudioMediaToken(look.backgroundImageUrl)})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }
      : look.backgroundKind === "color"
        ? { backgroundColor: look.backgroundColor }
        : { backgroundColor: "#000" };

  const show3d = Boolean(studio.mockup.mockup3dDevice);
  const mockup3dModelUrlRaw = resolveMockup3dModelUrl(studio.mockup);
  const mockup3dModelUrl = mockup3dModelUrlRaw
    ? withStudioMediaToken(mockup3dModelUrlRaw)
    : null;
  const frameId = show3d ? "none" : studio.mockup.mockup2dId;
  const frame = FRAME_SPECS[frameId] ?? FRAME_SPECS.none;
  const hasMockup2d = frameId !== "none";
  const hideHtmlVideo = show3d && mockup3dStatus === "ready";
  const frameSize = previewFrameSize(
    project?.width ?? 0,
    project?.height ?? 0,
    look.aspectRatio,
    hasMockup2d,
  );
  const fallbackW = project?.width ?? 1920;
  const fallbackH = project?.height ?? 1080;
  const liveW = compSize.w || fallbackW;
  const liveH = compSize.h || fallbackH;
  const kind = mockupChromeKind(frameId);
  const metrics = resolveMockupMetrics(liveW, liveH, kind);
  const padPx = scaleDesignPx(look.padding, liveH);
  const blurPx = scaleDesignPx(look.blur / 20, liveH);
  const shadowPx = scaleDesignPx(look.shadow || 0, liveH);
  const cornerPx = scaleDesignPx(look.cornerRadius || 0, liveH);
  const innerRadius = hasMockup2d
    ? Math.max(0, metrics.radius - metrics.bezel * 0.35)
    : cornerPx || undefined;

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1a1a1a]">
      <div
        ref={compositionRef}
        data-composition-root
        className={`relative flex flex-col ${frame.shell}`}
        style={{
          ...frameSize,
          ["--comp-w" as string]: `${liveW}px`,
          ["--comp-h" as string]: `${liveH}px`,
          containerType: "size",
          padding: hasMockup2d ? metrics.bezel : 0,
          backgroundColor: hasMockup2d ? frame.bodyColor : "transparent",
          borderRadius: hasMockup2d ? metrics.radius : undefined,
          boxShadow: hasMockup2d
            ? shadowPx
              ? `0 ${shadowPx / 2}px ${shadowPx}px rgba(0,0,0,0.55)`
              : `0 ${metrics.bezel * 0.4}px ${metrics.bezel * 1.2}px rgba(0,0,0,0.45)`
            : undefined,
          transform: zoomState
            ? `perspective(${scaleDesignPx(zoomState.perspective || 800, liveH)}px) scale(${zoomState.scale}) rotateX(${zoomState.rotateX}deg) rotateY(${zoomState.rotateY}deg)`
            : undefined,
          transformOrigin: zoomState
            ? `${zoomState.focusX}% ${zoomState.focusY}%`
            : "center",
        }}
      >
        {frame.chrome === "bar-top" ? (
          <FrameChrome
            id={frameId}
            chromeH={metrics.chromeH}
            notchW={metrics.notchW}
            notchH={metrics.notchH}
          />
        ) : null}
        <div
          className="relative min-h-0 flex-1 overflow-hidden"
          style={{
            ...bgStyle,
            padding: padPx,
            filter: look.blur ? `blur(${blurPx}px)` : undefined,
            borderRadius: innerRadius,
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)",
          }}
        >
          {frame.chrome === "notch" ? (
            <FrameChrome
              id={frameId}
              chromeH={metrics.chromeH}
              notchW={metrics.notchW}
              notchH={metrics.notchH}
            />
          ) : null}
          {previewSrc ? (
            <video
              ref={videoRef}
              key={previewSrc}
              src={previewSrc}
              playsInline
              preload="metadata"
              className={`h-full w-full object-contain ${hideHtmlVideo ? "opacity-0" : ""}`}
              style={{
                filter: filterCss,
                backgroundColor: "#000",
                ...clipStyle,
              }}
              muted={muted}
            />
          ) : stillImageSrc ? (
            <Image
              src={stillImageSrc}
              alt=""
              fill
              sizes="100vw"
              unoptimized
              className="object-contain"
              style={{
                filter: filterCss,
                backgroundColor: "#000",
                ...clipStyle,
              }}
              draggable={false}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-sm text-white/50">
              <span>{emptyLabel ?? "Sin media en el playhead"}</span>
              <span className="text-base text-white/35">
                Arrastra un vídeo a la timeline
              </span>
            </div>
          )}

          {overlayItems.map(({ clip, src, opacityMul: ovMul = 1, transition: ovTr }) => {
            if (!src) return null;
            const visual = resolveClipVisualAt(clip, playhead);
            const fx = resolveClipFx(clip);
            const geo = ovTr
              ? transitionGeometry(
                  ovTr.type,
                  ovTr.direction,
                  ovTr.progress,
                  ovTr.role,
                )
              : null;
            const geoCss = geo ? transitionCssStyle(geo) : {};
            const overlayFilter =
              fx.cssFilter !== "none"
                ? `${lookFilter} ${fx.cssFilter}`
                : lookFilter !== "none"
                  ? lookFilter
                  : undefined;
            return (
              <div
                key={clip.id}
                className="pointer-events-none absolute inset-0"
              >
                <Image
                  src={src}
                  alt=""
                  fill
                  sizes="100vw"
                  unoptimized
                  className="m-auto max-h-full max-w-full object-contain"
                  style={{
                    opacity:
                      visual.opacity *
                      ovMul *
                      (geoCss.opacity ?? geo?.opacity ?? 1),
                    transform: [clipCssTransform(visual.transform), geoCss.transform]
                      .filter(Boolean)
                      .join(" "),
                    transformOrigin: "center center",
                    filter: overlayFilter,
                    ...(geoCss.clipPath
                      ? { clipPath: geoCss.clipPath }
                      : clipCropStyle(visual.transform)),
                  }}
                  draggable={false}
                />
                {fx.overlays.length ? (
                  <ClipFxOverlayCanvas overlays={fx.overlays} />
                ) : null}
              </div>
            );
          })}
          {fxOverlays.length ? (
            <ClipFxOverlayCanvas overlays={fxOverlays} sourceRef={videoRef} />
          ) : null}

          {show3d && mockup3dDevice && mockup3dModelUrl ? (
            <Mockup3DPreview
              key={`${mockup3dDevice}:${mockup3dModelUrl}`}
              deviceId={mockup3dDevice}
              modelUrl={mockup3dModelUrl}
              videoRef={videoRef}
              pose={studio.mockup.pose}
              onStatus={onMockup3dStatus}
            />
          ) : null}

          {show3d && mockup3dStatus === "loading" ? (
            <div
              className="pointer-events-none absolute inset-0 z-[2] flex items-end justify-center bg-black/20 p-3"
              role="status"
              aria-live="polite"
              aria-label="Cargando mockup 3D"
            >
              <span
                aria-hidden
                className="h-2 w-40 animate-pulse rounded-full bg-white/30"
              />
            </div>
          ) : null}
          {show3d && mockup3dError ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[2] flex justify-center">
              <span className="rounded bg-red-950/80 px-2 py-1 text-xs text-red-200">
                {mockup3dError}
              </span>
            </div>
          ) : null}

          <div
            ref={layerRef}
            data-canvas-layer
            className="pointer-events-none absolute inset-0"
          >
            {[...studio.canvasElements]
              .flatMap((e) => {
                if (e.visible === false) return [];
                const resolved = resolveCanvasElementAt(
                  e,
                  playhead,
                  compositionDur,
                );
                return resolved.active ? [resolved] : [];
              })
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((el) => (
                <CanvasElementView
                  key={el.id}
                  el={el}
                  selected={studio.selectedElementId === el.id}
                  onSelect={() => selectCanvasElement(el.id)}
                />
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ClipFxOverlayCanvas({
  overlays,
  sourceRef,
}: {
  overlays: ClipFxOverlay[];
  sourceRef?: RefObject<HTMLVideoElement | null>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !overlays.length) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const needsRaf = overlays.some((o) => o.kind === "glow");

    const draw = () => {
      const w = Math.max(1, parent.clientWidth);
      const h = Math.max(1, parent.clientHeight);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      const source =
        sourceRef?.current && sourceRef.current.readyState >= 2
          ? sourceRef.current
          : undefined;
      applyClipFxOverlays(ctx, { x: 0, y: 0, w, h }, overlays, source);
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(parent);
    let raf = 0;
    const tick = () => {
      draw();
      raf = requestAnimationFrame(tick);
    };
    if (needsRaf) raf = requestAnimationFrame(tick);
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [overlays, sourceRef]);

  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden
    />
  );
}
