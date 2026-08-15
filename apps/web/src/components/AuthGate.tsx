"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-fetch";
import { fetchEnvStatusFlags } from "@/hooks/useSoftDb";
import { meCacheTtlMs } from "@/lib/job-poll";

type MeUser = {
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

type AccountLoad =
  | { kind: "ok"; me: MePayload }
  | { kind: "unauth" }
  | { kind: "error"; message: string };

let meCache: { at: number; me: MePayload } | null = null;

export function clearMeClientCache(): void {
  meCache = null;
}

async function loadAccount(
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

const AccountContext = createContext<MePayload | null>(null);

export function useAccount(): MePayload | null {
  return useContext(AccountContext);
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const softDb = (await fetchEnvStatusFlags(controller.signal)).softDb;
      if (controller.signal.aborted) return;
      try {
        const result = await loadAccount(controller.signal, softDb);
        if (controller.signal.aborted) return;
        if (result.kind === "unauth") {
          router.replace(`/login?next=${encodeURIComponent(pathname || "/")}`);
          return;
        }
        if (result.kind === "error") {
          setError(result.message);
          return;
        }
        setMe(result.me);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        if ((err as { name?: string })?.name === "AbortError") return;
        setError("No se pudo cargar la cuenta.");
      }
    })();
    return () => controller.abort();
  }, [pathname, router]);

  if (error) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background px-4 text-center text-sm text-muted">
        {error}
      </div>
    );
  }
  if (!me) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted">
        Cargando cuenta…
      </div>
    );
  }
  return <AccountContext.Provider value={me}>{children}</AccountContext.Provider>;
}
