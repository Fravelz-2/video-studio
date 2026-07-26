"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { withStudioMediaToken } from "@/lib/media-url";

export type TimelinePreviewState = {
  status: "idle" | "loading" | "ready" | "pending" | "error";
  waveformUrl: string | null;
  filmstripUrl: string | null;
};

export function useTimelinePreview(
  assetId: string | undefined,
  projectId: string | undefined,
  enabled: boolean,
): TimelinePreviewState {
  const [state, setState] = useState<TimelinePreviewState>({
    status: "idle",
    waveformUrl: null,
    filmstripUrl: null,
  });

  useEffect(() => {
    if (!enabled || !assetId || !projectId) {
      setState({ status: "idle", waveformUrl: null, filmstripUrl: null });
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    async function poll() {
      try {
        const res = await apiFetch(
          `/api/assets/${assetId}/timeline-preview?projectId=${encodeURIComponent(projectId!)}`,
        );
        if (cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          waveformUrl?: string | null;
          filmstripUrl?: string | null;
        };
        if (data.status === "ready") {
          setState({
            status: "ready",
            waveformUrl: data.waveformUrl
              ? withStudioMediaToken(data.waveformUrl)
              : null,
            filmstripUrl: data.filmstripUrl
              ? withStudioMediaToken(data.filmstripUrl)
              : null,
          });
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
          return;
        }
        setState((s) => ({
          ...s,
          status: "pending",
          waveformUrl: null,
          filmstripUrl: null,
        }));
      } catch {
        if (!cancelled) {
          setState({
            status: "error",
            waveformUrl: null,
            filmstripUrl: null,
          });
        }
      }
    }

    setState({ status: "loading", waveformUrl: null, filmstripUrl: null });
    void poll();
    timer = setInterval(() => void poll(), 2500);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [assetId, projectId, enabled]);

  return state;
}
