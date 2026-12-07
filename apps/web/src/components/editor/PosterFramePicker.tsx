"use client";

import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/loading";
import { apiFetch } from "@/lib/api-fetch";
import { withStudioMediaToken } from "@/lib/media-url";

type PosterSource = {
  assetId: string;
  kind: string;
  durationSec: number | null;
  posterAtSec: number;
  mediaUrl: string;
};

type Props = {
  projectId: string;
  /** Controlled time (seconds). */
  value: number | null;
  onChange: (atSec: number) => void;
  className?: string;
  /** Hide the "Portada" heading (e.g. when embedded in Miniatura aside). */
  hideLabel?: boolean;
};

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * YouTube Shorts–style cover picker: scrub the source video and pick a frame.
 */
export function PosterFramePicker({
  projectId,
  value,
  onChange,
  className = "",
  hideLabel = false,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<PosterSource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [duration, setDuration] = useState(3);
  const [activeProjectId, setActiveProjectId] = useState(projectId);

  if (activeProjectId !== projectId) {
    setActiveProjectId(projectId);
    setReady(false);
    setError(null);
    setSource(null);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch(`/api/projects/${projectId}/poster-source`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as PosterSource;
        if (cancelled) return;
        setSource(data);
        const dur =
          typeof data.durationSec === "number" && data.durationSec > 0
            ? data.durationSec
            : 3;
        setDuration(dur);
        const initial =
          value != null && Number.isFinite(value) ? value : data.posterAtSec;
        onChange(Math.min(Math.max(0, initial), Math.max(0, dur - 0.05)));
        setReady(true);
      } catch {
        if (cancelled) return;
        setError("No hay video/imagen para elegir portada.");
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only reload when project changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [projectId]);

  const atSec = value ?? 0;

  useEffect(() => {
    const v = videoRef.current;
    if (!v || source?.kind !== "video") return;
    if (Math.abs(v.currentTime - atSec) > 0.08) {
      try {
        v.currentTime = atSec;
      } catch {
        /* ignore seek errors while loading */
      }
    }
  }, [atSec, source?.kind]);

  if (!ready) {
    return (
      <div
        className={`space-y-2 ${className}`}
        role="status"
        aria-live="polite"
        aria-label="Cargando portada"
      >
        {!hideLabel ? (
          <Skeleton className="h-3 w-16" />
        ) : null}
        <Skeleton className="mx-auto aspect-[9/16] max-h-56 w-full max-w-[140px]" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if (error || !source) {
    return <p className="text-base text-muted">{error ?? "Sin media."}</p>;
  }

  const isImage = source.kind === "image";

  return (
    <div className={`space-y-2 ${className}`}>
      {!hideLabel ? (
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
          Portada
        </p>
      ) : null}
      <div className="relative mx-auto aspect-[9/16] max-h-56 w-full max-w-[140px] overflow-hidden rounded-md border border-border bg-black">
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={withStudioMediaToken(source.mediaUrl)}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <video
            ref={videoRef}
            src={withStudioMediaToken(source.mediaUrl)}
            muted
            playsInline
            preload="metadata"
            className="h-full w-full object-cover"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
              try {
                e.currentTarget.currentTime = atSec;
              } catch {
                /* ignore */
              }
            }}
          />
        )}
      </div>
      {!isImage ? (
        <label className="block text-base text-muted">
          Frame · {formatSec(atSec)}
          <input
            type="range"
            min={0}
            max={Math.max(0.05, duration - 0.05)}
            step={0.05}
            value={Math.min(atSec, Math.max(0, duration - 0.05))}
            onChange={(e) => onChange(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
          />
        </label>
      ) : (
        <p className="text-base text-muted">Usará la imagen como portada.</p>
      )}
    </div>
  );
}
