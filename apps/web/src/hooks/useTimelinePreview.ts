"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { withStudioMediaToken } from "@/lib/media-url";

export type TimelinePreviewState = {
  status: "idle" | "loading" | "ready" | "pending" | "error";
  waveformUrl: string | null;
  filmstripUrl: string | null;
};

const IDLE: TimelinePreviewState = {
  status: "idle",
  waveformUrl: null,
  filmstripUrl: null,
};

const LOADING: TimelinePreviewState = {
  status: "loading",
  waveformUrl: null,
  filmstripUrl: null,
};

type Fetched = {
  assetId: string;
  projectId: string;
  data: TimelinePreviewState;
};

export function useTimelinePreview(
  assetId: string | undefined,
  projectId: string | undefined,
  enabled: boolean,
): TimelinePreviewState {
  const inactive = !enabled || !assetId || !projectId;
  const [fetched, setFetched] = useState<Fetched | null>(null);

  useEffect(() => {
    if (inactive || !assetId || !projectId) return;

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
          setFetched({
            assetId: assetId!,
            projectId: projectId!,
            data: {
              status: "ready",
              waveformUrl: data.waveformUrl
                ? withStudioMediaToken(data.waveformUrl)
                : null,
              filmstripUrl: data.filmstripUrl
                ? withStudioMediaToken(data.filmstripUrl)
                : null,
            },
          });
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
          return;
        }
        setFetched({
          assetId: assetId!,
          projectId: projectId!,
          data: {
            status: "pending",
            waveformUrl: null,
            filmstripUrl: null,
          },
        });
      } catch {
        if (!cancelled) {
          setFetched({
            assetId: assetId!,
            projectId: projectId!,
            data: {
              status: "error",
              waveformUrl: null,
              filmstripUrl: null,
            },
          });
        }
      }
    }

    void poll();
    timer = setInterval(() => void poll(), 2500);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [assetId, projectId, enabled, inactive]);

  if (inactive) return IDLE;
  if (
    !fetched ||
    fetched.assetId !== assetId ||
    fetched.projectId !== projectId
  ) {
    return LOADING;
  }
  return fetched.data;
}
