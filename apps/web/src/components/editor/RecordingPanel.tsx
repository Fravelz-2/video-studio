"use client";

import { useCallback, useRef, useState } from "react";
import type { EditorAsset } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";

type Props = { projectId: string };

export function RecordingPanel({ projectId }: Props) {
  const setAssets = useProjectStore((s) => s.setAssets);
  const assets = useProjectStore((s) => s.assets);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [includeCamera, setIncludeCamera] = useState(false);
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
      let stream: MediaStream = display;
      if (includeCamera) {
        try {
          const cam = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          // Keep screen as primary; camera tracks available for future PiP.
          cam.getTracks().forEach((t) => display.addTrack(t));
          stream = display;
        } catch {
          /* camera optional */
        }
      }
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = new MediaRecorder(stream, {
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
          setAssets([next, ...assets.filter((a) => a.id !== next.id)]);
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
      <p className="text-[11px] text-muted">
        Graba pantalla (y cámara opcional). Se importa al proyecto y timeline.
      </p>
      <label className="flex items-center justify-between text-[11px] text-muted">
        Incluir cámara
        <input
          type="checkbox"
          checked={includeCamera}
          onChange={(e) => setIncludeCamera(e.target.checked)}
          className="accent-accent"
        />
      </label>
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
      {error ? <p className="text-[11px] text-danger">{error}</p> : null}
      <p className="text-[10px] text-muted">Atajos: usa el botón (Alt+S en OpenVid).</p>
    </div>
  );
}
