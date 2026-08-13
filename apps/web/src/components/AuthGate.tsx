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
    let cancelled = false;
    void (async () => {
      const res = await apiFetch("/api/me");
      if (cancelled) return;
      if (res.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(pathname || "/")}`);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Error ${res.status}`);
        return;
      }
      setMe((await res.json()) as MePayload);
    })();
    return () => {
      cancelled = true;
    };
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
