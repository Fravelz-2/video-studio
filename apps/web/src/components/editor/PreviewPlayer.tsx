"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  IconMaximize,
  IconMusic,
  IconPanelRight,
  IconPause,
  IconPlay,
  IconRepeat,
  IconSkipBack,
  IconSkipForward,
} from "@/components/icons";
import { VideoCanvas } from "@/components/editor/VideoCanvas";
import { MaskHandlesOverlay } from "@/components/editor/MaskHandlesOverlay";
import { PlaybackSpeedControl } from "@/components/editor/PlaybackSpeedControl";
import { TimecodeInput } from "@/components/editor/TimecodeInput";
import { formatTimecode } from "@/lib/timecode";
import { mediaApiUrl } from "@/lib/media-url";
import { useRequestNavigate } from "@/components/editor/UnsavedLeaveGuard";
import {
  downloadPlayheadStill,
  openPlayheadInPhoto,
} from "@/lib/editor-photo-actions";
import {
  PROJECT_ASPECT_OPTIONS,
} from "@/lib/project-format";
import {
  getStudio,
  useProjectStore,
  type MediaPreviewSource,
} from "@/stores/project-store";
import {
  clipSpeedRate,
  compositionDuration,
  nextVideoClipStart,
  resolveClipFx,
  resolveClipVisualAt,
  resolveLookAt,
  resolvePlaybackAt,
} from "@video-studio/core";


function PlayerSourceSwitcher() {
  const playerSource = useProjectStore((s) => s.playerSource);
  const mediaPreview = useProjectStore((s) => s.mediaPreview);
  const setPlayerSource = useProjectStore((s) => s.setPlayerSource);

  return (
    <div
      className="flex items-center gap-0.5 rounded-md border border-border bg-panel-elevated p-0.5"
      role="tablist"
      aria-label="Fuente del reproductor"
    >
      <button
        type="button"
        role="tab"
        aria-selected={playerSource === "timeline"}
        onClick={() => setPlayerSource("timeline")}
        className={`rounded px-2 py-0.5 text-base transition-colors ${
          playerSource === "timeline"
            ? "bg-accent-soft text-accent"
            : "text-muted hover:text-foreground"
        }`}
      >
        Timeline
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={playerSource === "media"}
        disabled={!mediaPreview}
        title={
          mediaPreview
            ? mediaPreview.label
            : "Elige un medio en Recursos o Proyecto para previsualizar"
        }
        onClick={() => {
          if (mediaPreview) setPlayerSource("media");
        }}
        className={`rounded px-2 py-0.5 text-base transition-colors disabled:opacity-40 ${
          playerSource === "media"
            ? "bg-accent-soft text-accent"
            : "text-muted hover:text-foreground"
        }`}
      >
        Preview
      </button>
    </div>
  );
}

function MediaSourcePreview({ source }: { source: MediaPreviewSource }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const fps = 30;

  useEffect(() => {
    const el =
      source.mediaKind === "audio" ? audioRef.current : videoRef.current;
    if (!el || source.mediaKind === "image") return;
    if (playing) {
      void el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
    }
  }, [playing, source.id, source.mediaKind]);

  function seekTo(t: number) {
    const next = Math.max(0, Math.min(duration || t, t));
    setCurrent(next);
    const el =
      source.mediaKind === "audio" ? audioRef.current : videoRef.current;
    if (el) {
      try {
        el.currentTime = next;
      } catch {
        /* ignore */
      }
    }
  }

  function step(frames: number) {
    seekTo(current + frames / fps);
    setPlaying(false);
  }

  const progress = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <>
      <div className="relative min-h-0 flex-1 p-3">
        <div className="relative flex h-full min-h-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-black/40 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          {source.mediaKind === "image" ? (
            <Image
              src={source.src}
              alt={source.label}
              fill
              unoptimized
              className="object-contain"
              sizes="100vw"
            />
          ) : source.mediaKind === "audio" ? (
            <div className="flex flex-col items-center gap-3 px-6 text-center">
              <IconMusic className="h-12 w-12 text-audio" />
              <p className="max-w-sm truncate text-sm text-foreground">
                {source.label}
              </p>
              <audio
                ref={audioRef}
                src={source.src}
                loop={loop}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d)) setDuration(d);
                }}
                onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
                onEnded={() => {
                  if (!loop) setPlaying(false);
                }}
              />
            </div>
          ) : (
            <video
              ref={videoRef}
              src={source.src}
              className="max-h-full max-w-full object-contain"
              playsInline
              loop={loop}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d)) setDuration(d);
              }}
              onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
              onEnded={() => {
                if (!loop) setPlaying(false);
              }}
            />
          )}
          <div className="absolute bottom-2 left-2 z-10 max-w-[70%] truncate rounded bg-black/55 px-1.5 py-0.5 text-base text-white/85">
            {source.label}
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
            value={Math.min(current, duration || current)}
            disabled={source.mediaKind === "image" || duration <= 0}
            aria-label="Posición de preview"
            aria-valuetext={formatTimecode(current, fps)}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="studio-slider w-full"
            style={{
              background: `linear-gradient(to right, var(--accent) ${progress}%, var(--border) ${progress}%)`,
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <TimecodeInput
            seconds={current}
            fps={fps}
            maxSeconds={duration || undefined}
            onSeek={(t) => {
              setPlaying(false);
              seekTo(t);
            }}
          />
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Frame anterior"
              aria-label="Frame anterior"
              disabled={source.mediaKind === "image"}
              onClick={() => step(-1)}
              className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-40"
            >
              <IconSkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={playing ? "Pausa" : "Play"}
              aria-label={playing ? "Pausa" : "Reproducir"}
              disabled={source.mediaKind === "image"}
              onClick={() => setPlaying((p) => !p)}
              className="rounded-full bg-accent p-2 text-white hover:bg-accent-hover disabled:opacity-40"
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
              disabled={source.mediaKind === "image"}
              onClick={() => step(1)}
              className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-40"
            >
              <IconSkipForward className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={loop ? "Loop activo" : "Activar loop"}
              aria-label={loop ? "Desactivar loop" : "Activar loop"}
              aria-pressed={loop}
              disabled={source.mediaKind === "image"}
              onClick={() => setLoop((v) => !v)}
              className={`rounded p-1.5 hover:bg-panel-elevated disabled:opacity-40 ${
                loop ? "text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              <IconRepeat className="h-4 w-4" />
            </button>
          </div>
          <span className="text-base text-muted">Preview de medio</span>
        </div>
      </div>
    </>
  );
}

export function PreviewPlayer() {
  const router = useRouter();
  const requestNavigate = useRequestNavigate();
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);
  const playhead = useProjectStore((s) => s.playhead);
  const setPlayhead = useProjectStore((s) => s.setPlayhead);
  const playing = useProjectStore((s) => s.playing);
  const togglePlay = useProjectStore((s) => s.togglePlay);
  const playbackRate = useProjectStore((s) => s.playbackRate);
  const seekRelative = useProjectStore((s) => s.seekRelative);
  const setMediaDuration = useProjectStore((s) => s.setMediaDuration);
  const applyProjectFormat = useProjectStore((s) => s.applyProjectFormat);
  const setEditorNotice = useProjectStore((s) => s.setEditorNotice);
  const setInspectorOpen = useProjectStore((s) => s.setInspectorOpen);
  const playerSource = useProjectStore((s) => s.playerSource);
  const mediaPreview = useProjectStore((s) => s.mediaPreview);
  const studio = getStudio(project);
  const [formatOpen, setFormatOpen] = useState(false);
  const [stillBusy, setStillBusy] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loop, setLoop] = useState(false);
  const scrubbing = useRef(false);
  const loopRef = useRef(loop);
  const primaryClipIdRef = useRef<string | null>(null);
  const seekingRef = useRef(false);
  /** While playing a video clip, playhead is driven by the element — not RAF. */
  const videoDrivenRef = useRef(false);
  const timelineMode = playerSource === "timeline";

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const duration = compositionDuration(project);
  const frame = resolvePlaybackAt(project, playhead);
  const outgoingLayer = frame.videoLayers.find((l) => l.transition?.role === "out");
  const incomingLayers = frame.videoLayers.filter((l) => l.transition?.role === "in");
  const primary =
    outgoingLayer ?? frame.mediaPrimary ?? frame.primary;
  const overlayLayers = [
    ...incomingLayers.filter((l) => l.clip.id !== primary?.clip.id),
    ...frame.overlayLayers.filter(
      (l) =>
        l.clip.id !== primary?.clip.id &&
        !incomingLayers.some((i) => i.clip.id === l.clip.id),
    ),
  ];
  const primaryAsset = primary
    ? assets.find((a) => a.id === primary.clip.assetId) ?? null
    : null;
  const isVideoAsset = primaryAsset?.kind === "video";
  const isImageAsset = primaryAsset?.kind === "image";
  const previewSrc =
    isVideoAsset && primaryAsset ? mediaApiUrl(primaryAsset.id) : null;
  const stillImageSrc =
    isImageAsset && primaryAsset ? mediaApiUrl(primaryAsset.id) : null;
  const overlayItems = overlayLayers.map((layer) => {
    const asset = assets.find((a) => a.id === layer.clip.assetId);
    return {
      clip: layer.clip,
      src: asset ? mediaApiUrl(asset.id) : null,
      opacityMul: layer.opacityMul,
      transition: layer.transition,
    };
  });
  const fps = project?.fps ?? 30;
  const frameW = project?.width ?? 1920;
  const frameH = project?.height ?? 1080;
  const muteVideo =
    studio.look.muteOriginalAudio || frame.videoAudioMuted;
  const isLandscapeCanvas = frameW >= frameH;
  const primaryLooksPortrait =
    primaryAsset?.probe?.width != null &&
    primaryAsset?.probe?.height != null &&
    primaryAsset.probe.height > primaryAsset.probe.width;
  const suggestMobile = isLandscapeCanvas && primaryLooksPortrait;

  useEffect(() => {
    if (!timelineMode) return;
    setMediaDuration(duration);
  }, [duration, setMediaDuration, timelineMode]);

  /** If import probe failed, learn real duration from the element and fix the clip. */
  useEffect(() => {
    if (!timelineMode) return;
    const v = videoRef.current;
    const clipId = primary?.clip.id;
    const assetId = primaryAsset?.id;
    if (!v || !previewSrc || !clipId || !assetId) return;

    const onMeta = () => {
      const mediaDur = v.duration;
      const vw = v.videoWidth || null;
      const vh = v.videoHeight || null;
      if (!Number.isFinite(mediaDur) || mediaDur <= 0) return;
      const store = useProjectStore.getState();
      const asset = store.assets.find((a) => a.id === assetId);
      if (!asset) return;

      const nextDuration = mediaDur;
      const nextWidth = vw ?? asset.probe.width;
      const nextHeight = vh ?? asset.probe.height;
      const probeChanged =
        asset.probe.durationSec !== nextDuration ||
        asset.probe.width !== nextWidth ||
        asset.probe.height !== nextHeight;

      if (probeChanged) {
        store.setAssets(
          store.assets.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  probe: {
                    ...a.probe,
                    durationSec: nextDuration,
                    width: nextWidth,
                    height: nextHeight,
                  },
                }
              : a,
          ),
        );
      }

      const project = store.project;
      if (!project) return;
      const clip =
        project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId) ??
        null;
      if (!clip) return;
      const looksLikeFallback =
        clip.in === 0 &&
        clip.duration <= 5.05 &&
        Math.abs(clip.out - clip.duration) < 0.02 &&
        mediaDur > clip.duration + 0.25;
      if (looksLikeFallback) {
        store.trimClipById(clip.id, {
          in: 0,
          out: mediaDur,
          start: clip.start,
        });
      }
    };

    v.addEventListener("loadedmetadata", onMeta);
    if (v.readyState >= 1) onMeta();
    return () => v.removeEventListener("loadedmetadata", onMeta);
  }, [previewSrc, primary?.clip.id, primaryAsset?.id, timelineMode]);

  /** Keep element props in sync (volume / rate / mute). */
  useEffect(() => {
    if (!timelineMode) return;
    const v = videoRef.current;
    if (!v) return;
    v.loop = false;
    const look = resolveLookAt(studio, playhead);
    const gain = primary
      ? resolveClipVisualAt(primary.clip, playhead).gain *
        (primary.opacityMul ?? 1)
      : 1;
    v.volume = Math.min(1, Math.max(0, look.masterVolume * gain));
    const clipRate = primary ? clipSpeedRate(primary.clip) : 1;
    v.playbackRate = playbackRate * clipRate;
    v.muted = muteVideo;
  }, [studio, playhead, primary, muteVideo, playbackRate, previewSrc, timelineMode]);

  /**
   * Seek video to mediaTime when paused / scrubbing / clip changes.
   * While video-driven playback is active, do NOT fight the decoder with seeks.
   */
  useEffect(() => {
    if (!timelineMode) return;
    const v = videoRef.current;
    const clipId = primary?.clip.id;
    const mediaTime = primary?.mediaTime;
    if (!v || clipId == null || mediaTime == null || !previewSrc) return;
    if (videoDrivenRef.current && playing && !scrubbing.current) return;

    const clipChanged = primaryClipIdRef.current !== clipId;
    primaryClipIdRef.current = clipId;
    const target = Math.max(0, mediaTime);
    const drift = Math.abs(v.currentTime - target);
    if (!clipChanged && drift < 0.12) return;

    seekingRef.current = true;
    const onSeeked = () => {
      seekingRef.current = false;
      v.removeEventListener("seeked", onSeeked);
    };
    v.addEventListener("seeked", onSeeked);
    try {
      v.currentTime = target;
    } catch {
      seekingRef.current = false;
      v.removeEventListener("seeked", onSeeked);
    }
    return () => {
      seekingRef.current = false;
      v.removeEventListener("seeked", onSeeked);
    };
  }, [playhead, primary?.clip.id, primary?.mediaTime, previewSrc, playing, timelineMode]);

  /**
   * Playback engine:
   * - With a video clip under the playhead: let <video> play; map timeupdate → playhead.
   * - Gaps / no video: RAF advances playhead until the next clip or end.
   */
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!timelineMode) {
      videoDrivenRef.current = false;
      if (videoEl && !videoEl.paused) videoEl.pause();
      return;
    }
    if (!playing) {
      videoDrivenRef.current = false;
      if (videoEl && !videoEl.paused) videoEl.pause();
      return;
    }

    let raf = 0;
    let cancelled = false;
    let attached = false;
    let readyTimer = 0;
    let seekTimer = 0;
    let onReadyListener: (() => void) | null = null;
    let onSeekedListener: (() => void) | null = null;

    const detachVideoListeners = () => {
      const v = videoRef.current;
      if (!v || !attached) return;
      v.ontimeupdate = null;
      v.onended = null;
      attached = false;
    };

    const clearPendingSeekReady = () => {
      const v = videoRef.current;
      if (v) {
        if (onReadyListener) {
          v.onloadeddata = null;
          onReadyListener = null;
        }
        if (onSeekedListener) {
          v.onseeked = null;
          onSeekedListener = null;
        }
      }
      if (readyTimer) {
        window.clearTimeout(readyTimer);
        readyTimer = 0;
      }
      if (seekTimer) {
        window.clearTimeout(seekTimer);
        seekTimer = 0;
      }
    };

    const stopAtEnd = (at: number) => {
      const store = useProjectStore.getState();
      if (loopRef.current) {
        store.setPlayhead(0);
        void startVideoDriven();
        return;
      }
      store.setPlayhead(at);
      store.setPlaying(false);
    };

    function onTimeUpdate() {
      const v = videoRef.current;
      const store = useProjectStore.getState();
      if (!v || cancelled || scrubbing.current || seekingRef.current) return;
      if (!videoDrivenRef.current) return;

      const f = resolvePlaybackAt(store.project, store.playhead);
      const layer = f.mediaPrimary ?? f.primary;
      const clip = layer?.clip;
      if (!clip) {
        detachVideoListeners();
        if (v && !v.paused) v.pause();
        runGapClock();
        return;
      }

      const mediaT = v.currentTime;
      const timelineT = clip.start + (mediaT - clip.in);
      const clipEnd = clip.start + clip.duration;

      if (mediaT >= clip.out - 0.05 || timelineT >= clipEnd - 0.05) {
        const nextStart = nextVideoClipStart(store.project, clipEnd);
        detachVideoListeners();
        videoDrivenRef.current = false;
        if (v && !v.paused) v.pause();
        if (nextStart != null) {
          store.setPlayhead(nextStart);
          void startVideoDriven();
          return;
        }
        stopAtEnd(Math.min(compositionDuration(store.project), clipEnd));
        return;
      }

      store.setPlayhead(Math.max(clip.start, Math.min(clipEnd, timelineT)));
    }

    function onEnded() {
      const store = useProjectStore.getState();
      const f = resolvePlaybackAt(store.project, store.playhead);
      const layer = f.mediaPrimary ?? f.primary;
      detachVideoListeners();
      videoDrivenRef.current = false;
      if (!layer) {
        stopAtEnd(compositionDuration(store.project));
        return;
      }
      const clipEnd = layer.clip.start + layer.clip.duration;
      const nextStart = nextVideoClipStart(store.project, clipEnd);
      if (nextStart != null) {
        store.setPlayhead(nextStart);
        void startVideoDriven();
        return;
      }
      stopAtEnd(clipEnd);
    }

    const runGapClock = () => {
      videoDrivenRef.current = false;
      cancelAnimationFrame(raf);
      let last = performance.now();
      let lastEmit = 0;
      let localPlayhead = useProjectStore.getState().playhead;
      const projectFps = useProjectStore.getState().project?.fps ?? 30;
      const minEmitMs = 1000 / Math.max(12, Math.min(30, projectFps));
      const tick = (now: number) => {
        if (cancelled) return;
        const store = useProjectStore.getState();
        if (!store.playing) return;

        const f = resolvePlaybackAt(store.project, localPlayhead);
        const layer = f.mediaPrimary ?? f.primary;
        const asset = layer
          ? store.assets.find((a) => a.id === layer.clip.assetId)
          : null;
        if (layer && asset?.kind === "video") {
          store.setPlayhead(localPlayhead);
          void startVideoDriven();
          return;
        }

        const dt = ((now - last) / 1000) * store.playbackRate;
        last = now;
        localPlayhead += dt;
        const dur = compositionDuration(store.project);
        const nextClip = nextVideoClipStart(store.project, localPlayhead - dt + 1e-4);

        if (nextClip != null && localPlayhead >= nextClip) {
          store.setPlayhead(nextClip);
          void startVideoDriven();
          return;
        }
        if (localPlayhead >= dur) {
          stopAtEnd(dur);
          return;
        }
        if (now - lastEmit >= minEmitMs) {
          lastEmit = now;
          store.setPlayhead(localPlayhead);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    async function startVideoDriven() {
      if (cancelled) return;
      cancelAnimationFrame(raf);
      detachVideoListeners();

      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (cancelled) return;

      const v = videoRef.current;
      const store = useProjectStore.getState();
      const f = resolvePlaybackAt(store.project, store.playhead);
      const layer = f.mediaPrimary ?? f.primary;
      const asset = layer
        ? store.assets.find((a) => a.id === layer.clip.assetId)
        : null;
      if (!v || !layer || asset?.kind !== "video") {
        runGapClock();
        return;
      }

      videoDrivenRef.current = true;
      primaryClipIdRef.current = layer.clip.id;
      const target = Math.max(0, layer.mediaTime);

      await new Promise<void>((resolve) => {
        if (v.readyState >= 2) {
          resolve();
          return;
        }
        const onReady = () => {
          if (onReadyListener === onReady) onReadyListener = null;
          v.onloadeddata = null;
          if (readyTimer) {
            window.clearTimeout(readyTimer);
            readyTimer = 0;
          }
          resolve();
        };
        onReadyListener = onReady;
        v.onloadeddata = onReady;
        readyTimer = window.setTimeout(() => {
          readyTimer = 0;
          if (onReadyListener === onReady) onReadyListener = null;
          v.onloadeddata = null;
          resolve();
        }, 2000);
      });
      if (cancelled || !useProjectStore.getState().playing) return;

      if (Math.abs(v.currentTime - target) > 0.04) {
        seekingRef.current = true;
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            seekingRef.current = false;
            if (onSeekedListener === finish) onSeekedListener = null;
            v.onseeked = null;
            if (seekTimer) {
              window.clearTimeout(seekTimer);
              seekTimer = 0;
            }
            resolve();
          };
          onSeekedListener = finish;
          v.onseeked = finish;
          try {
            v.currentTime = target;
          } catch {
            finish();
            return;
          }
          seekTimer = window.setTimeout(finish, 400);
        });
      }
      if (cancelled || !useProjectStore.getState().playing) return;

      v.ontimeupdate = onTimeUpdate;
      v.onended = onEnded;
      attached = true;
      try {
        await v.play();
      } catch {
        videoDrivenRef.current = false;
        detachVideoListeners();
        useProjectStore.getState().setPlaying(false);
      }
    }

    void startVideoDriven();

    return () => {
      cancelled = true;
      videoDrivenRef.current = false;
      cancelAnimationFrame(raf);
      clearPendingSeekReady();
      const v = videoEl;
      if (v) {
        v.ontimeupdate = null;
        v.onended = null;
        attached = false;
        if (!v.paused) v.pause();
      }
    };
  }, [playing, playbackRate, previewSrc, timelineMode]);

  function step(frames: number) {
    seekRelative(frames / fps);
  }

  function handlePlayPause() {
    if (!playing && playhead >= duration - 1 / fps) {
      setPlayhead(0);
    }
    togglePlay();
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

  const lookAtPlayhead = resolveLookAt(studio, playhead);
  const lookFilter = `brightness(${1 + lookAtPlayhead.colorGrade.brightness}) contrast(${lookAtPlayhead.colorGrade.contrast}) saturate(${lookAtPlayhead.colorGrade.saturation})`;
  const primaryFx = primary ? resolveClipFx(primary.clip) : null;
  const clipFx = primaryFx?.cssFilter ?? "none";
  const sharpen = primaryFx?.overlays.find((o) => o.kind === "sharpen");
  const filter = [
    lookFilter,
    clipFx !== "none" ? clipFx : "",
    sharpen ? `contrast(${(1 + sharpen.amount * 0.25).toFixed(3)})` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const progress = duration > 0 ? Math.min(100, (playhead / duration) * 100) : 0;

  return (
    <section
      ref={sectionRef}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel"
      data-studio-region="preview"
    >
      <div className="flex items-center gap-3 px-3 py-1.5">
        <h2 className="text-xs font-medium text-muted">Reproductor</h2>
        <PlayerSourceSwitcher />
      </div>

      {!timelineMode && mediaPreview ? (
        <MediaSourcePreview key={mediaPreview.id} source={mediaPreview} />
      ) : !timelineMode && !mediaPreview ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-muted">
          <p className="text-sm">Sin medio en preview</p>
          <p className="text-base">
            Abre Recursos o Proyecto y pulsa un archivo para previsualizarlo aquí.
          </p>
        </div>
      ) : (
      <>
      <div className="relative min-h-0 flex-1 p-3">
        <div className="relative h-full min-h-0 overflow-hidden rounded-md border border-white/10 bg-black/40 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          <VideoCanvas
            videoRef={videoRef}
            previewSrc={previewSrc}
            stillImageSrc={stillImageSrc}
            overlayItems={overlayItems}
            filterCss={filter}
            lookFilter={lookFilter}
            fxOverlays={primaryFx?.overlays ?? []}
            activeClip={primary?.clip ?? null}
            opacityMul={primary?.opacityMul ?? 1}
            transition={primary?.transition}
            muted={muteVideo}
            emptyLabel={
              !primary ? "Sin clip en el playhead" : null
            }
          />
          {primary?.clip?.mask ? (
            <MaskHandlesOverlay mask={primary.clip.mask} />
          ) : null}          {suggestMobile ? (
            <div className="absolute left-2 right-2 top-2 z-10 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  applyProjectFormat({ w: 1080, h: 1920, aspect: "9:16" })
                }
                className="rounded-md border border-accent/40 bg-black/75 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-sm hover:bg-black/90"
              >
                Lienzo horizontal · Cambiar a 9:16 móvil
              </button>
            </div>
          ) : null}
          <div className="absolute bottom-2 left-2 z-10 flex items-center gap-1.5">
            <div className="relative">
              <button
                type="button"
                title="Cambiar formato del proyecto"
                aria-expanded={formatOpen}
                onClick={() => setFormatOpen((v) => !v)}
                className="rounded bg-black/55 px-1.5 py-0.5 font-mono text-base text-white/85 hover:bg-black/75"
              >
                {frameW}×{frameH}
              </button>
              {formatOpen ? (
                <div className="absolute bottom-full left-0 mb-1 w-56 overflow-hidden rounded-md border border-border bg-panel-elevated shadow-xl">
                  {PROJECT_ASPECT_OPTIONS.map((opt) => {
                    const active =
                      frameW === opt.w &&
                      frameH === opt.h &&
                      studio.look.aspectRatio === opt.aspect;
                    return (
                      <button
                        key={opt.aspect}
                        type="button"
                        onClick={() => {
                          applyProjectFormat({
                            w: opt.w,
                            h: opt.h,
                            aspect: opt.aspect,
                          });
                          setFormatOpen(false);
                        }}
                        className={`block w-full px-2.5 py-2 text-left ${
                          active
                            ? "bg-accent-soft text-accent"
                            : "text-foreground hover:bg-panel"
                        }`}
                      >
                        <span className="block text-xs font-medium">
                          {opt.label}
                        </span>
                        <span className="mt-0.5 block text-base text-muted">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
            {!previewSrc ? (
              <span className="pointer-events-none rounded bg-black/55 px-1.5 py-0.5 text-base text-white/70">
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
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
          <div className="min-w-0 max-w-full shrink">
            <TimecodeInput
              seconds={playhead}
              fps={fps}
              maxSeconds={duration}
              onSeek={(t) => {
                useProjectStore.setState({ playing: false, playbackRate: 1 });
                setPlayhead(t);
              }}
            />
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Frame anterior"
              aria-label="Frame anterior"
              onClick={() => step(-1)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground lg:h-auto lg:w-auto lg:rounded lg:p-1.5"
            >
              <IconSkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={playing ? "Pausa" : "Play"}
              aria-label={playing ? "Pausa" : "Reproducir"}
              onClick={handlePlayPause}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-white hover:bg-accent-hover lg:h-auto lg:w-auto lg:p-2"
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
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground lg:h-auto lg:w-auto lg:rounded lg:p-1.5"
            >
              <IconSkipForward className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={loop ? "Loop activo" : "Activar loop"}
              aria-label={loop ? "Desactivar loop" : "Activar loop"}
              aria-pressed={loop}
              onClick={() => setLoop((v) => !v)}
              className={`flex h-11 w-11 items-center justify-center rounded-md hover:bg-panel-elevated lg:h-auto lg:w-auto lg:rounded lg:p-1.5 ${
                loop ? "text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              <IconRepeat className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Propiedades"
              aria-label="Abrir inspector de propiedades"
              onClick={() => setInspectorOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground lg:hidden"
            >
              <IconPanelRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-1 sm:gap-2">
            <PlaybackSpeedControl />
            <button
              type="button"
              title="Abrir fotograma en Photo"
              disabled={stillBusy || !project}
              onClick={() => {
                void (async () => {
                  try {
                    setStillBusy(true);
                    useProjectStore.setState({ playing: false });
                    await openPlayheadInPhoto((href) =>
                      requestNavigate(() => router.push(href)),
                    );
                  } catch (err) {
                    setEditorNotice(
                      err instanceof Error
                        ? err.message
                        : "No se pudo abrir en Photo",
                    );
                  } finally {
                    setStillBusy(false);
                  }
                })();
              }}
              className="rounded border border-transparent px-1.5 py-0.5 text-base text-muted hover:border-border hover:text-foreground disabled:opacity-40"
            >
              {stillBusy ? "…" : "Photo"}
            </button>
            <button
              type="button"
              title="Descargar fotograma"
              disabled={stillBusy || !project}
              onClick={() => {
                void (async () => {
                  try {
                    setStillBusy(true);
                    useProjectStore.setState({ playing: false });
                    await downloadPlayheadStill();
                  } catch (err) {
                    setEditorNotice(
                      err instanceof Error
                        ? err.message
                        : "No se pudo descargar el fotograma",
                    );
                  } finally {
                    setStillBusy(false);
                  }
                })();
              }}
              className="rounded border border-transparent px-1.5 py-0.5 text-base text-muted hover:border-border hover:text-foreground disabled:opacity-40"
            >
              Frame
            </button>
            <button
              type="button"
              title="Cambiar formato del proyecto"
              onClick={() => setFormatOpen((v) => !v)}
              className="rounded border border-transparent px-1.5 py-0.5 font-mono text-base text-muted hover:border-border hover:text-foreground"
            >
              {frameW}×{frameH} · {studio.look.aspectRatio}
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
      </>
      )}
    </section>
  );
}
