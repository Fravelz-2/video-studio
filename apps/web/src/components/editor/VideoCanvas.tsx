"use client";

import type { CSSProperties, RefObject } from "react";
import { useRef } from "react";
import { getWallpaperByIndex } from "@/lib/openvid/wallpaper.catalog";
import { resolveZoomVisualAt } from "@/lib/openvid/zoom";
import { useCanvasDropLayer, catalogElementToCanvas } from "@/lib/drag-and-drop";
import { CanvasElementView } from "@/components/editor/CanvasElementView";
import { Mockup3DPreview } from "@/components/editor/Mockup3DPreview";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  clipCropStyle,
  clipCssTransform,
  compositionDuration,
  resolveCanvasElementAt,
  resolveClipVisualAt,
  type Clip,
} from "@video-studio/core";

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>;
  previewSrc: string | null;
  /** Still image when the active timeline clip is an image asset. */
  stillImageSrc?: string | null;
  filterCss: string;
  activeClip?: Clip | null;
  emptyLabel?: string | null;
  muted?: boolean;
};

const FRAME_STYLES: Record<string, string> = {
  none: "",
  macos: "rounded-xl border border-[#cfcfcf] bg-[#e8e8e8] shadow-2xl",
  chrome: "rounded-lg border border-[#202124] bg-[#202124] shadow-xl",
  outline: "rounded-2xl border-4 border-white/80",
  "iphone-slim": "rounded-[2rem] border-[12px] border-black shadow-2xl",
  "s24-ultra": "rounded-[1.5rem] border-[10px] border-[#1a1a1a] shadow-2xl",
  vscode: "rounded-md border border-[#1e1e1e] bg-[#1e1e1e] shadow-xl",
};

function FrameChrome({ id }: { id: string }) {
  if (id === "macos") {
    return (
      <div className="flex h-7 items-center gap-1.5 bg-[#e8e8e8] px-3">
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
      <div className="flex h-8 items-center gap-2 bg-[#35363a] px-2">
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
      <div className="flex h-6 items-center gap-2 bg-[#323233] px-2 text-base text-[#cccccc]">
        <span>Explorer</span>
        <span className="text-[#858585]">·</span>
        <span>editor.tsx</span>
      </div>
    );
  }
  if (id === "iphone-slim" || id === "s24-ultra") {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center">
        <div className="h-4 w-20 rounded-full bg-black/80" />
      </div>
    );
  }
  return null;
}

export function VideoCanvas({
  videoRef,
  previewSrc,
  stillImageSrc = null,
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
      : look.backgroundKind === "color"
        ? { backgroundColor: look.backgroundColor }
        : { backgroundColor: "#000" };

  const frameId = studio.mockup.mockup3dDevice
    ? "none"
    : studio.mockup.mockup2dId;
  const frameClass = FRAME_STYLES[frameId] ?? "";
  const hasWindowChrome =
    frameId === "macos" || frameId === "chrome" || frameId === "vscode";
  const show3d = Boolean(studio.mockup.mockup3dDevice);

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1a1a1a]">
      <div
        className={`relative flex flex-col overflow-hidden ${frameClass}`}
        style={{
          width: "min(100%, 920px)",
          aspectRatio: look.aspectRatio.replace(":", " / ") || "16 / 9",
          ...bgStyle,
          padding: look.padding,
          filter: look.blur ? `blur(${look.blur / 20}px)` : undefined,
          borderRadius: look.cornerRadius || undefined,
          boxShadow: look.shadow
            ? `0 ${look.shadow / 2}px ${look.shadow}px rgba(0,0,0,0.55)`
            : undefined,
          transform: zoomState
            ? `perspective(${zoomState.perspective || 800}px) scale(${zoomState.scale}) rotateX(${zoomState.rotateX}deg) rotateY(${zoomState.rotateY}deg)`
            : undefined,
          transformOrigin: zoomState
            ? `${zoomState.focusX}% ${zoomState.focusY}%`
            : "center",
        }}
      >
        {hasWindowChrome ? <FrameChrome id={frameId} /> : null}
        <div
          className="relative min-h-0 flex-1 overflow-hidden"
          style={{
            backgroundColor:
              look.backgroundKind === "color" || look.backgroundKind === "none"
                ? look.backgroundColor
                : "transparent",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.1)",
          }}
        >
          {!hasWindowChrome ? <FrameChrome id={frameId} /> : null}
          {previewSrc ? (
            <video
              ref={videoRef}
              key={previewSrc}
              src={previewSrc}
              playsInline
              preload="auto"
              className={`h-full w-full object-contain ${show3d ? "opacity-0" : ""}`}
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
          {show3d && studio.mockup.mockup3dDevice ? (
            <Mockup3DPreview
              deviceId={studio.mockup.mockup3dDevice}
              videoRef={videoRef}
              pose={studio.mockup.pose}
            />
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
