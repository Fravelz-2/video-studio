"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-fetch";

export type EnvStatusFlags = {
  softDb: boolean;
  cloudParity: boolean;
  mediaBackend: "local" | "r2";
};

let cached: { at: number; flags: EnvStatusFlags } | null = null;
const CACHE_MS = 30_000;
let inflight: Promise<EnvStatusFlags> | null = null;

const DEFAULT_FLAGS: EnvStatusFlags = {
  softDb: false,
  cloudParity: false,
  mediaBackend: "local",
};

/** Sync peek of cached flags (no network). */
export function peekEnvStatusFlags(): EnvStatusFlags | null {
  if (!cached) return null;
  if (Date.now() - cached.at >= CACHE_MS) return null;
  return cached.flags;
}

/** Shared env-status fetch (softDb / cloudParity) with short client TTL. */
export async function fetchEnvStatusFlags(
  signal?: AbortSignal,
): Promise<EnvStatusFlags> {
  const now = Date.now();
  if (cached && now - cached.at < CACHE_MS) return cached.flags;
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      // lite=1 skips Whisper/ffmpeg/music probes (can take seconds).
      const res = await apiFetch("/api/env-status?lite=1", { signal });
      if (!res.ok) return DEFAULT_FLAGS;
      const data = (await res.json()) as {
        softDb?: boolean;
        cloudParity?: boolean;
        mediaBackend?: string;
      };
      const flags: EnvStatusFlags = {
        softDb: Boolean(data.softDb),
        cloudParity: Boolean(data.cloudParity),
        mediaBackend: data.mediaBackend === "r2" ? "r2" : "local",
      };
      cached = { at: Date.now(), flags };
      return flags;
    } catch {
      return DEFAULT_FLAGS;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

export function useSoftDb(): boolean {
  const [softDb, setSoftDb] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    void fetchEnvStatusFlags(ac.signal).then((f) => {
      if (!ac.signal.aborted) setSoftDb(f.softDb);
    });
    return () => ac.abort();
  }, []);
  return softDb;
}

export function useEnvStatusFlags(): EnvStatusFlags {
  const [flags, setFlags] = useState<EnvStatusFlags>(DEFAULT_FLAGS);
  useEffect(() => {
    const ac = new AbortController();
    void fetchEnvStatusFlags(ac.signal).then((f) => {
      if (!ac.signal.aborted) setFlags(f);
    });
    return () => ac.abort();
  }, []);
  return flags;
}
