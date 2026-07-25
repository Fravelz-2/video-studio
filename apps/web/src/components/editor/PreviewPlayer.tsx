"use client";

import { useEffect, useRef, useState } from "react";
import {
  IconMaximize,
  IconPause,
  IconPlay,
  IconRepeat,
  IconSkipBack,
  IconSkipForward,
} from "@/components/icons";
import { VideoCanvas } from "@/components/editor/VideoCanvas";
import { MenuAction, StudioDialog } from "@/components/editor/StudioDialog";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  compositionDuration,
  resolvePlaybackAt,
} from "@video-studio/core";

const ASPECT_OPTIONS = [
  {
    aspect: "16:9",
    label: "16:9 Horizontal",
    hint: "YouTube, landscape · 1920×1080",
    w: 1920,
    h: 1080,
  },
  {
    aspect: "9:16",
    label: "9:16 Vertical",
    hint: "Reels, Stories, TikTok · 1080×1920",
    w: 1080,
    h: 1920,
  },
  {
    aspect: "1:1",
    label: "1:1 Cuadrado",
    hint: "Feed cuadrado · 1080×1080",
    w: 1080,
    h: 1080,
  },
  {
    aspect: "4:3",
    label: "4:3 Clásico",
    hint: "Formato clásico · 1440×1080",
    w: 1440,
    h: 1080,
  },
  {
    aspect: "21:9",
    label: "21:9 Ultrawide",
    hint: "Cinemático · 2560×1080",
    w: 2560,
    h: 1080,
  },
] as const;

const SIZE_PRESETS: Array<{ w: number; h: number; label: string; aspect: string }> = [
  { w: 1920, h: 1080, label: "1080p", aspect: "16:9" },
  { w: 1280, h: 720, label: "720p", aspect: "16:9" },
  { w: 1080, h: 1920, label: "1080×1920", aspect: "9:16" },
  { w: 1080, h: 1080, label: "1:1", aspect: "1:1" },
  { w: 3840, h: 2160, label: "4K", aspect: "16:9" },
];

function formatTimecode(seconds: number, fps: number): string {
  const totalFrames = Math.floor(Math.max(0, seconds) * fps);
  const ff = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

export function PreviewPlayer() {
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);
  const playhead = useProjectStore((s) => s.playhead);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const playing = useProjectStore((s) => s.playing);
  const setPlaying = useProjectStore((s) => s.setPlaying);
  const togglePlay = useProjectStore((s) => s.togglePlay);
  const playbackRate = useProjectStore((s) => s.playbackRate);
  const seekRelative = useProjectStore((s) => s.seekRelative);
  const setMediaDuration = useProjectStore((s) => s.setMediaDuration);
  const colorEq = useProjectStore((s) => s.colorEq);
  const setLook = useProjectStore((s) => s.setLook);
  const commit = useProjectStore((s) => s.commit);
  const requestSave = useProjectStore((s) => s.requestSave);
  const openModule = useProjectStore((s) => s.openModule);
  const studio = getStudio(project);

  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loop, setLoop] = useState(false);
  const [aspectModalOpen, setAspectModalOpen] = useState(false);
  const scrubbing = useRef(false);
  const loopRef = useRef(loop);
  const primaryClipIdRef = useRef<string | null>(null);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const duration = compositionDuration(project);
  const frame = resolvePlaybackAt(project, playhead);
  const primary = frame.primary;
  const primaryAsset = primary
    ? assets.find((a) => a.id === primary.clip.assetId) ?? null
    : null;
  const isVideoAsset = primaryAsset?.kind === "video";
  const previewSrc =
    isVideoAsset && primaryAsset ? `/api/media/${primaryAsset.id}` : null;
  const fps = project?.fps ?? 30;
  const frameW = project?.width ?? 1920;
  const frameH = project?.height ?? 1080;
  const hasVideoEl = Boolean(previewSrc);

  useEffect(() => {
    setMediaDuration(duration);
  }, [duration, setMediaDuration]);

  /** Map playhead → media time; switch source on clip change. */
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !primary || scrubbing.current) return;
    const clipChanged = primaryClipIdRef.current !== primary.clip.id;
    primaryClipIdRef.current = primary.clip.id;
    const target = primary.mediaTime;
    if (clipChanged || Math.abs(v.currentTime - target) > 0.08) {
      v.currentTime = target;
    }
  }, [playhead, primary?.clip.id, primary?.mediaTime, previewSrc]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.loop = false;
    v.volume = studio.look.masterVolume;
    v.playbackRate = playbackRate;
    v.muted = studio.look.muteOriginalAudio || frame.videoAudioMuted;
  }, [
    studio.look.masterVolume,
    studio.look.muteOriginalAudio,
    playbackRate,
    frame.videoAudioMuted,
  ]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !hasVideoEl) return;
    if (playing) {
      if (v.paused) void v.play().catch(() => setPlaying(false));
    } else if (!v.paused) {
      v.pause();
    }
  }, [playing, setPlaying, hasVideoEl, previewSrc]);

  /** RAF clock drives playhead; video follows via mediaTime sync. */
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * playbackRate;
      last = now;
      const store = useProjectStore.getState();
      let next = store.playhead + dt;
      const dur = compositionDuration(store.project);
      if (next >= dur) {
        if (loopRef.current) {
          next = 0;
        } else {
          store.setPlayhead(dur);
          store.setPlaying(false);
          return;
        }
      }
      store.setPlayhead(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, playbackRate]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onEnded = () => {
      /* Clip ended early — RAF/composition handles timeline end. */
    };
    v.addEventListener("ended", onEnded);
    return () => {
      v.removeEventListener("ended", onEnded);
    };
  }, [previewSrc]);

  function step(frames: number) {
    seekRelative(frames / fps);
  }

  function handlePlayPause() {
    if (!playing && playhead >= duration - 1 / fps) {
      setPlayhead(0);
    }
    togglePlay();
  }

  function applyAspect(option: (typeof ASPECT_OPTIONS)[number]) {
    if (!project) {
      setLook({ aspectRatio: option.aspect });
      setAspectModalOpen(false);
      return;
    }
    commit({
      ...project,
      width: option.w,
      height: option.h,
      studio: {
        ...studio,
        look: { ...studio.look, aspectRatio: option.aspect },
      },
    });
    requestSave();
    setAspectModalOpen(false);
  }

  function cycleSize() {
    if (!project) return;
    const idx = SIZE_PRESETS.findIndex(
      (p) => p.w === project.width && p.h === project.height,
    );
    const next = SIZE_PRESETS[(idx + 1) % SIZE_PRESETS.length] ?? SIZE_PRESETS[0]!;
    commit({
      ...project,
      width: next.w,
      height: next.h,
      studio: {
        ...studio,
        look: { ...studio.look, aspectRatio: next.aspect },
      },
    });
    requestSave();
  }

  async function toggleFullscreen() {
    const el = sectionRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      /* ignore */
    }
  }

  function onScrubPointerDown() {
    scrubbing.current = true;
  }

  function onScrubPointerUp() {
    scrubbing.current = false;
  }

  const filter = `brightness(${1 + colorEq.brightness}) contrast(${colorEq.contrast}) saturate(${colorEq.saturation})`;
  const progress = duration > 0 ? Math.min(100, (playhead / duration) * 100) : 0;

  return (
    <section
      ref={sectionRef}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel"
    >
      <div className="flex items-center px-3 py-1.5">
        <h2 className="text-xs font-medium text-muted">Reproductor</h2>
        {playbackRate !== 1 ? (
          <span className="ml-2 text-base text-accent">{playbackRate}x</span>
        ) : null}
      </div>

      <div className="relative min-h-0 flex-1 p-3">
        <div className="relative h-full min-h-0 overflow-hidden rounded-md border border-white/10 bg-black/40 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          <VideoCanvas
            videoRef={videoRef}
            previewSrc={previewSrc}
            filterCss={filter}
            activeClip={primary?.clip ?? null}
            emptyLabel={
              primaryAsset?.kind === "image"
                ? "Imagen en timeline (preview de vídeo pendiente)"
                : !primary
                  ? "Sin clip en el playhead"
                  : null
            }
          />
          <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5">
            <span className="rounded bg-black/55 px-1.5 py-0.5 font-mono text-base text-white/85">
              {frameW}×{frameH}
            </span>
            {!previewSrc ? (
              <span className="rounded bg-black/55 px-1.5 py-0.5 text-base text-white/70">
                {Math.round(duration)}s
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-[var(--layout-gap)] shrink-0 rounded-b-[var(--panel-radius)] bg-panel-elevated px-3 py-2">
        <div className="mb-2">
          <input
            type="range"
            min={0}
            max={Math.max(duration, 0.01)}
            step={1 / fps}
            value={Math.min(playhead, duration || playhead)}
            aria-label="Posición de reproducción"
            aria-valuetext={formatTimecode(playhead, fps)}
            onPointerDown={onScrubPointerDown}
            onPointerUp={onScrubPointerUp}
            onPointerCancel={onScrubPointerUp}
            onChange={(e) => {
              setPlayhead(Number(e.target.value));
            }}
            className="studio-slider w-full"
            style={{
              background: `linear-gradient(to right, var(--accent) ${progress}%, var(--border) ${progress}%)`,
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-base text-muted" aria-hidden>
            {formatTimecode(playhead, fps)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Frame anterior"
              aria-label="Frame anterior"
              onClick={() => step(-1)}
              className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconSkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={playing ? "Pausa" : "Play"}
              aria-label={playing ? "Pausa" : "Reproducir"}
              onClick={handlePlayPause}
              className="rounded-full bg-accent p-2 text-white hover:bg-accent-hover"
            >
              {playing ? (
                <IconPause className="h-4 w-4" />
              ) : (
                <IconPlay className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              title="Frame siguiente"
              aria-label="Frame siguiente"
              onClick={() => step(1)}
              className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconSkipForward className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={loop ? "Loop activo" : "Activar loop"}
              aria-label={loop ? "Desactivar loop" : "Activar loop"}
              aria-pressed={loop}
              onClick={() => setLoop((v) => !v)}
              className={`rounded p-1.5 hover:bg-panel-elevated ${
                loop ? "text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              <IconRepeat className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Cambiar resolución del proyecto"
              aria-label={`Resolución ${frameW} por ${frameH}`}
              onClick={cycleSize}
              onContextMenu={(e) => {
                e.preventDefault();
                openModule("filtros");
              }}
              className="rounded border border-border px-1.5 py-0.5 font-mono text-base text-muted hover:border-accent hover:text-accent"
            >
              {frameW}×{frameH}
            </button>
            <button
              type="button"
              title="Elegir relación de aspecto"
              aria-label={`Relación de aspecto ${studio.look.aspectRatio}`}
              aria-haspopup="dialog"
              aria-expanded={aspectModalOpen}
              onClick={() => setAspectModalOpen(true)}
              className="rounded border border-border px-1.5 py-0.5 text-base text-muted hover:border-accent hover:text-accent"
            >
              {studio.look.aspectRatio}
            </button>
            <button
              type="button"
              title="Pantalla completa del preview"
              aria-label="Pantalla completa del preview"
              onClick={() => void toggleFullscreen()}
              className="rounded p-1 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconMaximize className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <StudioDialog
        open={aspectModalOpen}
        title="Relación de aspecto"
        onClose={() => setAspectModalOpen(false)}
      >
        <div className="space-y-2">
          <p className="text-base text-muted">
            Elige el formato del lienzo. También ajusta la resolución del
            proyecto.
          </p>
          {ASPECT_OPTIONS.map((opt) => {
            const active = studio.look.aspectRatio === opt.aspect;
            return (
              <div
                key={opt.aspect}
                className={
                  active ? "rounded-lg ring-2 ring-accent ring-offset-0" : ""
                }
              >
                <MenuAction
                  label={active ? `${opt.label} · actual` : opt.label}
                  hint={opt.hint}
                  onClick={() => applyAspect(opt)}
                />
              </div>
            );
          })}
        </div>
      </StudioDialog>
    </section>
  );
}
