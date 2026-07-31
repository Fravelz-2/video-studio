"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";
import { withStudioMediaToken } from "@/lib/media-url";
import {
  TIMELINE_PREVIEW_MAX_POLLS,
  TIMELINE_PREVIEW_POLL_MS,
  decideTimelinePreviewPoll,
} from "./timeline-preview-poll";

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
    let enqueueStarted = false;
    let attempt = 0;

    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }

    function setError() {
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
        if (cancelled) return;

        attempt += 1;
        const decision = decideTimelinePreviewPoll({
          status: data.status,
          enqueueStarted,
          attempt,
          maxAttempts: TIMELINE_PREVIEW_MAX_POLLS,
        });

        if (decision.type === "ready") {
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
          stop();
          return;
        }

        if (decision.type === "give_up") {
          setError();
          stop();
          return;
        }

        if (decision.type === "enqueue") {
          enqueueStarted = true;
          const enqueue = await apiFetch(
            `/api/assets/${assetId}/timeline-preview`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ projectId }),
            },
          );
          if (cancelled) return;
          if (!enqueue.ok && enqueue.status !== 202) {
            setError();
            stop();
            return;
          }
        }

        if (cancelled) return;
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
          setError();
          stop();
        }
      }
    }

    void poll();
    timer = setInterval(() => void poll(), TIMELINE_PREVIEW_POLL_MS);

    return () => {
      cancelled = true;
      stop();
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
