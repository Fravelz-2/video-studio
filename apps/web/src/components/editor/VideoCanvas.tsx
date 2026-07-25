"use client";

import type { CSSProperties, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getWallpaperByIndex } from "@/lib/openvid/wallpaper.catalog";
import { resolveZoomVisualAt } from "@/lib/openvid/zoom";
import { useCanvasDropLayer, catalogElementToCanvas } from "@/lib/drag-and-drop";
import { CanvasElementView } from "@/components/editor/CanvasElementView";
import {
  Mockup3DPreview,
  type Mockup3dStatus,
} from "@/components/editor/Mockup3DPreview";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  clipCropStyle,
  clipCssTransform,
  compositionDuration,
  resolveCanvasElementAt,
  resolveClipVisualAt,
  resolveMockup3dModelUrl,
  type Clip,
} from "@video-studio/core";

type OverlayPreviewItem = {
  clip: Clip;
  src: string | null;
};

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>;
  previewSrc: string | null;
  /** Still image when the active timeline clip is an image asset. */
  stillImageSrc?: string | null;
  /** Branding / overlay images composited above the primary media. */
  overlayItems?: OverlayPreviewItem[];
  filterCss: string;
  activeClip?: Clip | null;
  emptyLabel?: string | null;
  muted?: boolean;
};

type FrameSpec = {
  shell: string;
  bezelPx: number;
  radius: string;
  bodyColor: string;
  chrome: "bar-top" | "notch" | "none";
};

const FRAME_SPECS: Record<string, FrameSpec> = {
  none: {
    shell: "",
    bezelPx: 0,
    radius: "0",
    bodyColor: "transparent",
    chrome: "none",
  },
  macos: {
    shell: "shadow-2xl",
    bezelPx: 10,
    radius: "12px",
    bodyColor: "#e8e8e8",
    chrome: "bar-top",
  },
  chrome: {
    shell: "shadow-xl",
    bezelPx: 8,
    radius: "10px",
    bodyColor: "#202124",
    chrome: "bar-top",
  },
  outline: {
    shell: "shadow-lg",
    bezelPx: 6,
    radius: "18px",
    bodyColor: "#ffffff",
    chrome: "none",
  },
  "iphone-slim": {
    shell: "shadow-2xl",
    bezelPx: 14,
    radius: "2.25rem",
    bodyColor: "#0a0a0a",
    chrome: "notch",
  },
  "s24-ultra": {
    shell: "shadow-2xl",
    bezelPx: 12,
    radius: "1.75rem",
    bodyColor: "#121212",
    chrome: "notch",
  },
  vscode: {
    shell: "shadow-xl",
    bezelPx: 8,
    radius: "8px",
    bodyColor: "#1e1e1e",
    chrome: "bar-top",
  },
};

function FrameChrome({ id }: { id: string }) {
  if (id === "macos") {
    return (
      <div className="flex h-7 shrink-0 items-center gap-1.5 bg-[#e8e8e8] px-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 flex-1 truncate rounded bg-white/70 px-2 py-0.5 text-center text-base text-black/50">
          Window
        </span>
      </div>
    );
  }
  if (id === "chrome") {
    return (
      <div className="flex h-8 shrink-0 items-center gap-2 bg-[#35363a] px-2">
        <div className="flex gap-1">
          <span className="h-2 w-2 rounded-full bg-[#5f6368]" />
          <span className="h-2 w-2 rounded-full bg-[#5f6368]" />
        </div>
        <div className="flex-1 truncate rounded-full bg-[#202124] px-3 py-1 text-base text-[#9aa0a6]">
          https://
        </div>
      </div>
    );
  }
  if (id === "vscode") {
    return (
      <div className="flex h-6 shrink-0 items-center gap-2 bg-[#323233] px-2 text-base text-[#cccccc]">
        <span>Explorer</span>
        <span className="text-[#858585]">·</span>
        <span>editor.tsx</span>
      </div>
    );
  }
  if (id === "iphone-slim" || id === "s24-ultra") {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-2.5 z-10 flex justify-center">
        <div className="h-5 w-[28%] max-w-[120px] rounded-full bg-black" />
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
  const maxW = hasMockup2d ? "min(92%, 860px)" : "min(100%, 920px)";

  if (portrait) {
    // Height-limited: width derives from aspect-ratio so 9:16 stays tall.
    return {
      height: "100%",
      width: "auto",
      maxWidth: "100%",
      maxHeight: "100%",
      aspectRatio,
    };
  }

  return {
    width: maxW,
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
  activeClip = null,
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
  const [mockup3dStatus, setMockup3dStatus] =
    useState<Mockup3dStatus>("loading");
  const [mockup3dError, setMockup3dError] = useState<string | null>(null);
  const mockup3dDevice = studio.mockup.mockup3dDevice;

  const onMockup3dStatus = useCallback(
    (status: Mockup3dStatus, message?: string) => {
      setMockup3dStatus(status);
      setMockup3dError(status === "error" ? message ?? "Error mockup 3D" : null);
    },
    [],
  );

  useEffect(() => {
    setMockup3dStatus("loading");
    setMockup3dError(null);
  }, [mockup3dDevice]);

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
  const clipStyle: CSSProperties = clipVisual
    ? {
        transform: clipCssTransform(clipVisual.transform),
        opacity: clipVisual.opacity,
        transformOrigin: "center center",
        ...clipCropStyle(clipVisual.transform),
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
            backgroundImage: `url(${look.backgroundImageUrl})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }
      : look.backgroundKind === "color"
        ? { backgroundColor: look.backgroundColor }
        : { backgroundColor: "#000" };

  const show3d = Boolean(studio.mockup.mockup3dDevice);
  const mockup3dModelUrl = resolveMockup3dModelUrl(studio.mockup);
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

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1a1a1a]">
      <div
        className={`relative flex flex-col ${frame.shell}`}
        style={{
          ...frameSize,
          padding: hasMockup2d ? frame.bezelPx : 0,
          backgroundColor: hasMockup2d ? frame.bodyColor : "transparent",
          borderRadius: hasMockup2d ? frame.radius : undefined,
          boxShadow: hasMockup2d
            ? look.shadow
              ? `0 ${look.shadow / 2}px ${look.shadow}px rgba(0,0,0,0.55)`
              : "0 18px 40px rgba(0,0,0,0.45)"
            : undefined,
          transform: zoomState
            ? `perspective(${zoomState.perspective || 800}px) scale(${zoomState.scale}) rotateX(${zoomState.rotateX}deg) rotateY(${zoomState.rotateY}deg)`
            : undefined,
          transformOrigin: zoomState
            ? `${zoomState.focusX}% ${zoomState.focusY}%`
            : "center",
        }}
      >
        {frame.chrome === "bar-top" ? <FrameChrome id={frameId} /> : null}
        <div
          className="relative min-h-0 flex-1 overflow-hidden"
          style={{
            ...bgStyle,
            padding: look.padding,
            filter: look.blur ? `blur(${look.blur / 20}px)` : undefined,
            borderRadius: hasMockup2d
              ? `calc(${frame.radius} - ${frame.bezelPx * 0.35}px)`
              : look.cornerRadius || undefined,
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)",
          }}
        >
          {frame.chrome === "notch" ? <FrameChrome id={frameId} /> : null}
          {previewSrc ? (
            <video
              ref={videoRef}
              key={previewSrc}
              src={previewSrc}
              playsInline
              preload="auto"
              className={`h-full w-full object-contain ${hideHtmlVideo ? "opacity-0" : ""}`}
              style={{
                filter: filterCss,
                backgroundColor: "#000",
                ...clipStyle,
              }}
              muted={muted}
            />
          ) : stillImageSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={stillImageSrc}
              alt=""
              className="h-full w-full object-contain"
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

          {overlayItems.map(({ clip, src }) => {
            if (!src) return null;
            const visual = resolveClipVisualAt(clip, playhead);
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={clip.id}
                src={src}
                alt=""
                className="pointer-events-none absolute inset-0 m-auto max-h-full max-w-full object-contain"
                style={{
                  opacity: visual.opacity,
                  transform: clipCssTransform(visual.transform),
                  transformOrigin: "center center",
                  ...clipCropStyle(visual.transform),
                }}
                draggable={false}
              />
            );
          })}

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
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[2] flex justify-center">
              <span className="rounded bg-black/70 px-2 py-1 text-xs text-white/80">
                Cargando mockup 3D…
              </span>
            </div>
          ) : null}
          {show3d && mockup3dError ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[2] flex justify-center">
              <span className="rounded bg-red-950/80 px-2 py-1 text-xs text-red-200">
                {mockup3dError}
              </span>
            </div>
          ) : null}

          <div ref={layerRef} className="pointer-events-none absolute inset-0">
            {[...studio.canvasElements]
              .filter((e) => e.visible !== false)
              .map((el) =>
                resolveCanvasElementAt(el, playhead, compositionDur),
              )
              .filter((el) => el.active)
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
