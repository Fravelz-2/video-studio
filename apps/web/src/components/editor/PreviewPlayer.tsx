"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconMaximize,
  IconPause,
  IconPlay,
  IconRepeat,
  IconSkipBack,
  IconSkipForward,
} from "@/components/icons";
import { VideoCanvas } from "@/components/editor/VideoCanvas";
import { TimecodeInput } from "@/components/editor/TimecodeInput";
import { formatTimecode } from "@/lib/timecode";
import { mediaApiUrl } from "@/lib/media-url";
import {
  downloadPlayheadStill,
  openPlayheadInPhoto,
} from "@/lib/editor-photo-actions";
import {
  PROJECT_ASPECT_OPTIONS,
} from "@/lib/project-format";
import { getStudio, useProjectStore } from "@/stores/project-store";
import {
  clipFilterCss,
  clipSpeedRate,
  compositionDuration,
  nextVideoClipStart,
  resolveClipVisualAt,
  resolveLookAt,
  resolvePlaybackAt,
} from "@video-studio/core";

export function PreviewPlayer() {
  const router = useRouter();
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

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const duration = compositionDuration(project);
  const frame = resolvePlaybackAt(project, playhead);
  const primary = frame.mediaPrimary ?? frame.primary;
  const overlayLayers = frame.overlayLayers;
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
    setMediaDuration(duration);
  }, [duration, setMediaDuration]);

  /** If import probe failed, learn real duration from the element and fix the clip. */
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !previewSrc || !primary || !primaryAsset) return;

    const onMeta = () => {
      const mediaDur = v.duration;
      const vw = v.videoWidth || null;
      const vh = v.videoHeight || null;
      if (!Number.isFinite(mediaDur) || mediaDur <= 0) return;
      const store = useProjectStore.getState();
      const nextAssets = store.assets.map((a) =>
        a.id === primaryAsset.id
          ? {
              ...a,
              probe: {
                ...a.probe,
                durationSec: mediaDur,
                width: vw ?? a.probe.width,
                height: vh ?? a.probe.height,
              },
            }
          : a,
      );
      store.setAssets(nextAssets);

      const clip = primary.clip;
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
  }, [previewSrc, primary?.clip.id, primaryAsset?.id]);

  /** Keep element props in sync (volume / rate / mute). */
  useEffect(() => {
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
  }, [studio, playhead, primary, muteVideo, playbackRate, previewSrc]);

  /**
   * Seek video to mediaTime when paused / scrubbing / clip changes.
   * While video-driven playback is active, do NOT fight the decoder with seeks.
   */
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !primary || !previewSrc) return;
    if (videoDrivenRef.current && playing && !scrubbing.current) return;

    const clipChanged = primaryClipIdRef.current !== primary.clip.id;
    primaryClipIdRef.current = primary.clip.id;
    const target = Math.max(0, primary.mediaTime);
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
  }, [playhead, primary?.clip.id, primary?.mediaTime, previewSrc, playing]);

  /**
   * Playback engine:
   * - With a video clip under the playhead: let <video> play; map timeupdate → playhead.
   * - Gaps / no video: RAF advances playhead until the next clip or end.
   */
  useEffect(() => {
    if (!playing) {
      videoDrivenRef.current = false;
      const v = videoRef.current;
      if (v && !v.paused) v.pause();
      return;
    }

    let raf = 0;
    let cancelled = false;
    let attached = false;

    const detachVideoListeners = () => {
      const v = videoRef.current;
      if (!v || !attached) return;
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("ended", onEnded);
      attached = false;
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
      const tick = (now: number) => {
        if (cancelled) return;
        const store = useProjectStore.getState();
        if (!store.playing) return;

        const f = resolvePlaybackAt(store.project, store.playhead);
      const layer = f.mediaPrimary ?? f.primary;
        const asset = layer
          ? store.assets.find((a) => a.id === layer.clip.assetId)
          : null;
        if (layer && asset?.kind === "video") {
          void startVideoDriven();
          return;
        }

        const dt = ((now - last) / 1000) * store.playbackRate;
        last = now;
        const next = store.playhead + dt;
        const dur = compositionDuration(store.project);
        const nextClip = nextVideoClipStart(store.project, store.playhead + 1e-4);

        if (nextClip != null && next >= nextClip) {
          store.setPlayhead(nextClip);
          void startVideoDriven();
          return;
        }
        if (next >= dur) {
          stopAtEnd(dur);
          return;
        }
        store.setPlayhead(next);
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
          v.removeEventListener("loadeddata", onReady);
          resolve();
        };
        v.addEventListener("loadeddata", onReady);
        window.setTimeout(() => {
          v.removeEventListener("loadeddata", onReady);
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
            v.removeEventListener("seeked", finish);
            resolve();
          };
          v.addEventListener("seeked", finish);
          try {
            v.currentTime = target;
          } catch {
            finish();
            return;
          }
          window.setTimeout(finish, 400);
        });
      }
      if (cancelled || !useProjectStore.getState().playing) return;

      v.addEventListener("timeupdate", onTimeUpdate);
      v.addEventListener("ended", onEnded);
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
      detachVideoListeners();
      const v = videoRef.current;
      if (v && !v.paused) v.pause();
    };
  }, [playing, playbackRate, previewSrc]);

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
  const clipFx = primary ? clipFilterCss(primary.clip) : "none";
  const filter =
    clipFx && clipFx !== "none" ? `${lookFilter} ${clipFx}` : lookFilter;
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
            stillImageSrc={stillImageSrc}
            overlayItems={overlayItems}
            filterCss={filter}
            activeClip={primary?.clip ?? null}
            opacityMul={primary?.opacityMul ?? 1}
            muted={muteVideo}
            emptyLabel={
              !primary ? "Sin clip en el playhead" : null
            }
          />
          {suggestMobile ? (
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
        <div className="flex items-center justify-between gap-2">
          <TimecodeInput
            seconds={playhead}
            fps={fps}
            maxSeconds={duration}
            onSeek={(t) => {
              useProjectStore.setState({ playing: false, playbackRate: 1 });
              setPlayhead(t);
            }}
          />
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
              title="Abrir fotograma en Photo"
              disabled={stillBusy || !project}
              onClick={() => {
                void (async () => {
                  try {
                    setStillBusy(true);
                    useProjectStore.setState({ playing: false });
                    await openPlayheadInPhoto((href) => router.push(href));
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

    </section>
  );
}
