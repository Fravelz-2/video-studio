"use client";

import type { CSSProperties, RefObject } from "react";
import { useRef } from "react";
import { getWallpaperByIndex } from "@/lib/openvid/wallpaper.catalog";
import { renderSvgShape } from "@/lib/openvid/canvas-elements.config";
import { activeZoomAt, calculateZoomPhaseState } from "@/lib/openvid/zoom";
import { Mockup3DPreview } from "@/components/editor/Mockup3DPreview";
import { getStudio, useProjectStore } from "@/stores/project-store";

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>;
  previewSrc: string | null;
  filterCss: string;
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
        <span className="ml-2 flex-1 truncate rounded bg-white/70 px-2 py-0.5 text-center text-[9px] text-black/50">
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
        <div className="flex-1 truncate rounded-full bg-[#202124] px-3 py-1 text-[9px] text-[#9aa0a6]">
          https://
        </div>
      </div>
    );
  }
  if (id === "vscode") {
    return (
      <div className="flex h-6 items-center gap-2 bg-[#323233] px-2 text-[9px] text-[#cccccc]">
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

export function VideoCanvas({ videoRef, previewSrc, filterCss }: Props) {
  const project = useProjectStore((s) => s.project);
  const playhead = useProjectStore((s) => s.playhead);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const studio = getStudio(project);
  const look = studio.look;
  const dragRef = useRef<{ id: string; ox: number; oy: number } | null>(null);

  const wallpaper = look.wallpaperIndex != null
    ? getWallpaperByIndex(look.wallpaperIndex)
    : undefined;

  const zoomFrag = activeZoomAt(studio.zoomFragments, playhead);
  const zoomState = zoomFrag
    ? calculateZoomPhaseState(zoomFrag, playhead, true)
    : null;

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
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{
        ...bgStyle,
        padding: look.padding,
        filter: look.blur ? `blur(${look.blur / 20}px)` : undefined,
      }}
    >
      <div
        className={`relative flex flex-col overflow-hidden ${frameClass}`}
        style={{
          width: "min(100%, 920px)",
          aspectRatio: look.aspectRatio.replace(":", " / ") || "16 / 9",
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
        <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
          {!hasWindowChrome ? <FrameChrome id={frameId} /> : null}
        {previewSrc ? (
          <video
            ref={videoRef}
            src={previewSrc}
            className={`h-full w-full object-contain ${show3d ? "opacity-0" : ""}`}
            style={{ filter: filterCss }}
            muted={look.muteOriginalAudio}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted">
            Sin media
          </div>
        )}
        {show3d && studio.mockup.mockup3dDevice ? (
          <Mockup3DPreview
            deviceId={studio.mockup.mockup3dDevice}
            videoRef={videoRef}
            pose={studio.mockup.pose}
          />
        ) : null}

        {/* Canvas elements layer (% coords) */}
        <div className="pointer-events-none absolute inset-0">
          {[...studio.canvasElements]
            .filter((e) => e.visible !== false)
            .sort((a, b) => a.zIndex - b.zIndex)
            .map((el) => (
              <div
                key={el.id}
                className={`pointer-events-auto absolute cursor-move ${
                  studio.selectedElementId === el.id ? "ring-2 ring-accent" : ""
                }`}
                style={{
                  left: `${el.x}%`,
                  top: `${el.y}%`,
                  width: `${el.width}%`,
                  height: `${el.height}%`,
                  opacity: el.opacity,
                  transform: `rotate(${el.rotation}deg)`,
                }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectCanvasElement(el.id);
                  const parent = e.currentTarget.parentElement;
                  if (!parent) return;
                  const rect = parent.getBoundingClientRect();
                  dragRef.current = {
                    id: el.id,
                    ox: ((e.clientX - rect.left) / rect.width) * 100 - el.x,
                    oy: ((e.clientY - rect.top) / rect.height) * 100 - el.y,
                  };
                  function onMove(ev: MouseEvent) {
                    if (!dragRef.current || !parent) return;
                    const r = parent.getBoundingClientRect();
                    const x =
                      ((ev.clientX - r.left) / r.width) * 100 -
                      dragRef.current.ox;
                    const y =
                      ((ev.clientY - r.top) / r.height) * 100 -
                      dragRef.current.oy;
                    updateCanvasElement(dragRef.current.id, {
                      x: Math.max(0, Math.min(90, x)),
                      y: Math.max(0, Math.min(90, y)),
                    });
                  }
                  function onUp() {
                    dragRef.current = null;
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                  }
                  window.addEventListener("mousemove", onMove);
                  window.addEventListener("mouseup", onUp);
                }}
              >
                {el.type === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={el.imagePath}
                    alt=""
                    className="h-full w-full object-contain"
                    draggable={false}
                  />
                ) : el.type === "svg" ? (
                  renderSvgShape(el.svgId, el.color ?? "#fff")
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center text-center"
                    style={{
                      color: el.color,
                      fontSize: el.fontSize / 3,
                      fontFamily: el.fontFamily,
                      fontWeight:
                        el.fontWeight === "bold"
                          ? 700
                          : el.fontWeight === "medium"
                            ? 500
                            : 400,
                    }}
                  >
                    {el.content}
                  </div>
                )}
              </div>
            ))}
        </div>
        </div>
      </div>
    </div>
  );
}
