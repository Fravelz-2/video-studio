"use client";

import { useCallback, useRef, useState } from "react";
import type { EditorAsset } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";

type Props = { projectId: string };

export function RecordingPanel({ projectId }: Props) {
  const setAssets = useProjectStore((s) => s.setAssets);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    mediaRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setRecording(false);
  }, []);

  async function start() {
    setError(null);
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      streamRef.current = display;
      chunksRef.current = [];
      const rec = new MediaRecorder(display, {
        mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : "video/webm",
      });
      mediaRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        void (async () => {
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
        })();
      };
      display.getVideoTracks()[0]?.addEventListener("ended", stop);
      rec.start(500);
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Grabación cancelada");
    }
  }

  return (
    <div className="space-y-3 p-2">
      <p className="text-base text-muted">
        Graba la pantalla. Se importa al proyecto y a la timeline.
      </p>
      <p className="text-base text-muted opacity-70">
        Overlay de cámara (PiP) — próximamente.
      </p>
      {!recording ? (
        <button
          type="button"
          onClick={() => void start()}
          className="w-full rounded-md bg-accent py-2 text-xs font-semibold text-white"
        >
          Iniciar grabación
        </button>
      ) : (
        <button
          type="button"
          onClick={stop}
          className="w-full rounded-md border border-danger py-2 text-xs font-semibold text-danger"
        >
          Detener y guardar
        </button>
      )}
      {error ? <p className="text-base text-danger">{error}</p> : null}
    </div>
  );
}
