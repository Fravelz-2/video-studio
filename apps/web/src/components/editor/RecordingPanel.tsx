"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { handleNumberArrowKey } from "@/components/editor/nudgeNumber";
import { apiFetch } from "@/lib/api-fetch";
import { ensureProjectPersisted } from "@/lib/projects/ensure-persisted";
import type { EditorAsset } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";

type Props = { projectId: string };

type CountdownPreset = 0 | 3 | 5 | 10 | "custom";
type PipLayout = "tl" | "tr" | "bl" | "br" | "center" | "full" | "custom";

const PRESETS: Array<{ id: CountdownPreset; label: string }> = [
  { id: 0, label: "0 s" },
  { id: 3, label: "3 s" },
  { id: 5, label: "5 s" },
  { id: 10, label: "10 s" },
  { id: "custom", label: "Personalizado" },
];

const LAYOUTS: Array<{ id: PipLayout; label: string }> = [
  { id: "tl", label: "↖" },
  { id: "tr", label: "↗" },
  { id: "bl", label: "↙" },
  { id: "br", label: "↘" },
  { id: "center", label: "Centro" },
  { id: "full", label: "Pantalla" },
  { id: "custom", label: "Custom" },
];

type CustomPip = { x: number; y: number; size: number };

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function resolvePipRect(
  layout: PipLayout,
  custom: CustomPip,
  canvasW: number,
  canvasH: number,
  camW: number,
  camH: number,
): { x: number; y: number; w: number; h: number; r: number } {
  const aspect = camW / Math.max(1, camH);
  const margin = Math.round(canvasW * 0.02);

  if (layout === "full") {
    return { x: 0, y: 0, w: canvasW, h: canvasH, r: 0 };
  }

  const sizePct =
    layout === "custom"
      ? Math.min(100, Math.max(8, custom.size)) / 100
      : layout === "center"
        ? 0.34
        : 0.22;
  let w = Math.round(canvasW * sizePct);
  let h = Math.round(w / aspect);
  if (h > canvasH * 0.9) {
    h = Math.round(canvasH * 0.9);
    w = Math.round(h * aspect);
  }

  let x = margin;
  let y = margin;
  if (layout === "tr") {
    x = canvasW - w - margin;
    y = margin;
  } else if (layout === "bl") {
    x = margin;
    y = canvasH - h - margin;
  } else if (layout === "br") {
    x = canvasW - w - margin;
    y = canvasH - h - margin;
  } else if (layout === "center") {
    x = Math.round((canvasW - w) / 2);
    y = Math.round((canvasH - h) / 2);
  } else if (layout === "custom") {
    x = Math.round((custom.x / 100) * (canvasW - w));
    y = Math.round((custom.y / 100) * (canvasH - h));
  }

  const r = Math.max(6, Math.round(Math.min(w, h) * 0.08));
  return { x, y, w, h, r };
}

function drawRoundedPip(
  ctx: CanvasRenderingContext2D,
  camVideo: HTMLVideoElement,
  rect: { x: number; y: number; w: number; h: number; r: number },
) {
  const { x, y, w, h, r } = rect;
  ctx.save();
  if (r > 0) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.clip();
  }
  ctx.translate(x + w, y);
  ctx.scale(-1, 1);
  ctx.drawImage(camVideo, 0, 0, w, h);
  ctx.restore();

  if (r > 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = Math.max(2, Math.round(w * 0.015));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.stroke();
  }
}

export function RecordingPanel({ projectId }: Props) {
  const router = useRouter();
  const setAssets = useProjectStore((s) => s.setAssets);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);

  const [recording, setRecording] = useState(false);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [screenReady, setScreenReady] = useState(false);

  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraVisible, setCameraVisible] = useState(true);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pipLayout, setPipLayout] = useState<PipLayout>("br");
  const [customPip, setCustomPip] = useState<CustomPip>({
    x: 72,
    y: 68,
    size: 22,
  });

  const [countdownPreset, setCountdownPreset] = useState<CountdownPreset>(3);
  const [customCountdown, setCustomCountdown] = useState(7);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const displayEndedHandlerRef = useRef<(() => void) | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const composeStreamRef = useRef<MediaStream | null>(null);
  const previewLoopRef = useRef(0);
  const cameraPreviewRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const productCanvasRef = useRef<HTMLCanvasElement>(null);
  const cancelledCountdownRef = useRef(false);
  const recordingStartedAtRef = useRef(0);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const layoutRef = useRef(pipLayout);
  const customRef = useRef(customPip);
  const cameraVisibleRef = useRef(cameraVisible);
  const cameraEnabledRef = useRef(cameraEnabled);

  useLayoutEffect(() => {
    layoutRef.current = pipLayout;
    customRef.current = customPip;
    cameraVisibleRef.current = cameraVisible;
    cameraEnabledRef.current = cameraEnabled;
  }, [pipLayout, customPip, cameraVisible, cameraEnabled]);

  const countdownSeconds =
    countdownPreset === "custom"
      ? Math.max(0, Math.min(120, Math.round(customCountdown) || 0))
      : countdownPreset;

  const stopCameraTracks = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    if (cameraPreviewRef.current) cameraPreviewRef.current.srcObject = null;
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
      camVideoRef.current = null;
    }
  }, []);

  const stopDisplayTracks = useCallback(() => {
    const stream = displayStreamRef.current;
    const onEnded = displayEndedHandlerRef.current;
    if (stream) {
      const track = stream.getVideoTracks()[0];
      if (track && onEnded && track.onended === onEnded) {
        track.onended = null;
      }
    }
    displayEndedHandlerRef.current = null;
    stream?.getTracks().forEach((t) => t.stop());
    displayStreamRef.current = null;
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
      screenVideoRef.current = null;
    }
    setScreenReady(false);
  }, []);

  const stopCompose = useCallback(() => {
    cancelAnimationFrame(previewLoopRef.current);
    composeStreamRef.current?.getVideoTracks().forEach((t) => {
      // captureStream tracks — stopping them shouldn't stop the canvas
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
    composeStreamRef.current = null;
  }, []);

  const clearElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const paintFrame = useCallback(() => {
    const screen = screenVideoRef.current;
    const canvas = productCanvasRef.current;
    if (!screen || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sw = screen.videoWidth || 1280;
    const sh = screen.videoHeight || 720;
    if (canvas.width !== sw || canvas.height !== sh) {
      canvas.width = sw;
      canvas.height = sh;
    }
    ctx.drawImage(screen, 0, 0, canvas.width, canvas.height);

    const cam = camVideoRef.current;
    if (
      cameraEnabledRef.current &&
      cameraVisibleRef.current &&
      cam &&
      cam.videoWidth > 0
    ) {
      const rect = resolvePipRect(
        layoutRef.current,
        customRef.current,
        canvas.width,
        canvas.height,
        cam.videoWidth,
        cam.videoHeight,
      );
      drawRoundedPip(ctx, cam, rect);
    }
  }, []);

  const recordingRef = useRef(false);

  useLayoutEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  const ensureComposeLoop = useCallback(() => {
    cancelAnimationFrame(previewLoopRef.current);
    let frame = 0;
    const tick = () => {
      if (document.hidden) {
        previewLoopRef.current = 0;
        return;
      }
      frame += 1;
      // Full rate while encoding; half rate for live preview only.
      if (recordingRef.current || frame % 2 === 0) {
        paintFrame();
      }
      previewLoopRef.current = requestAnimationFrame(tick);
    };
    previewLoopRef.current = requestAnimationFrame(tick);
  }, [paintFrame]);

  const attachScreenStream = useCallback(
    async (stream: MediaStream) => {
      displayStreamRef.current = stream;
      const screenVideo = document.createElement("video");
      screenVideo.muted = true;
      screenVideo.playsInline = true;
      screenVideo.srcObject = stream;
      screenVideoRef.current = screenVideo;
      await screenVideo.play().catch(() => undefined);
      setScreenReady(true);
      const onDisplayEnded = () => {
        stopCompose();
        stopDisplayTracks();
        if (mediaRef.current?.state === "recording") {
          mediaRef.current.stop();
          setRecording(false);
          clearElapsedTimer();
        }
      };
      displayEndedHandlerRef.current = onDisplayEnded;
      const track = stream.getVideoTracks()[0];
      if (track) track.onended = onDisplayEnded;
      ensureComposeLoop();
    },
    [clearElapsedTimer, ensureComposeLoop, stopCompose, stopDisplayTracks],
  );

  const attachCameraToCompose = useCallback(async (stream: MediaStream) => {
    const camVideo = document.createElement("video");
    camVideo.muted = true;
    camVideo.playsInline = true;
    camVideo.srcObject = stream;
    camVideoRef.current = camVideo;
    await camVideo.play().catch(() => undefined);
  }, []);

  const stopRecording = useCallback(() => {
    cancelledCountdownRef.current = true;
    setCountdownLeft(null);
    mediaRef.current?.stop();
    stopCompose();
    // Keep screen preview after stop so user can see; stop tracks after save.
    clearElapsedTimer();
    setRecording(false);
  }, [clearElapsedTimer, stopCompose]);

  useEffect(() => {
    return () => {
      cancelledCountdownRef.current = true;
      mediaRef.current?.stop();
      stopCompose();
      stopDisplayTracks();
      stopCameraTracks();
      clearElapsedTimer();
    };
  }, [
    clearElapsedTimer,
    stopCameraTracks,
    stopCompose,
    stopDisplayTracks,
  ]);

  useEffect(() => {
    const el = cameraPreviewRef.current;
    const stream = cameraStreamRef.current;
    if (!el || !cameraEnabled || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
      void el.play().catch(() => undefined);
    }
  }, [cameraEnabled]);

  useEffect(() => {
    if (screenReady) ensureComposeLoop();
  }, [screenReady, ensureComposeLoop, pipLayout, customPip, cameraVisible, cameraEnabled]);

  const onVisibilityChange = useEffectEvent(() => {
    if (document.hidden) {
      cancelAnimationFrame(previewLoopRef.current);
      previewLoopRef.current = 0;
    } else {
      ensureComposeLoop();
    }
  });

  useEffect(() => {
    if (!screenReady) return;
    const onVis = () => onVisibilityChange();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [screenReady]);

  async function enableCamera() {
    setCameraBusy(true);
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (cameraPreviewRef.current) {
        cameraPreviewRef.current.srcObject = stream;
        await cameraPreviewRef.current.play().catch(() => undefined);
      }
      await attachCameraToCompose(stream);
      setCameraEnabled(true);
      setCameraVisible(true);
    } catch (err) {
      setCameraEnabled(false);
      setCameraError(
        err instanceof Error ? err.message : "No se pudo acceder a la cámara",
      );
    } finally {
      setCameraBusy(false);
    }
  }

  function disableCamera() {
    stopCameraTracks();
    setCameraEnabled(false);
    setCameraError(null);
  }

  async function toggleCamera() {
    if (recording || countdownLeft != null) return;
    if (cameraEnabled) disableCamera();
    else await enableCamera();
  }

  async function pickScreen() {
    setError(null);
    try {
      stopCompose();
      stopDisplayTracks();
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      await attachScreenStream(display);
      if (cameraEnabled && cameraStreamRef.current) {
        await attachCameraToCompose(cameraStreamRef.current);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pantalla cancelada");
    }
  }

  function buildRecordStream(): MediaStream {
    const display = displayStreamRef.current;
    const canvas = productCanvasRef.current;
    if (!display) throw new Error("Selecciona una pantalla primero");

    const needsCompose =
      cameraEnabledRef.current &&
      cameraVisibleRef.current &&
      Boolean(cameraStreamRef.current);

    if (!needsCompose || !canvas) {
      return display;
    }

    ensureComposeLoop();
    const composed = canvas.captureStream(30);
    for (const track of display.getAudioTracks()) {
      composed.addTrack(track);
    }
    composeStreamRef.current = composed;
    return composed;
  }

  async function waitCountdown(seconds: number) {
    cancelledCountdownRef.current = false;
    for (let left = seconds; left > 0; left--) {
      if (cancelledCountdownRef.current) throw new Error("countdown-cancelled");
      setCountdownLeft(left);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCountdownLeft(null);
  }

  async function start() {
    setError(null);
    setSaving(false);
    try {
      if (!displayStreamRef.current) {
        await pickScreen();
        if (!displayStreamRef.current) return;
      }

      if (countdownSeconds > 0) {
        await waitCountdown(countdownSeconds);
      }

      const recordStream = buildRecordStream();
      chunksRef.current = [];
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const rec = new MediaRecorder(recordStream, { mimeType: mime });
      mediaRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        void (async () => {
          setSaving(true);
          try {
            const blob = new Blob(chunksRef.current, { type: "video/webm" });
            const file = new File([blob], `recording-${Date.now()}.webm`, {
              type: "video/webm",
            });
            const fd = new FormData();
            fd.set("file", file);
            const resolvedId = await ensureProjectPersisted();
            if (!resolvedId) {
              setError("No se pudo crear el proyecto");
              return;
            }
            if (resolvedId !== projectId) {
              router.replace(`/edit/${resolvedId}`);
            }
            fd.set("projectId", resolvedId);
            const res = await apiFetch("/api/assets", { method: "POST", body: fd });
            if (!res.ok) {
              setError("No se pudo guardar la grabación");
              return;
            }
            const data = await res.json();
            const next: EditorAsset = {
              id: data.asset.id,
              kind: data.asset.kind,
              originalName: data.asset.originalName,
              mimeType: data.asset.mimeType,
              bytes: data.asset.bytes,
              probe: data.asset.probe ?? {
                durationSec: null,
                width: null,
                height: null,
                fps: null,
                videoCodec: null,
                audioCodec: null,
              },
            };
            const current = useProjectStore.getState().assets;
            setAssets([next, ...current.filter((a) => a.id !== next.id)]);
            placeAssetOnTimeline(next);
          } finally {
            setSaving(false);
            stopCompose();
            stopDisplayTracks();
          }
        })();
      };
      rec.start(500);
      setRecording(true);
      recordingStartedAtRef.current = Date.now();
      setElapsedSec(0);
      clearElapsedTimer();
      elapsedTimerRef.current = setInterval(() => {
        setElapsedSec(
          Math.floor((Date.now() - recordingStartedAtRef.current) / 1000),
        );
      }, 250);
    } catch (err) {
      stopCompose();
      setCountdownLeft(null);
      setRecording(false);
      if (err instanceof Error && err.message === "countdown-cancelled") return;
      setError(err instanceof Error ? err.message : "Grabación cancelada");
    }
  }

  const busy = recording || countdownLeft != null || saving;

  return (
    <div className="space-y-3 overflow-y-auto p-2">
      <p className="text-base text-muted">
        Graba la pantalla. Se importa al proyecto y a la timeline.
      </p>

      {/* 1) Camera */}
      <section className="overflow-hidden rounded-lg border border-border bg-panel-elevated/60">
        <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground">Cámara</p>
            <p className="truncate text-base text-muted">
              {cameraEnabled
                ? cameraVisible
                  ? "Activa y visible en el producto"
                  : "Activa pero oculta en el producto"
                : "Desactivada"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cameraEnabled}
            aria-label="Cámara"
            disabled={busy || cameraBusy}
            onClick={() => void toggleCamera()}
            className={`relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              cameraEnabled ? "bg-accent" : "bg-border"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                cameraEnabled ? "translate-x-4" : "translate-x-0"
              }`}
            />
          </button>
        </div>
        <div className="relative aspect-video bg-black/50">
          <video
            ref={cameraPreviewRef}
            muted
            playsInline
            autoPlay
            className={`h-full w-full object-cover ${
              cameraEnabled ? "opacity-100" : "opacity-0"
            }`}
            style={{ transform: cameraEnabled ? "scaleX(-1)" : undefined }}
          />
          {!cameraEnabled ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-3 text-center">
              <span className="text-xs font-medium text-muted">
                Vista de cámara
              </span>
              <span className="text-base text-muted/80">Desactivada</span>
            </div>
          ) : null}
          {cameraEnabled && !cameraVisible ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55">
              <span className="rounded-full bg-panel px-2 py-0.5 text-[10px] font-semibold uppercase text-muted">
                Oculta en producto
              </span>
            </div>
          ) : null}
          {cameraEnabled && cameraVisible ? (
            <div className="absolute left-2 top-2 rounded-full bg-ok/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-black">
              En vivo
            </div>
          ) : null}
        </div>
        {cameraEnabled ? (
          <div className="space-y-2 border-t border-border px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-base text-muted">Mostrar en producto</p>
              <button
                type="button"
                role="switch"
                aria-checked={cameraVisible}
                aria-label="Mostrar cámara en producto"
                disabled={busy}
                onClick={() => setCameraVisible((v) => !v)}
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                  cameraVisible ? "bg-accent" : "bg-border"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                    cameraVisible ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
            <p className="text-base text-muted">Posición PiP</p>
            <div
              className="flex flex-wrap gap-1"
              role="group"
              aria-label="Posición PiP"
            >
              {LAYOUTS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  disabled={busy || !cameraVisible}
                  title={l.label}
                  aria-pressed={pipLayout === l.id}
                  onClick={() => setPipLayout(l.id)}
                  className={`min-w-8 rounded-md border px-2 py-1 text-base disabled:opacity-40 ${
                    pipLayout === l.id
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border text-muted hover:text-foreground"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            {pipLayout === "custom" && cameraVisible ? (
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["x", "X %"],
                    ["y", "Y %"],
                    ["size", "Tamaño %"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="text-base text-muted">
                    {label}
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      disabled={busy}
                      value={customPip[key]}
                      onChange={(e) =>
                        setCustomPip((prev) => ({
                          ...prev,
                          [key]: Number(e.target.value),
                        }))
                      }
                      onKeyDown={(e) => {
                        const next = handleNumberArrowKey(e, {
                          value: customPip[key],
                          step: 1,
                          min: 0,
                          max: 100,
                        });
                        if (next == null) return;
                        setCustomPip((prev) => ({ ...prev, [key]: next }));
                      }}
                      className="mt-0.5 w-full rounded border border-border bg-panel px-1.5 py-1 text-xs text-foreground outline-none focus:border-accent"
                    />
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {cameraError ? (
          <p className="border-t border-border px-2.5 py-1.5 text-base text-danger">
            {cameraError}
          </p>
        ) : null}
      </section>

      {/* 2) Product / screen preview */}
      <section className="overflow-hidden rounded-lg border border-border bg-panel-elevated/60">
        <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground">
              Producto final
            </p>
            <p className="truncate text-base text-muted">
              {recording
                ? `Grabando · ${formatElapsed(elapsedSec)}`
                : screenReady
                  ? "Vista previa de pantalla + PiP"
                  : "Elige una pantalla para previsualizar"}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void pickScreen()}
            className="shrink-0 rounded-md border border-border px-2 py-1 text-base text-muted hover:text-foreground disabled:opacity-50"
          >
            {screenReady ? "Cambiar" : "Elegir pantalla"}
          </button>
        </div>
        <div className="relative aspect-video bg-black/60">
          <canvas
            ref={productCanvasRef}
            className={`h-full w-full object-contain ${
              screenReady ? "opacity-100" : "opacity-0"
            }`}
          />
          {!screenReady ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-3 text-center">
              <span className="text-xs font-medium text-muted">
                Grabación de pantalla
              </span>
              <span className="text-base text-muted/80">
                Sin fuente seleccionada
              </span>
            </div>
          ) : null}
          {recording ? (
            <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-danger/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              REC {formatElapsed(elapsedSec)}
            </div>
          ) : null}
          {countdownLeft != null ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55">
              <span className="text-4xl font-semibold tabular-nums text-white">
                {countdownLeft}
              </span>
            </div>
          ) : null}
        </div>
      </section>

      {/* Countdown */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-foreground">Cuenta atrás</p>
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Cuenta atrás"
        >
          {PRESETS.map((p) => (
            <button
              key={String(p.id)}
              type="button"
              disabled={busy}
              aria-pressed={countdownPreset === p.id}
              onClick={() => setCountdownPreset(p.id)}
              className={`rounded-md border px-2 py-1 text-base disabled:opacity-50 ${
                countdownPreset === p.id
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border text-muted hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {countdownPreset === "custom" ? (
          <label className="flex items-center gap-2 text-base text-muted">
            Segundos
            <input
              type="number"
              min={0}
              max={120}
              step={1}
              disabled={busy}
              value={customCountdown}
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) return;
                const n = Number(raw);
                if (!Number.isFinite(n)) return;
                setCustomCountdown(n);
              }}
              onKeyDown={(e) => {
                const next = handleNumberArrowKey(e, {
                  value: customCountdown,
                  step: 1,
                  min: 0,
                  max: 120,
                });
                if (next == null) return;
                setCustomCountdown(next);
              }}
              className="w-20 rounded-md border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent disabled:opacity-50"
            />
          </label>
        ) : null}
      </div>

      {!recording && countdownLeft == null ? (
        <button
          type="button"
          disabled={saving || !screenReady}
          title={
            !screenReady
              ? "Elige una pantalla antes de grabar"
              : saving
                ? "Guardando grabación…"
                : undefined
          }
          onClick={() => void start()}
          className="w-full rounded-md bg-accent py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          {!screenReady
            ? "Elige una pantalla para grabar"
            : countdownSeconds > 0
              ? `Iniciar (${countdownSeconds}s)`
              : "Iniciar grabación"}
        </button>
      ) : countdownLeft != null ? (
        <button
          type="button"
          onClick={stopRecording}
          className="w-full rounded-md border border-border py-2 text-xs font-semibold text-muted hover:text-foreground"
        >
          Cancelar cuenta atrás ({countdownLeft})
        </button>
      ) : (
        <button
          type="button"
          onClick={stopRecording}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-danger py-2 text-xs font-semibold text-danger"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-danger" />
          Detener y guardar · {formatElapsed(elapsedSec)}
        </button>
      )}

      {saving ? (
        <p className="text-base text-muted">Guardando grabación…</p>
      ) : null}
      {error ? <p className="text-base text-danger">{error}</p> : null}
    </div>
  );
}
