"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { StudioShellSkeleton } from "@/components/loading";
import { peekEnvStatusFlags } from "@/hooks/useSoftDb";
import {
  loadAccount,
  peekFreshMe,
  type MePayload,
} from "@/lib/me-account";

export type { MePayload } from "@/lib/me-account";

const AccountContext = createContext<MePayload | null>(null);

export function useAccount(): MePayload | null {
  return useContext(AccountContext);
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MePayload | null>(() => peekFreshMe());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // softDb only tweaks me-cache TTL — never block first paint on env-status.
    const softDb = peekEnvStatusFlags()?.softDb ?? false;
    void loadAccount(controller.signal, softDb)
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
    return <StudioShellSkeleton label="Cargando cuenta…" />;
  }
  return <AccountContext.Provider value={me}>{children}</AccountContext.Provider>;
}
