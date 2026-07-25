"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EditorAsset } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";

type Props = { projectId: string };

type CountdownPreset = 0 | 3 | 5 | 10 | "custom";

const PRESETS: Array<{ id: CountdownPreset; label: string }> = [
  { id: 0, label: "0 s" },
  { id: 3, label: "3 s" },
  { id: 5, label: "5 s" },
  { id: 10, label: "10 s" },
  { id: "custom", label: "Personalizado" },
];

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function RecordingPanel({ projectId }: Props) {
  const setAssets = useProjectStore((s) => s.setAssets);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);

  const [recording, setRecording] = useState(false);
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [countdownPreset, setCountdownPreset] = useState<CountdownPreset>(3);
  const [customCountdown, setCustomCountdown] = useState(7);

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const composeStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const cancelledCountdownRef = useRef(false);
  const recordingStartedAtRef = useRef(0);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const countdownSeconds =
    countdownPreset === "custom"
      ? Math.max(0, Math.min(120, Math.round(customCountdown) || 0))
      : countdownPreset;

  const stopCameraTracks = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
  }, []);

  const stopAllStreams = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    displayStreamRef.current?.getTracks().forEach((t) => t.stop());
    displayStreamRef.current = null;
    composeStreamRef.current?.getTracks().forEach((t) => t.stop());
    composeStreamRef.current = null;
    // Keep camera live if still enabled for preview after stop.
  }, []);

  const clearElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    cancelledCountdownRef.current = true;
    setCountdownLeft(null);
    mediaRef.current?.stop();
    stopAllStreams();
    clearElapsedTimer();
    setRecording(false);
  }, [clearElapsedTimer, stopAllStreams]);

  useEffect(() => {
    return () => {
      cancelledCountdownRef.current = true;
      mediaRef.current?.stop();
      stopAllStreams();
      stopCameraTracks();
      clearElapsedTimer();
    };
  }, [clearElapsedTimer, stopAllStreams, stopCameraTracks]);

  useEffect(() => {
    const el = previewVideoRef.current;
    const stream = cameraStreamRef.current;
    if (!el || !cameraEnabled || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
      void el.play().catch(() => undefined);
    }
  }, [cameraEnabled]);

  async function enableCamera() {
    setCameraBusy(true);
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
        await previewVideoRef.current.play().catch(() => undefined);
      }
      setCameraEnabled(true);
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

  function buildCompositeStream(
    display: MediaStream,
    camera: MediaStream | null,
  ): MediaStream {
    if (!camera) return display;

    const screenVideo = document.createElement("video");
    screenVideo.muted = true;
    screenVideo.playsInline = true;
    screenVideo.srcObject = display;

    const camVideo = document.createElement("video");
    camVideo.muted = true;
    camVideo.playsInline = true;
    camVideo.srcObject = camera;
    cameraVideoRef.current = camVideo;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return display;

    void screenVideo.play().catch(() => undefined);
    void camVideo.play().catch(() => undefined);

    const draw = () => {
      const sw = screenVideo.videoWidth || 1280;
      const sh = screenVideo.videoHeight || 720;
      if (canvas.width !== sw || canvas.height !== sh) {
        canvas.width = sw;
        canvas.height = sh;
      }
      ctx.drawImage(screenVideo, 0, 0, canvas.width, canvas.height);

      if (camVideo.videoWidth > 0) {
        const pipW = Math.round(canvas.width * 0.22);
        const pipH = Math.round(
          pipW * (camVideo.videoHeight / camVideo.videoWidth),
        );
        const margin = Math.round(canvas.width * 0.02);
        const x = canvas.width - pipW - margin;
        const y = canvas.height - pipH - margin;
        const r = Math.max(8, Math.round(pipW * 0.08));
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + pipW, y, x + pipW, y + pipH, r);
        ctx.arcTo(x + pipW, y + pipH, x, y + pipH, r);
        ctx.arcTo(x, y + pipH, x, y, r);
        ctx.arcTo(x, y, x + pipW, y, r);
        ctx.closePath();
        ctx.clip();
        // Mirror selfie style
        ctx.translate(x + pipW, y);
        ctx.scale(-1, 1);
        ctx.drawImage(camVideo, 0, 0, pipW, pipH);
        ctx.restore();
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = Math.max(2, Math.round(pipW * 0.015));
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + pipW, y, x + pipW, y + pipH, r);
        ctx.arcTo(x + pipW, y + pipH, x, y + pipH, r);
        ctx.arcTo(x, y + pipH, x, y, r);
        ctx.arcTo(x, y, x + pipW, y, r);
        ctx.closePath();
        ctx.stroke();
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);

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
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      displayStreamRef.current = display;
      display.getVideoTracks()[0]?.addEventListener("ended", stopRecording);

      if (countdownSeconds > 0) {
        await waitCountdown(countdownSeconds);
      }

      const camera = cameraEnabled ? cameraStreamRef.current : null;
      const recordStream = buildCompositeStream(display, camera);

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
            fd.set("projectId", projectId);
            const res = await fetch("/api/assets", { method: "POST", body: fd });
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
            stopAllStreams();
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
      stopAllStreams();
      setCountdownLeft(null);
      setRecording(false);
      if (err instanceof Error && err.message === "countdown-cancelled") return;
      setError(err instanceof Error ? err.message : "Grabación cancelada");
    }
  }

  const busy = recording || countdownLeft != null || saving;

  return (
    <div className="space-y-3 p-2">
      <p className="text-base text-muted">
        Graba la pantalla. Se importa al proyecto y a la timeline.
      </p>

      {/* Camera PiP card */}
      <div
        className={`overflow-hidden rounded-lg border ${
          cameraEnabled
            ? "border-accent/50 bg-panel-elevated"
            : "border-border bg-panel-elevated/60"
        }`}
      >
        <div className="relative aspect-video bg-black/50">
          <video
            ref={previewVideoRef}
            muted
            playsInline
            autoPlay
            className={`h-full w-full object-cover transition-opacity ${
              cameraEnabled ? "opacity-100" : "opacity-0"
            }`}
            style={{ transform: cameraEnabled ? "scaleX(-1)" : undefined }}
          />
          {!cameraEnabled ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-3 text-center">
              <span className="text-xs font-medium text-muted">
                Overlay de cámara (PiP)
              </span>
              <span className="text-base text-muted/80">Desactivado</span>
            </div>
          ) : null}
          {cameraEnabled && recording ? (
            <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-danger/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              REC {formatElapsed(elapsedSec)}
            </div>
          ) : null}
          {cameraEnabled && !recording && countdownLeft == null ? (
            <div className="absolute left-2 top-2 rounded-full bg-ok/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-black">
              En vivo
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
        <div className="flex items-center justify-between gap-2 border-t border-border px-2.5 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs text-foreground">
              Cámara en esquina
            </p>
            <p className="truncate text-base text-muted">
              {cameraEnabled
                ? recording
                  ? "Componiendo PiP en la grabación"
                  : "Vista previa activa"
                : "Actívala para incluirla al grabar"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={cameraEnabled}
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
        {cameraError ? (
          <p className="border-t border-border px-2.5 py-1.5 text-base text-danger">
            {cameraError}
          </p>
        ) : null}
      </div>

      {/* Countdown settings */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-foreground">Cuenta atrás</p>
        <div className="flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <button
              key={String(p.id)}
              type="button"
              disabled={busy}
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
              disabled={busy}
              value={customCountdown}
              onChange={(e) => setCustomCountdown(Number(e.target.value))}
              className="w-20 rounded-md border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent disabled:opacity-50"
            />
          </label>
        ) : null}
      </div>

      {!recording && countdownLeft == null ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => void start()}
          className="w-full rounded-md bg-accent py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          {countdownSeconds > 0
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
