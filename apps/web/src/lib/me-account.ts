import { apiFetch } from "@/lib/api-fetch";
import { ME_CACHE_TTL_MS, meCacheTtlMs } from "@/lib/job-poll";

export type MeUser = {
  id: string;
  email: string;
  displayName: string;
  plan: "free" | "pro";
  kind: "user" | "machine";
};

export type MePayload = {
  user: MeUser;
  limits: {
    storageBytes: string;
    maxProjects: number | null;
    concurrentRenders: number;
    maxQueuedJobs: number;
    maxSourceDurationSec: number | null;
    maxUploadBytes: number;
  };
  usage: {
    projects: number;
    runningJobs: number;
    queuedOrRunningJobs?: number;
    storageBytes: string;
  };
};

export type AccountLoad =
  | { kind: "ok"; me: MePayload }
  | { kind: "unauth" }
  | { kind: "error"; message: string };

let meCache: { at: number; me: MePayload } | null = null;

export function clearMeClientCache(): void {
  meCache = null;
}

export function peekFreshMe(): MePayload | null {
  if (!meCache) return null;
  if (Date.now() - meCache.at >= ME_CACHE_TTL_MS) return null;
  return meCache.me;
}

export async function loadAccount(
  signal: AbortSignal,
  softDb: boolean,
): Promise<AccountLoad> {
  const ttl = meCacheTtlMs(softDb);
  if (meCache && Date.now() - meCache.at < ttl) {
    return { kind: "ok", me: meCache.me };
  }

  const res = await apiFetch("/api/me", { signal });
  if (res.status === 401) {
    meCache = null;
    return { kind: "unauth" };
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return { kind: "error", message: body.error || `Error ${res.status}` };
  }
  const me = (await res.json()) as MePayload;
  meCache = { at: Date.now(), me };
  return { kind: "ok", me };
}
