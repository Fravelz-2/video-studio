"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-fetch";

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

async function loadAccount(signal: AbortSignal): Promise<AccountLoad> {
  const res = await apiFetch("/api/me", { signal });
  if (res.status === 401) return { kind: "unauth" };
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return { kind: "error", message: body.error || `Error ${res.status}` };
  }
  return { kind: "ok", me: (await res.json()) as MePayload };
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
    void loadAccount(controller.signal)
      .then((result) => {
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
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if ((err as { name?: string })?.name === "AbortError") return;
        setError("No se pudo cargar la cuenta.");
      });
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
