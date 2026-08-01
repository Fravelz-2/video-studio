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

const ERROR: TimelinePreviewState = {
  status: "error",
  waveformUrl: null,
  filmstripUrl: null,
};

type PreviewPayload = {
  status?: string;
  waveformUrl?: string | null;
  filmstripUrl?: string | null;
};

function cacheKey(assetId: string, projectId: string): string {
  return `${assetId}:${projectId}`;
}

function toReady(data: PreviewPayload): TimelinePreviewState {
  return {
    status: "ready",
    waveformUrl: data.waveformUrl
      ? withStudioMediaToken(data.waveformUrl)
      : null,
    filmstripUrl: data.filmstripUrl
      ? withStudioMediaToken(data.filmstripUrl)
      : null,
  };
}

/** Shared state so many TimelineClips for the same asset share one fetch. */
const stateByKey = new Map<string, TimelinePreviewState>();
const listenersByKey = new Map<string, Set<() => void>>();
const inflightByKey = new Map<string, Promise<void>>();

function notify(key: string) {
  const set = listenersByKey.get(key);
  if (!set) return;
  for (const cb of set) cb();
}

function writeState(key: string, state: TimelinePreviewState) {
  stateByKey.set(key, state);
  notify(key);
}

function subscribe(key: string, cb: () => void): () => void {
  let set = listenersByKey.get(key);
  if (!set) {
    set = new Set();
    listenersByKey.set(key, set);
  }
  set.add(cb);
  return () => {
    set!.delete(cb);
    if (set!.size === 0) listenersByKey.delete(key);
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchPreview(
  assetId: string,
  projectId: string,
): Promise<PreviewPayload> {
  const res = await apiFetch(
    `/api/assets/${assetId}/timeline-preview?projectId=${encodeURIComponent(projectId)}`,
  );
  return (await res.json()) as PreviewPayload;
}

async function loadPreview(assetId: string, projectId: string): Promise<void> {
  const key = cacheKey(assetId, projectId);
  const existing = inflightByKey.get(key);
  if (existing) return existing;

  const work = (async () => {
    const cached = stateByKey.get(key);
    if (cached?.status === "ready" && (cached.filmstripUrl || cached.waveformUrl)) {
      return;
    }

    writeState(key, {
      status: "pending",
      waveformUrl: null,
      filmstripUrl: null,
    });

    let enqueueStarted = false;
    let attempt = 0;

    try {
      // First GET may generate inline (poster + waveform) when projectId is set.
      let data = await fetchPreview(assetId, projectId);
      attempt = 1;

      if (data.status === "ready") {
        writeState(key, toReady(data));
        return;
      }
      if (data.status === "error") {
        writeState(key, ERROR);
        return;
      }

      while (attempt < TIMELINE_PREVIEW_MAX_POLLS) {
        const decision = decideTimelinePreviewPoll({
          status: data.status,
          enqueueStarted,
          attempt,
          maxAttempts: TIMELINE_PREVIEW_MAX_POLLS,
        });

        if (decision.type === "ready") {
          writeState(key, toReady(data));
          return;
        }
        if (decision.type === "give_up") {
          writeState(key, ERROR);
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
          const body = (await enqueue.json()) as PreviewPayload;
          if (body.status === "ready") {
            writeState(key, toReady(body));
            return;
          }
          if (!enqueue.ok && enqueue.status !== 202) {
            writeState(key, ERROR);
            return;
          }
        }

        writeState(key, {
          status: "pending",
          waveformUrl: null,
          filmstripUrl: null,
        });
        await sleep(TIMELINE_PREVIEW_POLL_MS);
        data = await fetchPreview(assetId, projectId);
        attempt += 1;

        if (data.status === "ready") {
          writeState(key, toReady(data));
          return;
        }
        if (data.status === "error") {
          writeState(key, ERROR);
          return;
        }
      }
      writeState(key, ERROR);
    } catch {
      writeState(key, ERROR);
    }
  })();

  inflightByKey.set(key, work);
  try {
    await work;
  } finally {
    inflightByKey.delete(key);
  }
}

export function useTimelinePreview(
  assetId: string | undefined,
  projectId: string | undefined,
  enabled: boolean,
): TimelinePreviewState {
  const inactive = !enabled || !assetId || !projectId;
  const key =
    !inactive && assetId && projectId ? cacheKey(assetId, projectId) : null;
  const [, bump] = useState(0);

  useEffect(() => {
    if (!key) return;
    return subscribe(key, () => bump((n) => n + 1));
  }, [key]);

  useEffect(() => {
    if (!key || !assetId || !projectId) return;
    void loadPreview(assetId, projectId);
  }, [key, assetId, projectId]);

  if (inactive || !key) return IDLE;
  return stateByKey.get(key) ?? LOADING;
}
