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
import { getStudio, useProjectStore } from "@/stores/project-store";
import { DEFAULT_TIMELINE_DURATION_SEC } from "@video-studio/core";

const ASPECT_PRESETS = ["16:9", "9:16", "1:1", "4:3", "21:9"] as const;

const SIZE_PRESETS: Array<{ w: number; h: number; label: string }> = [
  { w: 1920, h: 1080, label: "1080p" },
  { w: 1280, h: 720, label: "720p" },
  { w: 1080, h: 1920, label: "1080×1920" },
  { w: 1080, h: 1080, label: "1:1" },
  { w: 3840, h: 2160, label: "4K" },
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
  const setProject = useProjectStore((s) => s.setProject);
  const requestSave = useProjectStore((s) => s.requestSave);
  const openModule = useProjectStore((s) => s.openModule);
  const studio = getStudio(project);

  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loop, setLoop] = useState(false);
  const [loadedDuration, setLoadedDuration] = useState<number | null>(null);
  const scrubbing = useRef(false);
  const loopRef = useRef(loop);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const previewAsset =
    assets.find((a) => a.kind === "video") ??
    assets.find((a) => a.kind === "audio") ??
    assets[0] ??
    null;

  const fps = project?.fps ?? 30;
  const duration =
    previewAsset?.probe?.durationSec ??
    loadedDuration ??
    DEFAULT_TIMELINE_DURATION_SEC;
  const previewSrc = previewAsset ? `/api/media/${previewAsset.id}` : null;
  const frameW = project?.width ?? 1920;
  const frameH = project?.height ?? 1080;
  const hasVideoEl = Boolean(previewSrc);

  useEffect(() => {
    setMediaDuration(duration);
  }, [duration, setMediaDuration]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || scrubbing.current) return;
    if (Math.abs(v.currentTime - playhead) > 0.08) {
      v.currentTime = playhead;
    }
  }, [playhead]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.loop = loop;
    v.volume = studio.look.masterVolume;
    v.playbackRate = playbackRate;
  }, [loop, studio.look.masterVolume, playbackRate]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !hasVideoEl) return;
    if (playing) {
      if (v.paused) void v.play().catch(() => setPlaying(false));
    } else if (!v.paused) {
      v.pause();
    }
  }, [playing, setPlaying, hasVideoEl, previewSrc]);

  /** Clock for empty / no-<video> playback over default duration. */
  useEffect(() => {
    if (!playing || hasVideoEl) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * playbackRate;
      last = now;
      const store = useProjectStore.getState();
      let next = store.playhead + dt;
      const dur = store.mediaDuration || DEFAULT_TIMELINE_DURATION_SEC;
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
  }, [playing, hasVideoEl, playbackRate]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onMeta = () => {
      if (Number.isFinite(v.duration)) {
        setLoadedDuration(v.duration);
        setMediaDuration(v.duration);
      }
    };
    const onTime = () => {
      if (!scrubbing.current) setPlayhead(v.currentTime);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      if (loopRef.current) {
        v.currentTime = 0;
        void v.play();
        return;
      }
      setPlaying(false);
    };
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("ended", onEnded);
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("ended", onEnded);
    };
  }, [previewSrc, setPlayhead, setPlaying, setMediaDuration]);

  function step(frames: number) {
    seekRelative(frames / fps);
  }

  function handlePlayPause() {
    if (!playing && playhead >= duration - 1 / fps) {
      setPlayhead(0);
      if (videoRef.current) videoRef.current.currentTime = 0;
    }
    togglePlay();
  }

  function cycleAspect() {
    const cur = studio.look.aspectRatio;
    const idx = ASPECT_PRESETS.indexOf(
      cur as (typeof ASPECT_PRESETS)[number],
    );
    const next = ASPECT_PRESETS[(idx + 1) % ASPECT_PRESETS.length] ?? "16:9";
    setLook({ aspectRatio: next });
  }

  function cycleSize() {
    if (!project) return;
    const idx = SIZE_PRESETS.findIndex(
      (p) => p.w === project.width && p.h === project.height,
    );
    const next = SIZE_PRESETS[(idx + 1) % SIZE_PRESETS.length] ?? SIZE_PRESETS[0];
    setProject({ ...project, width: next.w, height: next.h });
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
          />
          <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5">
            <span className="rounded bg-black/55 px-1.5 py-0.5 font-mono text-base text-white/85">
              {frameW}×{frameH}
            </span>
            {!previewSrc ? (
              <span className="rounded bg-black/55 px-1.5 py-0.5 text-base text-white/70">
                {DEFAULT_TIMELINE_DURATION_SEC}s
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
            onMouseDown={() => {
              scrubbing.current = true;
            }}
            onMouseUp={() => {
              scrubbing.current = false;
            }}
            onChange={(e) => {
              const t = Number(e.target.value);
              setPlayhead(t);
              if (videoRef.current) videoRef.current.currentTime = t;
            }}
            className="studio-slider w-full"
            style={{
              background: `linear-gradient(to right, var(--accent) ${progress}%, var(--border) ${progress}%)`,
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-base text-muted">
            {formatTimecode(playhead, fps)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Frame anterior"
              onClick={() => step(-1)}
              className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconSkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={playing ? "Pausa" : "Play"}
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
              onClick={() => step(1)}
              className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconSkipForward className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={loop ? "Loop activo" : "Activar loop"}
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
              title="Cambiar resolución del proyecto (clic). Clic derecho: Filtros"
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
              title="Cambiar relación de aspecto"
              onClick={cycleAspect}
              className="rounded border border-border px-1.5 py-0.5 text-base text-muted hover:border-accent hover:text-accent"
            >
              {studio.look.aspectRatio}
            </button>
            <button
              type="button"
              title="Pantalla completa"
              onClick={() => void toggleFullscreen()}
              className="rounded p-1 text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              <IconMaximize className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
